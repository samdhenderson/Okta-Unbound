/**
 * @module hooks/useOktaApi/policyOperations
 * @description Read-only authentication/access policy operations (Auth Policies tab).
 *
 * Lists policies of a given type, reads a policy's rules, and resolves the access
 * policy attached to an app. Read-only: nothing here mutates a policy, a rule,
 * or an app.
 *
 * @remarks `getAppAccessPolicyId` never throws: it degrades to `null`, because
 * policy endpoints are commonly forbidden for non-super-admins and one failure
 * must not break the panel. `getPolicyRules` throws with the failing status,
 * because its one caller shows the rules and a 403 rendered as "no rules" is a
 * false claim (`docs/claims.md`).
 *
 * `listPolicies` is the exception, and deliberately so: collapsing it to `[]`
 * left every caller unable to tell an org with no policies from a role that
 * cannot read them, which is exactly the "or" a surface is forbidden to print
 * (`docs/claims.md`). It returns a {@link PolicyListResult} instead — a refusal
 * is a distinct outcome carrying Okta's own 403, not a shorter list. A caller
 * that genuinely only wants rows says so at the call site with
 * {@link policiesOrNone}.
 */

import type { CoreApi } from './core';
import {
  oktaPolicyListItemSchema,
  oktaPolicyRuleSchema,
  parseOktaList,
  type OktaPolicyListItem,
  type OktaPolicyRule,
} from '@/shared/schemas/okta';
import { fetchAllPages, PaginatedFetchError, OKTA_PAGE_SIZE } from '@/shared/utils/oktaPagination';
import { createLogger } from '@/shared/utils/logger';
import { failedRequestError, readFailureOf, type ReadFailure } from '@/shared/readFailure';

const log = createLogger('policyOperations');

/**
 * The Okta policy types this module can list. `ACCESS_POLICY` (app sign-on) is
 * the default and the one the Auth Policies tab is built around.
 */
export const OKTA_POLICY_TYPES = [
  'ACCESS_POLICY',
  'OKTA_SIGN_ON',
  'MFA_ENROLL',
  'PASSWORD',
] as const;

/** One of the {@link OKTA_POLICY_TYPES} values. */
export type OktaPolicyType = (typeof OKTA_POLICY_TYPES)[number];

/**
 * What one {@link createPolicyOperations} `listPolicies` call established.
 *
 * Three outcomes, never two. `listed` with an empty array is Okta positively
 * reporting no policies of that type; `forbidden` is Okta refusing the read for
 * the signed-in admin role; `failed` is everything else. The distinction is
 * carried in the type rather than in a sentence, so a surface can state which one
 * happened instead of printing both and letting the reader pick (`docs/claims.md`).
 */
export type PolicyListResult =
  | { readonly outcome: 'listed'; readonly policies: OktaPolicyListItem[] }
  | { readonly outcome: 'forbidden' }
  | {
      readonly outcome: 'failed';
      /** Log text; may be Okta's own words, so no surface renders it. */
      readonly message: string;
      /** Why, as a reason code (`shared/readFailure`): what a surface renders. */
      readonly failure: ReadFailure;
    };

/**
 * HTTP status Okta answers with when the signed-in admin role may not read
 * policies. `401` is deliberately **not** here: that is an expired session, which
 * the scheduler already handles as a re-auth rather than a permissions verdict.
 */
const FORBIDDEN_STATUS = 403;

/**
 * The rows from a {@link PolicyListResult}, collapsing a refusal or a failure to
 * none.
 *
 * For callers that genuinely cannot act on the difference — a multi-entity search
 * that has its own no-results state, a collection loader resolving ids to names.
 * Named rather than inlined so the collapse is a visible decision at the call
 * site instead of a silent `?? []`.
 */
export function policiesOrNone(result: PolicyListResult): OktaPolicyListItem[] {
  return result.outcome === 'listed' ? result.policies : [];
}

/**
 * Shape an Okta id must match to be accepted as a policy id. Guards href parsing
 * so a surprising `_links` value cannot reach a request path unchecked.
 */
const POLICY_ID_PATTERN = /^(?:rst|00p)[A-Za-z0-9]{15,}$/;

/**
 * Read `_links.accessPolicy.href` off an unknown-shaped value without trusting it.
 *
 * @param links - The app's `_links` value (typed `unknown`; shape varies per app).
 * @returns The href string when present, else `null`.
 */
function readAccessPolicyHref(links: unknown): string | null {
  if (!links || typeof links !== 'object') return null;
  const accessPolicy = (links as Record<string, unknown>).accessPolicy;
  if (!accessPolicy || typeof accessPolicy !== 'object') return null;
  const href = (accessPolicy as Record<string, unknown>).href;
  return typeof href === 'string' ? href : null;
}

/**
 * Extract the trailing path segment of a policy href (`…/api/v1/policies/{id}`).
 *
 * @param href - Raw href from `_links.accessPolicy.href`.
 * @returns The last non-empty path segment, or `null` when there is none.
 * @remarks Query string and fragment are stripped first, and trailing slashes are
 * ignored, so `…/policies/{id}/?x=1` still yields `{id}`. Parsed as a string
 * rather than via `new URL` so a relative href works too.
 */
function trailingSegment(href: string): string | null {
  const path = href.split('?')[0].split('#')[0].replace(/\/+$/, '');
  const segment = path.split('/').pop();
  return segment ? segment : null;
}

/**
 * Resolve the attached access-policy id from an app's `_links`, without trusting it.
 *
 * Pure, so a caller already holding the app record (the app Overview reads it
 * from the `['appDetail', appId]` cache entry) derives the policy id without a
 * second `GET /api/v1/apps/{id}`.
 *
 * @param links - The app's `_links` value (typed `unknown`; shape varies per app).
 * @returns The access policy id, or `null` when there is no access-policy link, the
 * href is unparseable, or the extracted segment does not look like an Okta policy id.
 * @remarks The extracted segment is checked against {@link POLICY_ID_PATTERN}, so
 * a hostile or malformed href cannot flow into a follow-up request path.
 */
export function extractAccessPolicyId(links: unknown): string | null {
  const href = readAccessPolicyHref(links);
  if (!href) return null;

  const candidate = trailingSegment(href);
  if (!candidate || !POLICY_ID_PATTERN.test(candidate)) return null;

  return candidate;
}

/**
 * Build read-only policy operations bound to a {@link CoreApi} transport.
 *
 * @param coreApi - Shared transport surface.
 * @returns `{ listPolicies, getPolicyRules, getAppAccessPolicyId }`.
 */
export function createPolicyOperations(coreApi: CoreApi) {
  /**
   * List every policy of one type, following `Link` pagination (200 per page).
   *
   * @param type - Policy type to list; defaults to `'ACCESS_POLICY'`.
   * @returns A {@link PolicyListResult} — never throws. `listed` carries every
   * validated policy across all pages (an empty array meaning Okta reported
   * none); `forbidden` means the admin role may not read policies; `failed`
   * carries the message for anything else.
   * @remarks Issued at `normal` priority. Each page is validated with
   * {@link oktaPolicyListItemSchema}, so malformed rows are dropped leniently
   * rather than thrown on. The 403 costs nothing to detect: the status rode in on
   * the response that failed the walk.
   */
  const listPolicies = async (
    type: OktaPolicyType = 'ACCESS_POLICY',
  ): Promise<PolicyListResult> => {
    try {
      const policies = await fetchAllPages<OktaPolicyListItem>(
        (url) =>
          coreApi.makeApiRequest(url, {
            method: 'GET',
            priority: 'normal',
            reason: `List ${type} policies`,
          }),
        `/api/v1/policies?type=${encodeURIComponent(type)}&limit=${OKTA_PAGE_SIZE}`,
        {
          schema: oktaPolicyListItemSchema,
          context: 'GET /api/v1/policies',
        },
      );
      return { outcome: 'listed', policies };
    } catch (error) {
      const forbidden = error instanceof PaginatedFetchError && error.status === FORBIDDEN_STATUS;
      // Outcome + type + status only: never the response body or the error payload.
      log.error('listPolicies failed', {
        code: forbidden ? 'list_policies_forbidden' : 'list_policies_failed',
        type,
      });
      if (forbidden) return { outcome: 'forbidden' };
      return {
        outcome: 'failed',
        message: error instanceof Error ? error.message : 'Failed to list policies',
        failure: readFailureOf(error),
      };
    }
  };

  /**
   * Read the rules attached to one policy.
   *
   * @param policyId - Policy whose rules to read.
   * @returns The validated rules.
   * @throws An `OktaRequestError` carrying the status when Okta refuses or fails
   * the read, and whatever the transport threw otherwise.
   * @remarks Single request at `normal` priority — the rules endpoint is not
   * paginated in practice (a policy holds a handful of rules).
   */
  const getPolicyRules = async (policyId: string): Promise<OktaPolicyRule[]> => {
    try {
      const response = await coreApi.makeApiRequest(
        `/api/v1/policies/${encodeURIComponent(policyId)}/rules`,
        { method: 'GET', priority: 'normal', reason: 'Load policy rules' },
      );
      if (!response.success) throw failedRequestError(response, 'Policy rules read failed');
      return parseOktaList(oktaPolicyRuleSchema, response.data, 'GET /api/v1/policies/{id}/rules');
    } catch (error) {
      // Identifier + outcome only.
      log.error('getPolicyRules failed', { code: 'policy_rules_failed', policyId });
      throw error;
    }
  };

  /**
   * Resolve the id of the access policy attached to an app.
   *
   * @param appId - App to inspect.
   * @returns The access policy id, or `null` when the app has no access policy
   * link, the link is unparseable, the extracted id does not look like an Okta
   * policy id, or the request fails. Never throws.
   * @remarks Okta exposes the attachment only as `_links.accessPolicy.href` on
   * `GET /api/v1/apps/{id}`; parsing and validation live in the pure
   * {@link extractAccessPolicyId}. Prefer that helper when the app record is
   * already in hand — this wrapper costs a request.
   */
  const getAppAccessPolicyId = async (appId: string): Promise<string | null> => {
    try {
      const response = await coreApi.makeApiRequest(`/api/v1/apps/${encodeURIComponent(appId)}`, {
        method: 'GET',
        priority: 'normal',
        reason: 'Resolve app access policy',
      });
      if (!response.success || !response.data || typeof response.data !== 'object') return null;

      return extractAccessPolicyId((response.data as Record<string, unknown>)._links);
    } catch {
      // Identifier + outcome only.
      log.error('getAppAccessPolicyId failed', { code: 'app_access_policy_failed', appId });
      return null;
    }
  };

  return { listPolicies, getPolicyRules, getAppAccessPolicyId };
}
