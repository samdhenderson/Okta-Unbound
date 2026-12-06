import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import UserLifecycleActions from './UserLifecycleActions';
import { mockUsers } from '../../../test/mocks/fixtures';
import type { OktaUser } from '../../../shared/types';

const user = (over: Partial<OktaUser> = {}): OktaUser => ({
  ...mockUsers[10],
  status: 'ACTIVE',
  ...over,
});

/** The Manage tier's body: the account-state verbs + their confirm modal (status-gated). */
const meta = {
  title: 'Components/App screens/Users/UserLifecycleActions',
  component: UserLifecycleActions,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "The Manage tier's body on the user-detail rung: the account-state verbs plus their " +
          'confirmation modal, gated by user status. Reading order is deliberate — the ' +
          'non-destructive verbs first, a rule, then the destructive one alone with its ' +
          'consequence stated beside it.\n\n' +
          'Offers only the actions valid for the current status: Reset password + Suspend for ' +
          'ACTIVE, Unsuspend for SUSPENDED, Reset password alone for RECOVERY / LOCKED_OUT / ' +
          'PASSWORD_EXPIRED, and a notice for DEPROVISIONED. Presentational: the parent owns ' +
          'the pending-action state and the API call.\n\n' +
          '**Reset password is one verb with four modes.** The strip shows one button because ' +
          'the admin has one question; the confirm is where it forks into a reset email, a ' +
          'direct set, a one-time set, and a generated temporary value — each with its ' +
          'consequence beside it. A generated value is shown once, in its own dialog, because ' +
          'Okta will not return it again.',
      },
    },
  },
  decorators: [
    (Story) => (
      // The band the tier-2 body renders into, so the story shows what ships.
      <div className="rounded-b-md border border-neutral-200 bg-white px-4 py-3">
        <Story />
      </div>
    ),
  ],
  args: {
    user: user(),
    isLifecycleLoading: false,
    pendingLifecycleAction: null,
    onRequestAction: fn(),
    onCancel: fn(),
    onConfirm: fn(),
    tempPassword: null,
    onDismissTempPassword: fn(),
  },
  argTypes: {
    user: { description: 'The selected user the actions apply to.' },
    isLifecycleLoading: {
      description: 'True while a confirmed action is in flight (disables the trigger buttons).',
    },
    pendingLifecycleAction: {
      description: 'The action awaiting confirmation, or null. Drives the confirm modal.',
    },
    onRequestAction: { description: 'Arm the confirm modal for an action.' },
    onCancel: { description: 'Dismiss the confirm modal without running the action.' },
    onConfirm: { description: 'Run the armed action (the confirm button).' },
    tempPassword: {
      description: 'The one-time password Okta generated, or null when there is none to read out.',
    },
    onDismissTempPassword: { description: 'Drop the one-time password when its dialog closes.' },
  },
} satisfies Meta<typeof UserLifecycleActions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ACTIVE user: Reset password above the rule, Suspend user below it. */
export const Active: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    // The destructive verb arms a confirmation; it never writes on the first press.
    await userEvent.click(canvas.getByRole('button', { name: 'Suspend user' }));
    await expect(args.onRequestAction).toHaveBeenCalledWith('suspend');
    await expect(args.onConfirm).not.toHaveBeenCalled();
  },
};

/** SUSPENDED user: the destructive row becomes the restorative one. */
export const Suspended: Story = {
  args: { user: user({ status: 'SUSPENDED' }) },
};

/** LOCKED_OUT user: Reset password only — there is no destructive row to rule off. */
export const LockedOut: Story = {
  args: { user: user({ status: 'LOCKED_OUT' }) },
};

/** DEPROVISIONED user: no actions available, just the notice. */
export const Deprovisioned: Story = {
  args: { user: user({ status: 'DEPROVISIONED' }) },
};

/** An action is in flight — the trigger buttons are disabled. */
export const Loading: Story = {
  args: { isLifecycleLoading: true },
};

/** The suspend action is armed — the confirmation modal is open. */
export const ConfirmingSuspend: Story = {
  args: { pendingLifecycleAction: 'suspend' },
  play: async ({ args }) => {
    const dialog = within(await within(document.body).findByRole('dialog'));

    await userEvent.click(dialog.getByRole('button', { name: 'Suspend' }));
    await expect(args.onConfirm).toHaveBeenCalledTimes(1);
  },
};

/**
 * The reset-password action is armed. It opens on the reset email — the mode
 * that costs nobody a password — and asks for no value until one is chosen.
 */
export const ConfirmingResetPassword: Story = {
  args: { pendingLifecycleAction: 'resetPassword' },
  play: async () => {
    const dialog = within(await within(document.body).findByRole('dialog'));

    await expect(dialog.getByRole('button', { name: 'Send Reset Email' })).toBeEnabled();
    await expect(dialog.queryByLabelText('New password')).not.toBeInTheDocument();
  },
};

/**
 * Choosing to set a password directly. The confirm is refused until a value is
 * present — the one place in the app where a write cannot be undone, so it is
 * also the one that must not fire on an empty field.
 */
export const SettingAPassword: Story = {
  args: { pendingLifecycleAction: 'resetPassword' },
  play: async ({ args }) => {
    const dialog = within(await within(document.body).findByRole('dialog'));

    await userEvent.selectOptions(
      dialog.getByRole('combobox', { name: 'What should happen' }),
      'set',
    );

    const confirm = dialog.getByRole('button', { name: 'Set Password' });
    await expect(confirm).toBeDisabled();

    await userEvent.type(dialog.getByLabelText('New password'), 'FAKE-value-1');
    await expect(confirm).toBeEnabled();

    await userEvent.click(confirm);
    await expect(args.onConfirm).toHaveBeenCalledWith({
      mode: 'set',
      password: 'FAKE-value-1',
    });
  },
};

/**
 * The value is masked until revealed, and generating one reveals it — an admin
 * who cannot read what they are about to hand over has no use for it.
 */
export const RevealingAGeneratedPassword: Story = {
  args: { pendingLifecycleAction: 'resetPassword' },
  play: async () => {
    const dialog = within(await within(document.body).findByRole('dialog'));

    await userEvent.selectOptions(
      dialog.getByRole('combobox', { name: 'What should happen' }),
      'set',
    );
    await expect(dialog.getByLabelText('New password')).toHaveAttribute('type', 'password');

    await userEvent.click(dialog.getByRole('button', { name: 'Generate' }));

    const field = dialog.getByLabelText('New password') as HTMLInputElement;
    await expect(field).toHaveAttribute('type', 'text');
    await expect(field.value.length).toBeGreaterThan(11);
  },
};

/**
 * Okta returns a temporary password once and never again, so it gets its own
 * dialog rather than a banner someone can scroll past — and, until it has been
 * copied, Done asks before it lets the only copy go. (Retargeted: Done used to
 * dismiss at once; it now routes through the dialog's guarded close.)
 */
export const ShowingATemporaryPassword: Story = {
  args: { tempPassword: 'TempFAKE123' },
  play: async ({ args }) => {
    const dialog = within(await within(document.body).findByRole('dialog'));

    await expect(dialog.getByText('TempFAKE123')).toBeInTheDocument();

    await userEvent.click(dialog.getByRole('button', { name: 'Done' }));
    await expect(args.onDismissTempPassword).not.toHaveBeenCalled();
    // Two alerts now stand in the dialog: the standing one-time warning and the
    // guard's question. The question is the one that must be announced.
    const question = dialog
      .getAllByRole('alert')
      .filter((alert) => /Not copied yet/.test(alert.textContent ?? ''));
    await expect(question).toHaveLength(1);

    await userEvent.click(dialog.getByRole('button', { name: 'Close without copying' }));
    await expect(args.onDismissTempPassword).toHaveBeenCalled();
  },
};

/** Escape on an uncopied password asks first; the question offers the way back. */
export const GuardedClose: Story = {
  args: { tempPassword: 'TempFAKE123' },
  play: async ({ args }) => {
    const dialog = within(await within(document.body).findByRole('dialog'));
    await userEvent.keyboard('{Escape}');
    await expect(dialog.getByRole('button', { name: 'Back to password' })).toHaveFocus();
    await expect(args.onDismissTempPassword).not.toHaveBeenCalled();
  },
};

/** The 360px floor: the consequence text and its button must wrap, not squeeze. */
export const Narrow: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
