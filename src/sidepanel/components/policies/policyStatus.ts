/**
 * @module sidepanel/components/policies/policyStatus
 * @description Shared badge styling for a policy / policy-rule lifecycle status.
 *
 * Policies and their rules share the `ACTIVE` / `INACTIVE` lifecycle, so the
 * cards and the nested rules list share one colour map.
 */

/**
 * Badge classes for a policy or rule status: success styling for `ACTIVE`,
 * neutral for every other or missing value. The raw status is untrusted and used
 * only for this lookup.
 */
export function policyStatusClasses(status?: string): string {
  return status === 'ACTIVE'
    ? 'bg-success-light text-success-text border-success-light'
    : 'bg-neutral-50 text-neutral-600 border-neutral-200';
}

/** The status verbatim, or `'UNKNOWN'` when the field is absent. */
export function policyStatusLabel(status?: string): string {
  return status ?? 'UNKNOWN';
}
