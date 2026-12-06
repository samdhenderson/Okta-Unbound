/**
 * @module sidepanel/components/users/UserLifecycleActions
 * @description The disclosure tier's body: the account-state verbs and their confirm modal.
 *
 * @remarks
 * - A pure view over the {@link useUserLifecycleActions} state machine: the suspend / unsuspend /
 *   reset-password buttons (gated by the user's status) and the confirmation modal that arms each
 *   action. All state and the scheduler-backed requests live in the hook.
 * - These are verbs whose object is the whole page, so they live behind the `ActionBar`'s **More**
 *   disclosure ({@link UserActionBar}) rather than in a card. Reading order is load-bearing: the
 *   non-destructive verbs first, a rule, then the destructive one alone on its own row with the
 *   consequence beside it. "Each asks to confirm" is stated once for the band, so nothing reads
 *   as a one-click action.
 * - Reset password is one verb with four modes. The strip offers one button because the admin's
 *   question is one question; the modal is where it forks into a reset email, a direct set, a
 *   one-time set, and a generated temporary value (`PasswordChangeFields`). Four buttons in a
 *   strip would ask the reader to choose before the consequences are in front of them.
 * - The confirm modal's title is a `Record` keyed on the action, never a chain of ternaries with
 *   one arm as the fallback: a fallback silently gives a newly added action the last one's title.
 * - This component issues nothing and logs nothing. The user's name and email appear only inside
 *   the confirm modal, through React's escaping. A typed password lives in this component's state
 *   for the life of the modal and is cleared on close.
 */
import React from 'react';
import { AlertMessage, Button, CopyButton, Eyebrow, Modal } from '../shared';
import type { OktaUser } from '../../../shared/types';
import type {
  LifecycleAction,
  PasswordChangeMode,
  PasswordConfirmInput,
} from '../../hooks/useUserLifecycleActions';
import PasswordChangeFields from './PasswordChangeFields';
import { CONFIRM_LABEL, canRunPasswordChange } from './passwordModes';

/** Props for {@link UserLifecycleActions}. */
export interface UserLifecycleActionsProps {
  /** The selected user the actions apply to. */
  user: OktaUser;
  /** True while a confirmed action is in flight (disables the trigger buttons). */
  isLifecycleLoading: boolean;
  /** The action awaiting confirmation, or null. Drives the confirm modal. */
  pendingLifecycleAction: LifecycleAction | null;
  /** Arm the confirm modal for an action. */
  onRequestAction: (action: LifecycleAction) => void;
  /** Dismiss the confirm modal without running the action. */
  onCancel: () => void;
  /** Run the armed action (the confirm button). */
  onConfirm: (input?: PasswordConfirmInput) => void;
  /** The one-time password Okta generated, or null when there is none to read out. */
  tempPassword?: string | null;
  /** Drop the one-time password; called when its surface is dismissed. */
  onDismissTempPassword?: () => void;
}

/** Statuses for which Okta accepts a password-reset email. */
const RESET_PASSWORD_STATUSES: ReadonlySet<OktaUser['status']> = new Set([
  'ACTIVE',
  'RECOVERY',
  'LOCKED_OUT',
  'PASSWORD_EXPIRED',
]);

/** The confirm modal's title per action. */
const MODAL_TITLE: Record<LifecycleAction, string> = {
  suspend: 'Suspend User',
  unsuspend: 'Unsuspend User',
  resetPassword: 'Reset Password',
};

/** The two actions confirmed with a sentence. A password change shows its own fields. */
type StatusAction = Exclude<LifecycleAction, 'resetPassword'>;

/** The confirm button and the sentence above it, per status action. */
const STATUS_CONFIRM: Record<
  StatusAction,
  { label: string; variant: 'danger' | 'primary'; lead: string; consequence: string }
> = {
  suspend: {
    label: 'Suspend',
    variant: 'danger',
    lead: 'Are you sure you want to suspend',
    consequence: 'They will be unable to sign in until unsuspended.',
  },
  unsuspend: {
    label: 'Unsuspend',
    variant: 'primary',
    lead: 'Unsuspend',
    consequence: 'They will regain the ability to sign in.',
  },
};

/**
 * The disclosure tier's body: the account-state verbs valid for this user's status,
 * and the confirmation modal that arms each of them. A deprovisioned user sees
 * the "no actions available" notice instead. All logic lives in
 * `useUserLifecycleActions`.
 */
const UserLifecycleActions: React.FC<UserLifecycleActionsProps> = ({
  user,
  isLifecycleLoading,
  pendingLifecycleAction,
  onRequestAction,
  onCancel,
  onConfirm,
  tempPassword = null,
  onDismissTempPassword,
}) => {
  const canResetPassword = RESET_PASSWORD_STATUSES.has(user.status);
  const isSuspended = user.status === 'SUSPENDED';
  // Suspend for an ACTIVE user, Unsuspend for a SUSPENDED one, and no destructive
  // row at all otherwise — never a disabled button offering what Okta would refuse.
  const hasDestructive = user.status === 'ACTIVE' || isSuspended;

  const [passwordMode, setPasswordMode] = React.useState<PasswordChangeMode>('email-reset');
  // Whether the one-time password has reached the clipboard. Until it has, a
  // close asks first — it is the only copy there will ever be. Reset whenever a
  // new value arrives.
  const [tempCopied, setTempCopied] = React.useState(false);
  const [shownTemp, setShownTemp] = React.useState(tempPassword);
  if (shownTemp !== tempPassword) {
    setShownTemp(tempPassword);
    setTempCopied(false);
  }
  const [password, setPassword] = React.useState('');

  // The value is a credential: it is dropped whenever the modal leaves, whichever
  // way it leaves, rather than lingering behind a closed dialog.
  const forgetPassword = React.useCallback(() => {
    setPassword('');
    setPasswordMode('email-reset');
  }, []);

  const handleCancel = () => {
    forgetPassword();
    onCancel();
  };

  const handleConfirm = () => {
    if (pendingLifecycleAction === 'resetPassword') {
      onConfirm({ mode: passwordMode, password });
    } else {
      onConfirm();
    }
    forgetPassword();
  };

  const isPassword = pendingLifecycleAction === 'resetPassword';
  const statusConfirm =
    pendingLifecycleAction && pendingLifecycleAction !== 'resetPassword'
      ? STATUS_CONFIRM[pendingLifecycleAction]
      : null;
  const confirmLabel = isPassword ? CONFIRM_LABEL[passwordMode] : (statusConfirm?.label ?? '');
  const confirmDisabled = isPassword && !canRunPasswordChange(passwordMode, password);

  return (
    <>
      {user.status !== 'DEPROVISIONED' ? (
        <div className="space-y-(--sp-field)">
          <div className="flex items-center justify-between gap-2">
            <Eyebrow>Account state</Eyebrow>
            {/* Stated once for the band, not per button. */}
            <span className="text-xs text-neutral-600">Each asks to confirm</span>
          </div>

          {canResetPassword && (
            <div className="flex flex-wrap gap-(--sp-field)">
              <Button
                variant="secondary"
                size="sm"
                icon="refresh"
                disabled={isLifecycleLoading}
                onClick={() => onRequestAction('resetPassword')}
              >
                Reset password
              </Button>
            </div>
          )}

          {canResetPassword && hasDestructive && <div className="h-px bg-neutral-200" />}

          {/*
            The destructive verb alone on its row, with what it costs stated
            beside it rather than only inside the modal it opens.
          */}
          {hasDestructive && (
            <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
              <span className="text-xs text-danger-text">
                {isSuspended ? 'Restores sign-in immediately' : 'Blocks sign-in until reversed'}
              </span>
              {isSuspended ? (
                <Button
                  variant="primary"
                  size="sm"
                  icon="refresh"
                  disabled={isLifecycleLoading}
                  onClick={() => onRequestAction('unsuspend')}
                >
                  Unsuspend user
                </Button>
              ) : (
                <Button
                  variant="danger"
                  size="sm"
                  icon="pause"
                  disabled={isLifecycleLoading}
                  onClick={() => onRequestAction('suspend')}
                >
                  Suspend user
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-neutral-500">
          No lifecycle actions are available for deprovisioned users.
        </p>
      )}

      {/* Confirmation modal for lifecycle actions */}
      <Modal
        isOpen={pendingLifecycleAction !== null}
        onClose={handleCancel}
        title={pendingLifecycleAction ? MODAL_TITLE[pendingLifecycleAction] : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={handleCancel}>
              Cancel
            </Button>
            <Button
              variant={statusConfirm?.variant ?? 'primary'}
              size="sm"
              disabled={confirmDisabled}
              onClick={handleConfirm}
            >
              {confirmLabel}
            </Button>
          </>
        }
      >
        {isPassword ? (
          <PasswordChangeFields
            email={user.profile.email}
            mode={passwordMode}
            onModeChange={setPasswordMode}
            password={password}
            onPasswordChange={setPassword}
            disabled={isLifecycleLoading}
          />
        ) : (
          statusConfirm && (
            <p className="text-sm text-neutral-700">
              {statusConfirm.lead}{' '}
              <strong className="text-neutral-900">
                {user.profile.firstName} {user.profile.lastName}
              </strong>
              ? {statusConfirm.consequence}
            </p>
          )
        )}
      </Modal>

      {/*
        Okta returns the temporary password once and never again, so this is the
        only chance to read it. It is deliberately a second modal rather than a
        banner: a value that cannot be recovered should not be dismissible by
        scrolling past it — and, until it has been copied, Escape, the overlay,
        × and Done all ask first (`guardClose`). A second Escape still closes.
      */}
      <Modal
        isOpen={tempPassword !== null}
        onClose={() => onDismissTempPassword?.()}
        title="Temporary password"
        size="sm"
        guardClose={{
          active: !tempCopied,
          message:
            'Not copied yet. Close without it? Getting a new one means resetting the password again.',
          keepLabel: 'Back to password',
          discardLabel: 'Close without copying',
        }}
        footer={(requestClose) => (
          <Button variant="primary" size="sm" onClick={requestClose}>
            Done
          </Button>
        )}
      >
        <div className="space-y-(--sp-field)">
          <AlertMessage
            message={{
              text: 'Okta returns this password once. Copy it before you close; it cannot be shown again.',
              type: 'warning',
            }}
          />
          <div className="flex items-center justify-between gap-2 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2">
            <code className="font-mono text-sm break-all text-neutral-900">{tempPassword}</code>
            <CopyButton
              getText={() => tempPassword ?? ''}
              label="Copy"
              onCopied={() => setTempCopied(true)}
            />
          </div>
          <p className="text-sm text-neutral-700">
            <strong className="text-neutral-900">
              {user.profile.firstName} {user.profile.lastName}
            </strong>{' '}
            must replace it at their next sign-in.
          </p>
        </div>
      </Modal>
    </>
  );
};

export default UserLifecycleActions;
