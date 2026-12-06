/**
 * @module sidepanel/components/policies/policyStatus
 * @description The word and treatment for a policy or policy-rule lifecycle status.
 *
 * @remarks
 * - Policies and their rules share the `ACTIVE` / `INACTIVE` lifecycle. The list rows, the
 *   rung's header and the nested rules list share this one map.
 * - The words are the panel's words, Active and Inactive, never Okta's all-caps code
 *   (`docs/claims.md`).
 * - The raw status is untrusted. It is used only for this lookup.
 *
 * @see docs/claims.md
 */
import type { BadgeVariant } from '../shared/Badge';

/** A status the panel can name. */
export interface PolicyStatusMark {
  /** The word. */
  text: 'Active' | 'Inactive';
  /** The header fact's treatment. */
  variant: Extract<BadgeVariant, 'success' | 'neutral'>;
}

/**
 * The mark for a policy or rule status, or `null` for a status this map does not
 * know or Okta did not report. Such a status is withheld, never guessed and never printed raw.
 *
 * @param status - The status as Okta reported it.
 * @returns The word and treatment, or `null`.
 */
export function policyStatusMark(status?: string): PolicyStatusMark | null {
  if (status === 'ACTIVE') return { text: 'Active', variant: 'success' };
  if (status === 'INACTIVE') return { text: 'Inactive', variant: 'neutral' };
  return null;
}

/**
 * Badge classes for a status: success styling for `ACTIVE`, neutral for
 * `INACTIVE`.
 */
export function policyStatusClasses(status?: string): string {
  return status === 'ACTIVE'
    ? 'bg-success-light text-success-text border-success-light'
    : 'bg-neutral-50 text-neutral-600 border-neutral-200';
}

/** The status's word, or `null` when it is withheld (see {@link policyStatusMark}). */
export function policyStatusLabel(status?: string): string | null {
  return policyStatusMark(status)?.text ?? null;
}
