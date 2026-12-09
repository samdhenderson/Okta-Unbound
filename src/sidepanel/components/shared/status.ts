/**
 * @module sidepanel/components/shared/status
 * @description The single status and severity vocabulary shared by UI components.
 *
 * @remarks
 * - The canonical values are `success`, `warning`, `danger` and `info`. This project uses
 *   `danger`, never `error`.
 * - `AlertMessage` is one of the components that consumes it.
 */

/** Canonical status/severity value used to drive component colour and iconography. */
export type StatusType = 'success' | 'warning' | 'danger' | 'info';

/**
 * Badge variant for an Okta *user* status: the canonical {@link StatusType}
 * values plus `neutral` for dormant/unknown states (`STAGED`, unrecognized),
 * which render as an uncolored badge rather than an informational one.
 */
export type UserStatusVariant = StatusType | 'neutral';

/** The single status → variant decision, shared by every user-status badge. */
const USER_STATUS_VARIANTS: Record<string, UserStatusVariant> = {
  ACTIVE: 'success',
  PROVISIONED: 'info',
  STAGED: 'neutral',
  SUSPENDED: 'warning',
  RECOVERY: 'info',
  PASSWORD_EXPIRED: 'warning',
  LOCKED_OUT: 'danger',
  DEPROVISIONED: 'danger',
};

/**
 * Map an Okta user status to its badge variant. The one shared source of truth
 * for user-status badge colouring; unknown statuses fall back to `neutral`.
 */
export function userStatusVariant(status: string): UserStatusVariant {
  return USER_STATUS_VARIANTS[status] ?? 'neutral';
}

/** An Okta user status in the panel's words, the ones the Admin Console shows. */
const USER_STATUS_WORDS: Record<string, string> = {
  ACTIVE: 'Active',
  STAGED: 'Staged',
  PROVISIONED: 'Pending activation',
  RECOVERY: 'Password reset',
  PASSWORD_EXPIRED: 'Password expired',
  LOCKED_OUT: 'Locked out',
  SUSPENDED: 'Suspended',
  DEPROVISIONED: 'Deactivated',
};

/**
 * An Okta user status as the panel says it. A status this map does not know reads as
 * Okta's own code rather than a guess at its name.
 */
export function userStatusWord(status: string): string {
  return USER_STATUS_WORDS[status] ?? status;
}
