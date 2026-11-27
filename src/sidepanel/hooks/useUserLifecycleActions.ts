/**
 * @module sidepanel/hooks/useUserLifecycleActions
 * @description Confirm-gated Okta user lifecycle actions — suspend, unsuspend,
 * and the four ways a password gets changed.
 *
 * Owns the pending-action and in-flight state behind the Users tab's confirmation
 * modal and runs the chosen action through `useOktaApi` (the rate-limited
 * scheduler path). On success it reports a user-facing message and cheaply
 * refreshes just the user's status (one `getUserById`) without reloading
 * memberships. Failures surface as a `danger` result; the caller owns the
 * selected user and the result banner.
 *
 * **Password changes are one action with four modes, not four actions.** From the
 * reader's side there is one question — *this account's password is a problem,
 * fix it* — and four answers to it, so they share a verb, a confirm and a record.
 * {@link PasswordChangeMode} is the code that distinguishes them.
 *
 * Three rules govern the password path specifically:
 *
 * - **A typed password lives here and nowhere else.** It arrives as an argument
 *   to {@link UseUserLifecycleActionsReturn.confirmLifecycleAction}, goes
 *   straight to `passwordOperations`, and is never held in this hook's state.
 * - **A temporary password Okta generates is held once, briefly.** It is state,
 *   because it has to be read out; `clearTempPassword` is the caller's
 *   obligation and the modal's close handler calls it.
 * - **Nothing here is undoable.** Every mode writes an audit entry through
 *   `logPasswordChangeAction`; none of them captures prior state, because Okta
 *   returns none (`docs/adr/0009-a-write-with-no-prior-state.md`).
 */

import { useState, useCallback, useEffect } from 'react';
import type { OktaUser } from '../../shared/types';
import type { PasswordChangeMode } from '../../shared/undoTypes';
import { logPasswordChangeAction } from '../../shared/undoManager';
import { createLogger } from '../../shared/utils/logger';
import { readFailureOf } from '../../shared/readFailure';
import { readFailureText } from '../components/shared/readFailureText';
import { useOktaApi } from './useOktaApi';

const log = createLogger('useUserLifecycleActions');

/**
 * The sentence for an action that did not land, from the failure's reason code.
 * Never `result.error` or a thrown message: either can carry Okta's own text.
 */
function failureText(failure: unknown): string {
  return `The operation failed. ${readFailureText(readFailureOf(failure))}`;
}

/**
 * Record a password change, and never let the recording change the outcome.
 *
 * The write already happened. A history entry that cannot be saved — storage
 * quota, a mocked environment, a serialisation fault — is a bookkeeping failure,
 * and reporting it as though the password change had failed would tell an admin
 * the opposite of what is true about the account.
 *
 * @remarks Identifiers and outcomes only; the arguments carry no value.
 */
async function record(...args: Parameters<typeof logPasswordChangeAction>): Promise<void> {
  try {
    await logPasswordChangeAction(...args);
  } catch {
    log.error('Password change happened but could not be recorded', { userId: args[0] });
  }
}

export type { PasswordChangeMode };

/** User lifecycle operation triggered from the profile card. */
export type LifecycleAction = 'suspend' | 'unsuspend' | 'resetPassword';

/**
 * What the confirm button hands back for a `'resetPassword'` action.
 *
 * `password` is required by `'set'` and `'set-and-expire'` and meaningless to
 * the other two; the modal is what enforces that, because it is the only thing
 * that knows whether the field was filled in.
 */
export interface PasswordConfirmInput {
  mode: PasswordChangeMode;
  password?: string;
}

/** Outcome message emitted by a lifecycle action (a subset of the shared alert data). */
export interface LifecycleResult {
  text: string;
  type: 'success' | 'danger';
}

/** Options for {@link useUserLifecycleActions}. */
interface UseUserLifecycleActionsOptions {
  /** Tab whose scheduler runs the lifecycle requests. */
  targetTabId: number | undefined;
  /** The user the actions apply to; actions no-op when null. */
  selectedUser: OktaUser | null;
  /** Reports the action outcome (success copy or a `danger` failure message). */
  onResult: (result: LifecycleResult) => void;
  /** Applies the refreshed status back onto the selected user. */
  onUserStatusRefresh: (status: OktaUser['status']) => void;
}

/** Return shape of {@link useUserLifecycleActions}. */
interface UseUserLifecycleActionsReturn {
  /** The action awaiting confirmation, or `null`. Drives the confirm modal's open state. */
  pendingLifecycleAction: LifecycleAction | null;
  /** Arms (or dismisses) the confirm modal for an action. */
  setPendingLifecycleAction: (action: LifecycleAction | null) => void;
  /** True while a confirmed action is in flight. */
  isLifecycleLoading: boolean;
  /**
   * Runs the pending action. A `'resetPassword'` action requires `input`; the
   * other two ignore it.
   */
  confirmLifecycleAction: (input?: PasswordConfirmInput) => Promise<void>;
  /**
   * The one-time password Okta generated, until the caller clears it. `null`
   * whenever there is nothing to read out — which is every mode but `'temp'`.
   */
  tempPassword: string | null;
  /** Drop the one-time password. Call from whatever dismisses the surface showing it. */
  clearTempPassword: () => void;
}

const SUCCESS_MESSAGES: Record<LifecycleAction, string> = {
  suspend: 'User suspended successfully. They can no longer sign in.',
  unsuspend: 'User unsuspended successfully. They can now sign in.',
  // Superseded per mode by PASSWORD_SUCCESS below; kept so the Record stays
  // exhaustive over LifecycleAction.
  resetPassword: 'Password reset email sent successfully.',
};

/**
 * What each password mode says on success. A `Record`, so a new mode is a
 * compile error here rather than a silently generic "Done".
 */
const PASSWORD_SUCCESS: Record<PasswordChangeMode, string> = {
  'email-reset': 'Password reset email sent. The link is one-time and expires.',
  set: 'Password set. It is in force now — this cannot be undone.',
  'set-and-expire': 'Password set, and the user must change it at next sign-in.',
  temp: 'Temporary password generated. It is shown once and the user must change it.',
};

/** Hook backing the Users tab's lifecycle actions and their confirmation modal. */
export function useUserLifecycleActions({
  targetTabId,
  selectedUser,
  onResult,
  onUserStatusRefresh,
}: UseUserLifecycleActionsOptions): UseUserLifecycleActionsReturn {
  const [pendingLifecycleAction, setPendingLifecycleAction] = useState<LifecycleAction | null>(
    null,
  );
  const [isLifecycleLoading, setIsLifecycleLoading] = useState(false);
  const [tempPassword, setTempPassword] = useState<string | null>(null);

  const {
    suspendUser,
    unsuspendUser,
    resetPassword,
    setUserPassword,
    expirePassword,
    expirePasswordWithTempPassword,
    getUserById,
  } = useOktaApi({ targetTabId: targetTabId ?? null });

  const clearTempPassword = useCallback(() => setTempPassword(null), []);

  // A temp password belongs to the user it was minted for, and an armed confirm
  // belongs to the user it was armed against. The selected user can change out
  // from under both — a cross-tab deep link swaps it without anyone closing the
  // modal — so both are dropped the moment the id changes, rather than being
  // shown against the wrong name.
  const selectedUserId = selectedUser?.id ?? null;
  useEffect(() => {
    setPendingLifecycleAction(null);
    setTempPassword(null);
  }, [selectedUserId]);

  const confirmLifecycleAction = useCallback(
    async (input?: PasswordConfirmInput) => {
      if (!selectedUser || !pendingLifecycleAction) return;

      // Capture before clearing, so the success-message lookup still works.
      const action = pendingLifecycleAction;
      setIsLifecycleLoading(true);
      setPendingLifecycleAction(null);
      setTempPassword(null);

      try {
        if (action !== 'resetPassword') {
          const result =
            action === 'suspend'
              ? await suspendUser(selectedUser.id)
              : await unsuspendUser(selectedUser.id);

          if (!result.success) {
            onResult({ text: failureText(result), type: 'danger' });
            return;
          }

          onResult({ text: SUCCESS_MESSAGES[action], type: 'success' });
          const refreshed = await getUserById(selectedUser.id);
          if (refreshed) onUserStatusRefresh(refreshed.status as OktaUser['status']);
          return;
        }

        const mode = input?.mode ?? 'email-reset';
        const login = selectedUser.profile?.login ?? '';
        const name =
          `${selectedUser.profile?.firstName ?? ''} ${selectedUser.profile?.lastName ?? ''}`.trim();

        // The reset email is not a password write and keeps its own transport,
        // but it is the same question answered a different way, so it records
        // the same entry.
        if (mode === 'email-reset') {
          const result = await resetPassword(selectedUser.id);
          if (!result.success) {
            onResult({ text: failureText(result), type: 'danger' });
            return;
          }
          await record(selectedUser.id, login, name, mode);
          onResult({ text: PASSWORD_SUCCESS[mode], type: 'success' });
          return;
        }

        const write =
          mode === 'temp'
            ? await expirePasswordWithTempPassword(selectedUser.id)
            : await setUserPassword(selectedUser.id, input?.password ?? '');

        if (write.kind === 'failed') {
          // Okta's own message names the policy rule that was broken, which is
          // the only thing that tells an admin what to type instead.
          onResult({ text: write.error, type: 'danger' });
          return;
        }

        if (write.kind === 'unknown') {
          // The write may have applied, so it is recorded — as `'partial'`,
          // which is the history's word for "nobody confirmed this".
          await record(selectedUser.id, login, name, mode, { status: 'partial' });
          onResult({ text: write.error, type: 'danger' });
          return;
        }

        if (write.kind === 'saved-with-temp') {
          setTempPassword(write.tempPassword);
        }

        // The second leg of a one-time handoff. Its failure does not undo the
        // first: the password is set either way, and saying only "done" would
        // hide that the user will not be made to replace it.
        let expired: boolean | undefined;
        if (mode === 'set-and-expire') {
          const expiry = await expirePassword(selectedUser.id);
          expired = expiry.kind === 'saved' || expiry.kind === 'saved-with-temp';
        }

        await record(selectedUser.id, login, name, mode, { expired });

        if (expired === false) {
          onResult({
            text: 'Password set, but the forced change at next sign-in was not applied. The password works as a permanent one.',
            type: 'danger',
          });
        } else {
          onResult({ text: PASSWORD_SUCCESS[mode], type: 'success' });
        }

        const refreshed = await getUserById(selectedUser.id);
        if (refreshed) onUserStatusRefresh(refreshed.status as OktaUser['status']);
      } catch (err: unknown) {
        onResult({ text: failureText(err), type: 'danger' });
      } finally {
        setIsLifecycleLoading(false);
      }
    },
    [
      selectedUser,
      pendingLifecycleAction,
      suspendUser,
      unsuspendUser,
      resetPassword,
      setUserPassword,
      expirePassword,
      expirePasswordWithTempPassword,
      getUserById,
      onResult,
      onUserStatusRefresh,
    ],
  );

  return {
    pendingLifecycleAction,
    setPendingLifecycleAction,
    isLifecycleLoading,
    confirmLifecycleAction,
    tempPassword,
    clearTempPassword,
  };
}
