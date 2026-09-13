/**
 * @module sidepanel/components/policies/policyFilters
 * @description Pure filter helpers for the read-only Auth Policies list.
 *
 * The search predicate for the policy list, side-effect free, mirroring
 * `apps/appFilters.ts` and `groups/groupFilters.ts`.
 *
 * @remarks No sort: the tab renders policies in the order Okta returns them,
 * which is priority order. A sort control means a comparator here, not in the
 * component.
 */
import type { OktaPolicyListItem } from '../../../shared/schemas/okta';

/**
 * Filter policies by a case-insensitive substring of their name or description,
 * preserving priority order. A blank query returns the input array as-is, so a
 * memoized caller keeps its reference identity.
 */
export function filterPolicies(
  policies: OktaPolicyListItem[],
  query: string,
): OktaPolicyListItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return policies;
  return policies.filter(
    (policy) =>
      (policy.name ?? '').toLowerCase().includes(needle) ||
      (policy.description ?? '').toLowerCase().includes(needle),
  );
}
