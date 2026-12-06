/**
 * @module sidepanel/hooks/bulkTargets
 * @description Turns a pasted list of logins or emails into Okta users. This is the pure half of
 * `BulkTargetList`: parsing, and the two lookups, each priced exactly.
 *
 * @remarks
 * - Two lookups, priced separately. By login is one request per distinct entry. By email is
 *   one request per login miss that looks like an email, and runs only when the reader asks.
 * - Each lookup asks for two rows, never one. A login is unique but an email is not, and a
 *   second row is the only evidence that two people share it. A shared email is `ambiguous`,
 *   never auto-picked.
 * - Every entry ends in a stated outcome and nothing is dropped silently. A failed lookup is
 *   not "no such user": a 429 or a lost session says nothing about the org.
 * - Responses are validated with `oktaUserSchema`. A row that fails it makes that lookup a
 *   failure rather than a smaller answer.
 * - Nothing here logs an entry or a response, only identifiers and counts.
 *
 * @see docs/component-primitives.md
 */
import type { CoreApi } from './useOktaApi/core';
import type { OktaUser } from '../../shared/types';
import { oktaUserSchema } from '../../shared/schemas/okta';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('bulkTargets');

/**
 * The most entries one paste may look up. A list over it is refused whole, before a
 * request; the reader shortens it.
 */
export const MAX_PASTED_TARGETS = 200;

/** The longest entry this looks up: an Okta login is at most 100 characters. */
const MAX_ENTRY_LENGTH = 100;

/** Characters that end an entry: newline, comma, semicolon, tab. */
const SEPARATORS = /[\n\r,;\t]+/;

/**
 * What cannot be sent inside a quoted SCIM string as typed: whitespace, control
 * characters, a quote or a backslash. No login or email carries one, so such an
 * entry is flagged rather than escaped and guessed at.
 */
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const UNSENDABLE = /[\s"\\\u0000-\u001f\u007f]/;

/** One `@`, with something on both sides and a dot in the domain. */
const EMAIL_SHAPE = /^[^@]+@[^@]+\.[^@]+$/;

/** A pasted list, parsed. */
export interface ParsedTargetList {
  /** Distinct entries, in pasted order, as first written (trimmed). */
  entries: string[];
  /** How many non-blank entries repeated an earlier one and are counted once. */
  repeated: number;
}

/**
 * Parse a pasted list: one entry per line, comma, semicolon or tab.
 *
 * Blank entries are dropped. Repeats are counted once, compared case-insensitively because
 * Okta logins are. Both counts are known before anything is sent, so the quoted request
 * count is the number of distinct entries and nothing else.
 *
 * @param text - What the reader pasted.
 * @returns The distinct entries and how many repeats were folded into them.
 */
export function parseTargetList(text: string): ParsedTargetList {
  const seen = new Set<string>();
  const entries: string[] = [];
  let repeated = 0;
  for (const raw of text.split(SEPARATORS)) {
    const entry = raw.trim();
    if (entry === '') continue;
    const key = entry.toLowerCase();
    if (seen.has(key)) {
      repeated += 1;
      continue;
    }
    seen.add(key);
    entries.push(entry);
  }
  return { entries, repeated };
}

/** Whether an entry can be sent as a lookup at all. */
export function isSendable(entry: string): boolean {
  return entry.length <= MAX_ENTRY_LENGTH && !UNSENDABLE.test(entry);
}

/** Whether a miss is worth a search by email. */
export function isEmailShaped(entry: string): boolean {
  return EMAIL_SHAPE.test(entry);
}

/**
 * How one pasted entry ended. A reason code: the copy is the component's.
 *
 * Every entry ends in one of these: resolved, already a member, not found, ambiguous, the
 * same person as an entry above, cannot be looked up as typed, the lookup failed, or not
 * looked up because the run was stopped.
 */
export type TargetOutcome =
  /** Not looked up yet. */
  | { kind: 'pending' }
  /** Exactly one user; `via` says which lookup found them. */
  | { kind: 'resolved'; user: OktaUser; via: 'login' | 'email' }
  /** Exactly one user, already in the group: shown, not re-added. */
  | { kind: 'member'; user: OktaUser; via: 'login' | 'email' }
  /** The same user an earlier entry resolved to; counted once. */
  | { kind: 'same-person'; user: OktaUser }
  /** No user has this login (and, when `emailTried`, none has this email). */
  | { kind: 'not-found'; emailTried: boolean }
  /** Two or more users share this email. Never auto-picked. */
  | { kind: 'ambiguous' }
  /** Cannot be sent as typed: whitespace, a quote, a control character, too long. */
  | { kind: 'unsendable' }
  /** The lookup did not answer: a failed request or a row that failed validation. */
  | { kind: 'failed' }
  /** Never sent: the lookup was stopped before it reached this entry. */
  | { kind: 'not-checked' };

/** One pasted entry and how it ended. */
export interface TargetEntry {
  /** As pasted, trimmed. Shown back to the reader; never logged. */
  text: string;
  outcome: TargetOutcome;
}

/** The scheduler-routed calls a lookup needs: the rung's one `useOktaApi`. */
export type TargetLookupApi = Pick<CoreApi, 'makeApiRequest' | 'runOperation'>;

/** Quote a value as a SCIM string literal. Only sendable values reach here. */
function scimString(value: string): string {
  return `"${value}"`;
}

/** What one search answered: zero, one or several users, or nothing usable. */
type SearchAnswer =
  { kind: 'none' } | { kind: 'one'; user: OktaUser } | { kind: 'several' } | { kind: 'failed' };

/**
 * One `search=` for an exact attribute value, two rows at most.
 *
 * Both lookups use `GET /api/v1/users?search=<attribute> eq "<value>"&limit=2`, not
 * `GET /api/v1/users/{login}`. A path is recorded in the persisted request log, and a query
 * scheduled with `logQuery: false` is not (`shared/requestLog`), and pasted logins are PII.
 * `search` also matches exactly on the one attribute named, where the path form would answer
 * to a login's short name. `search` is served from an index that can lag a write by moments,
 * so a user created seconds ago may read as not found, which is why a miss is offered the
 * email pass rather than declared final.
 *
 * @returns What Okta answered, validated; `failed` on a failed request or any
 * row that fails `oktaUserSchema`.
 */
async function searchOne(
  api: TargetLookupApi,
  attribute: 'profile.login' | 'profile.email',
  value: string,
  reason: string,
  planId: string | undefined,
): Promise<SearchAnswer> {
  const expression = encodeURIComponent(`${attribute} eq ${scimString(value)}`);
  const response = await api.makeApiRequest(`/api/v1/users?search=${expression}&limit=2`, {
    method: 'GET',
    reason,
    planId,
    // Pasted logins and emails are PII: the request log records the path alone.
    logQuery: false,
  });
  if (!response.success || !Array.isArray(response.data)) return { kind: 'failed' };
  const users: OktaUser[] = [];
  for (const row of response.data as unknown[]) {
    const parsed = oktaUserSchema.safeParse(row);
    if (!parsed.success) {
      // Issue codes only: zod's messages echo received values.
      log.warn('Pasted-target lookup row failed validation', {
        code: 'bulk_target_invalid_row',
        issues: parsed.error.issues.map((issue) => issue.code),
      });
      return { kind: 'failed' };
    }
    users.push(parsed.data as OktaUser);
  }
  if (users.length === 0) return { kind: 'none' };
  if (users.length === 1) return { kind: 'one', user: users[0] };
  return { kind: 'several' };
}

/**
 * Settle one answer into an outcome, given who is already in the group and who
 * an earlier entry already resolved to.
 */
function settle(
  answer: SearchAnswer,
  via: 'login' | 'email',
  memberIds: ReadonlySet<string> | null,
  claimed: Map<string, number>,
  index: number,
): TargetOutcome {
  switch (answer.kind) {
    case 'failed':
      return { kind: 'failed' };
    case 'none':
      return { kind: 'not-found', emailTried: via === 'email' };
    case 'several':
      return { kind: 'ambiguous' };
    case 'one': {
      const first = claimed.get(answer.user.id);
      if (first !== undefined && first !== index) return { kind: 'same-person', user: answer.user };
      claimed.set(answer.user.id, index);
      return memberIds?.has(answer.user.id)
        ? { kind: 'member', user: answer.user, via }
        : { kind: 'resolved', user: answer.user, via };
    }
  }
}

/** Indexes, in entry order, of the entries a lookup pass will send. */
function sendable(entries: readonly TargetEntry[], wanted: (entry: TargetEntry) => boolean) {
  return entries.flatMap((entry, index) => (wanted(entry) ? [index] : []));
}

/** Entries the login pass sends: every one not yet looked up that can be sent. */
export function loginPassIndexes(entries: readonly TargetEntry[]): number[] {
  return sendable(entries, (entry) => entry.outcome.kind === 'pending' && isSendable(entry.text));
}

/** Entries the email pass sends: login misses that look like an email. */
export function emailPassIndexes(entries: readonly TargetEntry[]): number[] {
  return sendable(
    entries,
    (entry) =>
      entry.outcome.kind === 'not-found' && !entry.outcome.emailTried && isEmailShaped(entry.text),
  );
}

/** Who an earlier settled entry resolved to, so a later one is counted once. */
function claimedBy(entries: readonly TargetEntry[]): Map<string, number> {
  const claimed = new Map<string, number>();
  entries.forEach((entry, index) => {
    const { outcome } = entry;
    if (
      (outcome.kind === 'resolved' || outcome.kind === 'member') &&
      !claimed.has(outcome.user.id)
    ) {
      claimed.set(outcome.user.id, index);
    }
  });
  return claimed;
}

/**
 * Run one lookup pass over the entries it covers, through the scheduler as one
 * tracked, cancellable operation.
 *
 * @param api - The rung's scheduler-routed client.
 * @param entries - Every entry, settled or not. Not mutated.
 * @param pass - `login` for the first pass, `email` for the separately priced second.
 * @param memberIds - The group's loaded roster, or `null` before it has loaded;
 *   then nobody is reported as already a member, because that is not known.
 * @returns The entries with this pass's outcomes written in.
 */
export async function runLookupPass(
  api: TargetLookupApi,
  entries: readonly TargetEntry[],
  pass: 'login' | 'email',
  memberIds: ReadonlySet<string> | null,
): Promise<TargetEntry[]> {
  const next = entries.map((entry) =>
    pass === 'login' && entry.outcome.kind === 'pending' && !isSendable(entry.text)
      ? { ...entry, outcome: { kind: 'unsendable' } as const }
      : entry,
  );
  const indexes = pass === 'login' ? loginPassIndexes(next) : emailPassIndexes(next);
  if (indexes.length === 0) return next;

  const reason = pass === 'login' ? 'Look up pasted logins' : 'Search pasted emails';
  const answers = new Map<number, SearchAnswer>();
  const outcome = await api.runOperation(
    reason,
    indexes,
    async (index, _position, planId) => {
      try {
        const attribute = pass === 'login' ? 'profile.login' : 'profile.email';
        answers.set(index, await searchOne(api, attribute, next[index].text, reason, planId));
      } catch {
        // The request rejected (no tab, a lost port). No message: it can carry a URL.
        answers.set(index, { kind: 'failed' });
      }
    },
    {
      message: (progress) =>
        `${pass === 'login' ? 'Looking up logins' : 'Searching emails'} (${progress.completed}/${progress.total})`,
      // One request per entry, exactly — the quote is the list length.
      plan: { endpoint: '/api/v1/users', method: 'GET' },
    },
  );

  // Settled in entry order, not completion order, so "the same person as an
  // entry above" always points up the list.
  const claimed = claimedBy(next);
  for (const index of indexes) {
    const answer = answers.get(index);
    next[index] = {
      ...next[index],
      outcome: answer ? settle(answer, pass, memberIds, claimed, index) : { kind: 'not-checked' },
    };
  }
  log.info('Pasted-target lookup pass finished', {
    pass,
    sent: answers.size,
    total: indexes.length,
    cancelled: outcome.cancelled,
  });
  return next;
}

/**
 * The users an add would write, once each, in pasted order: resolved entries
 * only. Members, repeats, misses and ambiguities are never in it.
 */
export function usersToAdd(entries: readonly TargetEntry[]): OktaUser[] {
  return entries.flatMap((entry) =>
    entry.outcome.kind === 'resolved' ? [entry.outcome.user] : [],
  );
}
