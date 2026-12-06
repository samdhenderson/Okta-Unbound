/**
 * @module sidepanel/components/users/passwordModes
 * @description The four password operations as the confirm modal presents them: their order,
 * their labels, their consequences, and which need a value.
 *
 * @remarks
 * - This is data, not a component, and it has its own file for that reason. The confirm's
 *   footer button and the field body both need the same answer to "can this run yet", and
 *   two copies of that rule would drift apart.
 * - Every string here is copy. Nothing branches on it, so it can be reworded freely. The type
 *   `PasswordChangeMode` is what gates (`docs/claims.md`, Evidence is structural).
 *
 * @see docs/claims.md
 */
import type { PasswordChangeMode } from '../../hooks/useUserLifecycleActions';

/** The picker's options, in the order an admin reaches for them. */
export const MODE_OPTIONS: ReadonlyArray<{ value: PasswordChangeMode; label: string }> = [
  { value: 'email-reset', label: 'Email them a reset link' },
  { value: 'set', label: 'Set a password now' },
  { value: 'set-and-expire', label: 'Set a one-time password' },
  { value: 'temp', label: 'Generate a temporary password' },
];

/**
 * What each mode actually does, in the reader's terms.
 *
 * A `Record`, so a new mode cannot ship without a sentence. "Reset password"
 * means four materially different things to the person on the other end of the
 * account, and the difference is not recoverable from the verb.
 */
export const MODE_CONSEQUENCE: Record<PasswordChangeMode, string> = {
  'email-reset':
    'Okta emails a one-time link. Nothing changes until they use it, and it is no help if you cannot reach their mailbox.',
  set: 'Takes effect immediately and stays in force. Nobody is prompted to change it, and it cannot be undone.',
  'set-and-expire':
    'Takes effect immediately, and Okta makes them replace it at next sign-in. Use this when you are handing the value over.',
  temp: 'Okta generates the value and makes them replace it at next sign-in. It is shown to you once and is not recoverable afterwards.',
};

/** The confirm button's label per mode. It names what pressing it will do. */
export const CONFIRM_LABEL: Record<PasswordChangeMode, string> = {
  'email-reset': 'Send Reset Email',
  set: 'Set Password',
  'set-and-expire': 'Set One-Time Password',
  temp: 'Generate Temporary Password',
};

/** Modes that need a value typed. The other two produce or send their own. */
export const NEEDS_VALUE: ReadonlySet<PasswordChangeMode> = new Set(['set', 'set-and-expire']);

/**
 * Whether the confirm button should be enabled for this mode and value.
 *
 * @param mode - The chosen operation.
 * @param password - The current field value.
 * @returns `true` when the action can run.
 */
export function canRunPasswordChange(mode: PasswordChangeMode, password: string): boolean {
  return !NEEDS_VALUE.has(mode) || password.length > 0;
}
