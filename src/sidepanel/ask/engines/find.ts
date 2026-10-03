/**
 * @module sidepanel/ask/engines/find
 * @description Find's engine: every user whose profile attribute equals a value.
 *
 * The attribute is re-checked against the org's schema (`ask/attributes`) before
 * it reaches an expression, and the value is quoted as a JSON string — the form
 * Okta's `search` takes for a string. The expression names **every** user
 * status, so the count never depends on which statuses a bare `search` returns.
 *
 * Okta's search is not trusted to decide equality: each row is compared to the
 * value exactly, here. A row whose value differs only in case or spacing is
 * counted as a variant, never as a match; any other row is not counted at all.
 * A total is stated only when every page arrived.
 */
import { oktaUserSchema, userStatusSchema } from '../../../shared/schemas/okta';
import type { OktaUser } from '../../../shared/types';
import { fetchAllPages, OKTA_PAGE_SIZE } from '../../../shared/utils/oktaPagination';
import { createLogger } from '../../../shared/utils/logger';
import { memberFullName, normalizeAttributeValue } from '../../components/members/memberAnalytics';
import type { FindAnswer } from '../answers';
import { searchableAttributes } from '../attributes';
import { isWellFormedPredicate, type AttrPredicate, type EntityRef } from '../slots';
import { readUserSchema } from './reads';
import type { AskApi, AskEngine } from './types';
import type { AskFailure } from '../reducer';

const log = createLogger('askFind');

/** Every status a user can hold, so the search's own default never narrows the count. */
const EVERY_STATUS = userStatusSchema.options.map((status) => `status eq "${status}"`).join(' or ');

/**
 * The search expression for a predicate whose attribute the schema has vouched for.
 *
 * @param predicate - A predicate whose `attr` passed {@link searchableAttributes}.
 * @returns The unencoded expression.
 */
export function findExpression(predicate: AttrPredicate): string {
  // The schema gate runs first; this keeps the expression safe even if a caller skips it.
  if (!isWellFormedPredicate(predicate)) throw new Error('Malformed predicate');
  return `profile.${predicate.attr} eq ${JSON.stringify(predicate.value)} and (${EVERY_STATUS})`;
}

/** How one returned row compares to the predicate. */
function matchOf(user: OktaUser, predicate: AttrPredicate): 'match' | 'variant' | 'other' {
  const raw: unknown = (user.profile as Record<string, unknown>)[predicate.attr];
  if (typeof raw !== 'string') return 'other';
  if (raw === predicate.value) return 'match';
  return normalizeAttributeValue(raw) === normalizeAttributeValue(predicate.value)
    ? 'variant'
    : 'other';
}

/** A user as Ask names one. */
export const userRef = (user: OktaUser): EntityRef => ({
  kind: 'user',
  id: user.id,
  name: memberFullName(user) || user.id,
});

/** One exact-match search, walked whole. */
export interface ExactSearch {
  /** Users whose value equals the predicate's exactly, with their status. */
  matches: OktaUser[];
  /** Users whose value differs only in case or spacing. */
  variants: number;
  /** Every page arrived and every row validated — a row dropped could have been a match. */
  complete: boolean;
}

/**
 * Whether a predicate may be searched: its attribute must be one of the org's
 * string attributes, re-checked here so a remembered question cannot search
 * one the picker would not offer.
 *
 * @returns The failure to report, or `null` when it may be searched.
 */
export async function predicateFailure(
  api: AskApi,
  oktaOrigin: string | null | undefined,
  predicate: AttrPredicate,
): Promise<AskFailure | null> {
  const schema = await readUserSchema(api, oktaOrigin);
  if (!schema) return 'request-failed';
  return searchableAttributes(schema).some(({ key }) => key === predicate.attr)
    ? null
    : 'attribute-not-searchable';
}

/**
 * Walk every page of the search, deciding equality row by row. Runs inside an
 * operation's leg, so it never opens one; it never throws.
 *
 * @param planId - The operation this walk belongs to.
 * @param onRead - How many rows have been read so far.
 */
export async function searchExact(
  api: AskApi,
  predicate: AttrPredicate,
  planId: string | undefined,
  onRead: (read: number) => void,
): Promise<ExactSearch> {
  const matches: OktaUser[] = [];
  let variants = 0;
  let raw = 0;
  let parsed = 0;
  const firstPage = `/api/v1/users?search=${encodeURIComponent(findExpression(predicate))}&limit=${OKTA_PAGE_SIZE}`;
  try {
    await fetchAllPages(
      async (url) => {
        const response = await api.makeApiRequest(url, {
          reason: 'Find users by attribute',
          planId,
        });
        if (response.success && Array.isArray(response.data)) raw += response.data.length;
        return response;
      },
      firstPage,
      {
        schema: oktaUserSchema,
        context: 'GET /api/v1/users?search=profile.{attr} eq …',
        onPage: (rows) => {
          parsed += rows.length;
          for (const user of rows as OktaUser[]) {
            const match = matchOf(user, predicate);
            if (match === 'match') matches.push(user);
            else if (match === 'variant') variants += 1;
          }
          onRead(parsed);
        },
      },
    );
  } catch {
    // Identifiers and outcome only: never the attribute's value.
    log.warn('User search did not finish', { code: 'find_walk_failed', attr: predicate.attr });
    return { matches, variants, complete: false };
  }
  if (raw !== parsed) {
    log.warn('User search dropped rows', { code: 'find_rows_dropped', attr: predicate.attr });
  }
  return { matches, variants, complete: raw === parsed };
}

/** Find's engine. */
export const runFind: AskEngine = async ({ api, oktaOrigin, onProgress }, slots) => {
  const predicate = slots.pred;
  if (!predicate) return { kind: 'failed', reason: 'request-failed' };

  onProgress({ step: 'schema', done: 0, total: null });
  const failure = await predicateFailure(api, oktaOrigin, predicate);
  if (failure) return { kind: 'failed', reason: failure };

  let search: ExactSearch | null = null;
  const outcome = await api.runOperation(
    'Find users by attribute',
    ['search'],
    async (_leg, _index, planId) => {
      search = await searchExact(api, predicate, planId, (read) =>
        onProgress({ step: 'search', done: read, total: null }),
      );
    },
    { message: (p) => `Finding users (${p.completed}/${p.total})` },
  );

  // Re-read through a typed local: the closure above assigned it.
  const walked = search as ExactSearch | null;
  const users = (walked?.matches ?? []).map(userRef);
  if (!walked?.complete) {
    const answer: FindAnswer = {
      verb: 'find',
      predicate,
      users,
      completeness: { partial: outcome.cancelled ? 'walk-stopped' : 'walk-failed' },
      read: users.length,
      established: users,
    };
    return { kind: 'answer', answer };
  }

  const answer: FindAnswer = {
    verb: 'find',
    predicate,
    users,
    completeness: 'complete',
    total: users.length,
    variants: walked.variants,
    established: users,
  };
  return { kind: 'answer', answer };
};
