/**
 * @module hooks/useOktaApi/passwordOperations
 * @description The three password writes, and the only place in the extension
 * that handles a credential value.
 *
 * These are kept out of `userOperations` deliberately. Every other user write
 * moves an account between states Okta will move it back out of; these set or
 * invalidate a secret, and one of them hands a secret back. Concentrating them
 * lets one file state the handling rules and one review check them.
 *
 * **Four rules hold for everything below.**
 *
 * 1. **A password value never leaves this module's arguments.** It is not
 *    logged, not returned, not placed in an error message, and not recorded in
 *    the audit trail — `logger.ts` already forbids bodies, and a length or a
 *    prefix is a leak, not a summary.
 * 2. **A returned temporary password is read before validation and returned
 *    once.** `oktaUserSchema` deliberately strips `credentials`
 *    (`shared/schemas/okta.ts`), so the value is lifted off the raw body first.
 *    The caller shows it and drops it; nothing here retains it.
 * 3. **The outcome is three-state, never boolean.** A write to
 *    `/api/v1/users/{id}` is never retried on a dropped MV3 message port
 *    (`core.ts`), so a throw means the write **may** have applied. That is
 *    `'unknown'` — "could not confirm" — and never `'failed'`, which claims the
 *    account is unchanged. `profileOperations` makes the same distinction for
 *    the same reason.
 * 4. **None of these can be undone.** Okta never returns a password, so there is
 *    no prior state to capture and no restore to offer. The audit record says
 *    what happened; `useUndoAction`'s `NOT_UNDOABLE` table says why it stops
 *    there. See `docs/adr/0009-a-write-with-no-prior-state.md`.
 */

import type { CoreApi } from './core';
import type { OktaUser } from '@/shared/types';
import { oktaUserSchema } from '@/shared/schemas/okta';
import { createLogger } from '@/shared/utils/logger';

const log = createLogger('useOktaApi');

/**
 * The outcome of a password write.
 *
 * `'saved'` and `'saved-with-temp'` are separate arms rather than one arm with
 * an optional field so that a caller cannot receive a temporary password and
 * forget to present it — the value is shown once or it is lost.
 */
export type PasswordWriteResult =
  | { readonly kind: 'saved'; readonly user: OktaUser }
  | { readonly kind: 'saved-with-temp'; readonly user: OktaUser; readonly tempPassword: string }
  | { readonly kind: 'failed'; readonly error: string }
  | { readonly kind: 'unknown'; readonly error: string };

/** Copy for the ambiguous arm, written once so every path words it identically. */
const UNCONFIRMED =
  'The change could not be confirmed. Reload the user to check whether it applied.';

/**
 * Lift a temporary password off a raw Okta response body.
 *
 * Read before `oktaUserSchema` runs, because that schema strips `credentials`
 * and every other credential-shaped key by design.
 *
 * @param data - The unvalidated response body.
 * @returns The value, or `null` when Okta returned none or returned a non-string.
 */
function readTempPassword(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const value = (data as { tempPassword?: unknown }).tempPassword;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * Password writes for one Okta org.
 *
 * @param coreApi - The scheduler-routed request core.
 * @returns `setUserPassword`, `expirePassword`, `expirePasswordWithTempPassword`.
 */
export function createPasswordOperations(coreApi: CoreApi) {
  /**
   * Run one password write and normalise its outcome.
   *
   * @param userId - Okta user id, for the log line and nothing else.
   * @param endpoint - Same-origin path to POST to.
   * @param reason - History-tab reason, under the 80-character cap.
   * @param body - Request body, when the write carries one.
   * @param wantsTempPassword - Whether to expect a one-time value in the response.
   */
  const write = async (
    userId: string,
    endpoint: string,
    reason: string,
    body: unknown,
    wantsTempPassword: boolean,
  ): Promise<PasswordWriteResult> => {
    try {
      const response = await coreApi.makeApiRequest(endpoint, {
        method: 'POST',
        ...(body === undefined ? {} : { body }),
        reason,
      });

      if (!response.success) {
        // Okta was reached and refused. Its own message is the useful one — an
        // org password policy states exactly which rule the value broke — so it
        // is passed through rather than replaced with a generic failure.
        log.error('Password write rejected', { userId, reason });
        return { kind: 'failed', error: response.error || 'Okta rejected the password change' };
      }

      // Before validation: the schema strips credential material by design.
      const tempPassword = wantsTempPassword ? readTempPassword(response.data) : null;

      const parsed = oktaUserSchema.safeParse(response.data);
      if (!parsed.success) {
        // The transport said yes but the account is unreadable. The write very
        // likely applied, so this is `'unknown'` — never `'failed'`.
        log.error('Password write response failed validation', {
          userId,
          reason,
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            code: issue.code,
          })),
        });
        return { kind: 'unknown', error: UNCONFIRMED };
      }

      if (wantsTempPassword && tempPassword === null) {
        // Okta accepted the call but named no temporary password, so there is
        // nothing to read out to the person waiting for it. Saying "done" here
        // would send an admin to a value that does not exist.
        log.error('Okta returned no temporary password', { userId });
        return {
          kind: 'unknown',
          error: 'Okta accepted the request but returned no temporary password.',
        };
      }

      log.info('Password write applied', { userId, reason });
      return tempPassword === null
        ? { kind: 'saved', user: parsed.data }
        : { kind: 'saved-with-temp', user: parsed.data, tempPassword };
    } catch {
      // A throw from a non-GET is ambiguous by construction: `core.ts` does not
      // retry writes, so the request may have reached Okta.
      log.error('Password write outcome unknown', { userId, reason });
      return { kind: 'unknown', error: UNCONFIRMED };
    }
  };

  /**
   * Set a user's password directly, without validating the current one.
   *
   * The administrative set — the operation for an account whose mailbox cannot
   * be reached, which is what a reset email assumes. Takes effect immediately.
   *
   * @param userId - User whose password to set.
   * @param password - The new value. Never logged, never returned, never stored.
   * @returns {@link PasswordWriteResult}.
   * @remarks Rejected values come back as `'failed'` carrying Okta's own policy
   * message, which names the rule that was broken.
   */
  const setUserPassword = async (
    userId: string,
    password: string,
  ): Promise<PasswordWriteResult> => {
    if (password.length === 0) {
      throw new Error('Refusing to set an empty password');
    }
    return write(
      userId,
      `/api/v1/users/${encodeURIComponent(userId)}`,
      'Set user password',
      { credentials: { password: { value: password } } },
      false,
    );
  };

  /**
   * Expire a user's password, forcing a change at next sign-in.
   *
   * @param userId - User whose password to expire.
   * @returns {@link PasswordWriteResult}; never carries a temporary password.
   * @remarks Paired after {@link setUserPassword} when the value typed is a
   * handoff rather than a permanent password.
   */
  const expirePassword = async (userId: string): Promise<PasswordWriteResult> =>
    write(
      userId,
      `/api/v1/users/${encodeURIComponent(userId)}/lifecycle/expire_password`,
      'Expire user password',
      undefined,
      false,
    );

  /**
   * Expire a user's password and have Okta generate a one-time replacement.
   *
   * @param userId - User whose password to expire.
   * @returns {@link PasswordWriteResult}; `'saved-with-temp'` carries the value.
   * @remarks The returned value is shown once and never persisted. An accepted
   * call that names no value is `'unknown'`, not success — there is nothing to
   * read out.
   */
  const expirePasswordWithTempPassword = async (userId: string): Promise<PasswordWriteResult> =>
    write(
      userId,
      `/api/v1/users/${encodeURIComponent(userId)}/lifecycle/expire_password_with_temp_password`,
      'Expire password with temporary password',
      undefined,
      true,
    );

  return { setUserPassword, expirePassword, expirePasswordWithTempPassword };
}
