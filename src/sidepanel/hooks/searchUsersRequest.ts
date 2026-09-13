/**
 * @module sidepanel/hooks/searchUsersRequest
 * @description Scheduler-routed Okta user search with the multi-strategy fallback.
 *
 * Each fetch goes through the rate-limited scheduler (`makeApiRequest`) at `interactive`
 * priority so a type-ahead search stays snappy. The 1–3 request fallback chain and the
 * `{ success, data, count }` result shape are what consumers depend on.
 */

import type { OktaUser } from '../../shared/types';
import type { CoreApi } from './useOktaApi/core';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('searchUsersRequest');

/** The scheduler-routed request function (`useOktaApi().makeApiRequest`). */
type MakeApiRequest = CoreApi['makeApiRequest'];

/** Result of {@link searchUsersRequest}, mirroring the old content-script response. */
export interface SearchUsersResult {
  success: boolean;
  data?: OktaUser[];
  count?: number;
  error?: string;
}

/** Profile fields the `search=` strategy prefix-matches against the whole query. */
const SEARCHED_FIELDS = [
  'profile.firstName',
  'profile.lastName',
  'profile.login',
  'profile.email',
] as const;

/**
 * Quote a value as a SCIM string literal. The query is end-user input, so escaping `\`
 * and `"` is what keeps a stray quote from becoming a malformed — or attacker-shaped —
 * filter.
 */
function scimString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Build the SCIM expression for strategy 2: the whole query as a prefix of any one of
 * {@link SEARCHED_FIELDS}, plus — for a multi-word query — a first-token/last-token pair,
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
 * Search Okta users through the scheduler, trying up to three strategies in order: a
 * flexible `q=` match, then a `search=` SCIM expression over the name, login and email
 * fields, then — only when the query looks like an email and nothing matched — an exact
 * `profile.email` filter. The first strategy with results wins.
 *
 * @returns `{ success: true, data, count }`, or `{ success: false, error }` if a request
 *   throws.
 */
export async function searchUsersRequest(
  makeApiRequest: MakeApiRequest,
  rawQuery: string,
): Promise<SearchUsersResult> {
  try {
    const trimmedQuery = rawQuery.trim();
    let users: OktaUser[] = [];

    // Strategy 1: flexible `q=` search (multi-field, good for partial matches).
    const qParam = encodeURIComponent(trimmedQuery);
    let response = await makeApiRequest(`/api/v1/users?q=${qParam}&limit=20`, {
      method: 'GET',
      priority: 'interactive',
      reason: 'Search users',
    });

    if (response.success && response.data && response.data.length > 0) {
      users = response.data;
    } else {
      // Strategy 2: `search=` SCIM expression across the name, login and email fields.
      const searchParam = encodeURIComponent(nameSearchExpression(trimmedQuery));
      response = await makeApiRequest(`/api/v1/users?search=${searchParam}&limit=20`, {
        method: 'GET',
        priority: 'interactive',
        reason: 'Search users',
      });
      if (response.success && response.data) {
        users = response.data;
      }
    }

    // Strategy 3: exact email filter, only if nothing matched and it looks like one.
    if (users.length === 0 && trimmedQuery.includes('@')) {
      response = await makeApiRequest(
        `/api/v1/users?filter=profile.email eq "${trimmedQuery}"&limit=20`,
        {
          method: 'GET',
          priority: 'interactive',
          reason: 'Search users',
        },
      );
      if (response.success && response.data) {
        users = response.data;
      }
    }

    log.debug('User search complete', { count: users.length });
    return { success: true, data: users, count: users.length };
  } catch (error) {
    log.error('searchUsers error', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to search users',
    };
  }
}
