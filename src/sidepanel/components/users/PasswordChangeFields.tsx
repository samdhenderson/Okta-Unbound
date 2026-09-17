/**
 * @module sidepanel/components/users/PasswordChangeFields
 * @description The body of the Reset Password confirm: which of the four
 * operations to run, and the value when one is needed.
 *
 * A pure controlled view — it holds no state, issues nothing, and logs nothing.
 * The password it renders lives in the caller's state for the life of the modal
 * and is dropped when the modal closes.
 *
 * The four modes are one question with four answers, so they are a picker inside
 * one confirm rather than four verbs in the strip. Each carries its consequence
 * beside it, because "reset password" means four materially different things to
 * the person on the other end of the account and the difference is not
 * recoverable from the verb.
 */
import React from 'react';
import { Button, Eyebrow, IconButton, Input, Select } from '../shared';
import Icon from '../shared/Icon';
import type { PasswordChangeMode } from '../../hooks/useUserLifecycleActions';
import { generatePassword } from '../../../shared/utils/password';
import { MODE_CONSEQUENCE, MODE_OPTIONS, NEEDS_VALUE } from './passwordModes';

/** Props for {@link PasswordChangeFields}. */
export interface PasswordChangeFieldsProps {
  /** Who the change applies to, for the email named in the reset-link copy. */
  email: string;
  /** The chosen operation. */
  mode: PasswordChangeMode;
  /** Report a new choice. */
  onModeChange: (mode: PasswordChangeMode) => void;
  /** The typed value. Empty for the modes that need none. */
  password: string;
  /** Report a new value. */
  onPasswordChange: (password: string) => void;
  /** True while a confirmed action is in flight. */
  disabled?: boolean;
}

/**
 * The Reset Password confirm's body: the mode picker, its consequence, and the
 * value field for the two modes that take one.
 *
 * @param props - See {@link PasswordChangeFieldsProps}.
 */
const PasswordChangeFields: React.FC<PasswordChangeFieldsProps> = ({
  email,
  mode,
  onModeChange,
  password,
  onPasswordChange,
  disabled = false,
}) => {
  const [revealed, setRevealed] = React.useState(false);

  // A revealed value must not survive a mode change: switching away and back is
  // how a field gets left on screen in a shared-screen session.
  const handleModeChange = (next: string) => {
    setRevealed(false);
    onPasswordChange('');
    onModeChange(next as PasswordChangeMode);
  };

  return (
    <div className="space-y-(--sp-field)">
      <Select
        label="What should happen"
        value={mode}
        onChange={handleModeChange}
        options={MODE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
        disabled={disabled}
      />

      <p className="text-sm text-neutral-700">{MODE_CONSEQUENCE[mode]}</p>

      {mode === 'email-reset' && (
        <p className="text-sm text-neutral-700">
          The link goes to <strong className="text-neutral-900">{email}</strong>.
        </p>
      )}

      {NEEDS_VALUE.has(mode) && (
        <div className="space-y-(--sp-field)">
          <div className="flex items-center justify-between gap-2">
            <Eyebrow>New password</Eyebrow>
            <Button
              variant="secondary"
              size="xs"
              icon="refresh"
              disabled={disabled}
              onClick={() => {
                setRevealed(true);
                onPasswordChange(generatePassword());
              }}
            >
              Generate
            </Button>
          </div>

          <Input
            type={revealed ? 'text' : 'password'}
            value={password}
            onChange={onPasswordChange}
            ariaLabel="New password"
            placeholder="Type or generate a value"
            disabled={disabled}
            trailingInteractive
            trailing={
              <IconButton
                label={revealed ? 'Hide password' : 'Show password'}
                size="sm"
                variant="ghost"
                active={revealed}
                onClick={() => setRevealed((shown) => !shown)}
              >
                <Icon type={revealed ? 'eye-off' : 'eye'} size="sm" />
              </IconButton>
            }
          />

          <p className="text-xs text-neutral-500">
            Your org&rsquo;s password policy still applies. If Okta refuses the value, it says which
            rule it broke.
          </p>
        </div>
      )}
    </div>
  );
};

export default PasswordChangeFields;
