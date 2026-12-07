/**
 * @module sidepanel/hooks/searchUsersRequest
 * @description Scheduler-routed Okta user search with the multi-strategy fallback.
 *
 * @remarks
 * - Each fetch goes through the rate-limited scheduler (`makeApiRequest`) at `interactive`
 *   priority so a type-ahead search stays snappy.
 * - `q=` and `search=` are issued together (one round-trip window), with `q=` preferred. The
 *   email `filter=` stays a serial last resort. Consumers depend on that preference order and
 *   on the `{ success, data, truncated }` result shape.
 * - Every strategy asks for one page of `PAGE_SIZE`, so a full page is not the same fact as a
 *   complete result. The winning response's `Link` header settles which one it is, at no extra
 *   request. See {@link SearchUsersResult.truncated}.
 */

import type { OktaUser } from '../../shared/types';
import type { CoreApi } from './useOktaApi/core';
import { parseNextLink } from '../../shared/utils/oktaPagination';
import { createLogger } from '../../shared/utils/logger';
import { readFailureOf } from '../../shared/readFailure';
import { oktaUserSearchHitSchema, parseOktaList } from '../../shared/schemas/okta';

const log = createLogger('searchUsersRequest');

/** The scheduler-routed request function (`useOktaApi().makeApiRequest`). */
type MakeApiRequest = CoreApi['makeApiRequest'];

/** Result of {@link searchUsersRequest}. */
export interface SearchUsersResult {
  success: boolean;
  data?: OktaUser[];
  /**
   * Whether Okta has more matches than `data` holds. Read from the winning
   * response's `Link` header, never inferred from `data.length`. A page of exactly
   * `PAGE_SIZE` rows is the shape of both "twenty matches" and "the first
   * twenty of five hundred"; only the header tells them apart.
   *
   * `false` on a failed search: there is no result to be a truncation of.
   */
  truncated: boolean;
  error?: string;
}

/**
 * Rows one search asks for. Deliberately small: this is a type-ahead, not a
 * report, which is exactly why {@link SearchUsersResult.truncated} has to exist.
 */
const PAGE_SIZE = 20;

/** Profile fields the `search=` strategy prefix-matches against the whole query. */
const SEARCHED_FIELDS = [
  'profile.firstName',
  'profile.lastName',
  'profile.login',
  'profile.email',
] as const;

/**
 * Quote a value as a SCIM string literal. The query is end-user input, so escaping `\`
 * and `"` is what keeps a stray quote from becoming a malformed or attacker-shaped
 * filter.
 */
function scimString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Build the SCIM expression for strategy 2: the whole query as a prefix of any one of
 * `SEARCHED_FIELDS`, plus, for a multi-word query, a first-token/last-token pair,
 * since no single field holds both halves of "Ada Lovelace".
 *
 * @returns An unencoded SCIM expression for the `search` query parameter.
 */
function nameSearchExpression(query: string): string {
  const clauses = SEARCHED_FIELDS.map((field) => `${field} sw ${scimString(query)}`);

  const tokens = query.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const first = scimString(tokens[0]);
    const last = scimString(tokens[tokens.length - 1]);
    clauses.push(`(profile.firstName sw ${first} and profile.lastName sw ${last})`);
  }

  return clauses.join(' or ');
}

/**
 * Search Okta users through the scheduler, preferring up to three strategies in order: a
 * flexible `q=` match, then a `search=` SCIM expression over the name, login and email
 * fields, then an exact `profile.email` filter, only when the query looks like an email and
 * nothing matched. The first strategy with results wins. The first two are
 * requested concurrently, so a `q=` miss costs one round-trip window, not two.
 *
 * @returns `{ success: true, data, truncated }`, or `{ success: false, truncated: false, error }`
 *   if a request throws.
 *   `data` is empty when no strategy matched.
 */
export async function searchUsersRequest(
  makeApiRequest: MakeApiRequest,
  rawQuery: string,
): Promise<SearchUsersResult> {
  try {
    const trimmedQuery = rawQuery.trim();
    let users: OktaUser[] = [];
    // The headers of the response the rows came from. A later strategy that
    // returns nothing must not leave an earlier strategy's `Link` standing, so
    // this is assigned beside `users` every time, never separately.
    let winningHeaders: Record<string, string> | undefined;

    // Strategies 1 and 2 are issued together, not in series: a `q=` miss used to
    // cost a second full round trip before `search=` was even asked. `q=` still
    // wins whenever it has rows — the order of preference is unchanged, only the
    // waiting is. `search=` is spent speculatively on a `q=` hit; on the
    // type-ahead lane that is one extra request against one fewer serial wait.
    //
    // Strategy 1: flexible `q=` search (multi-field, good for partial matches).
    const qParam = encodeURIComponent(trimmedQuery);
    const qRequest = makeApiRequest(`/api/v1/users?q=${qParam}&limit=${PAGE_SIZE}`, {
      method: 'GET',
      priority: 'interactive',
      reason: 'Search users',
    });
    // Strategy 2: `search=` SCIM expression across the name, login and email fields.
    const searchParam = encodeURIComponent(nameSearchExpression(trimmedQuery));
    const searchRequest = makeApiRequest(`/api/v1/users?search=${searchParam}&limit=${PAGE_SIZE}`, {
      method: 'GET',
      priority: 'interactive',
      reason: 'Search users',
    });
    // When `q=` wins (or throws), `searchRequest` is never awaited; this marks a
    // rejection there as handled. Awaiting it below still sees the rejection.
    searchRequest.catch(() => undefined);

    // Awaited in preference order, so a throw surfaces exactly where the serial
    // chain would have thrown: `q=` first, then `search=` only if it was needed.
    let response = await qRequest;
    const qUsers = response.success && response.data ? readUsers(response.data, 'q') : [];
    if (qUsers.length > 0) {
      users = qUsers;
      winningHeaders = response.headers;
    } else {
      response = await searchRequest;
      if (response.success && response.data) {
        users = readUsers(response.data, 'search');
        winningHeaders = response.headers;
      }
    }

    // Strategy 3: exact email filter, only if nothing matched and it looks like one.
    if (users.length === 0 && trimmedQuery.includes('@')) {
      const filterParam = encodeURIComponent(`profile.email eq ${scimString(trimmedQuery)}`);
      response = await makeApiRequest(`/api/v1/users?filter=${filterParam}&limit=${PAGE_SIZE}`, {
        method: 'GET',
        priority: 'interactive',
        reason: 'Search users',
      });
      if (response.success && response.data) {
        users = readUsers(response.data, 'filter');
        winningHeaders = response.headers;
      }
    }

    /*
      `rel="next"` is Okta's own statement that it held rows back. Absent, the page
      is the whole answer — including the case of a page that happens to be full.
      No request is spent on this: the header rode in with the rows.
    */
    const truncated = parseNextLink(winningHeaders?.link) !== null;

    log.debug('User search complete', { count: users.length, truncated });
    return { success: true, data: users, truncated };
  } catch (error) {
    // The reason code only: an error's message can carry Okta's text.
    log.error('searchUsers error', { code: readFailureOf(error).code });
    return {
      success: false,
      truncated: false,
      error: error instanceof Error ? error.message : 'Failed to search users',
    };
  }
}

/** Validate one strategy's rows; a malformed row is dropped, never rendered. */
function readUsers(data: unknown, strategy: 'q' | 'search' | 'filter'): OktaUser[] {
  // Validated rows; a profile's identity fields may be absent, as they were before validation.
  return parseOktaList(oktaUserSearchHitSchema, data, `GET /users?${strategy}`) as OktaUser[];
}
