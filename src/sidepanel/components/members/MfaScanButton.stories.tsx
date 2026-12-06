import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { MemberMfaResult } from '../../../shared/types';
import MfaScanButton from './MfaScanButton';

const mfaResults = new Map<string, MemberMfaResult>([
  ['u1', { userId: 'u1', factors: [], enrolled: true, factorCount: 2, factorLabels: [] }],
]);

/** Shared trigger button for the group MFA factor scan. */
const meta = {
  title: 'Components/App screens/Members/MfaScanButton',
  component: MfaScanButton,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Shared trigger for the group MFA factor scan: `Run MFA scan` before a scan, a ' +
          'loading `Scanning…` while one runs, `Rescan` once results exist, and disabled for ' +
          'an empty group. The large-group confirmation gate is owned by the caller via ' +
          '`onScanClick`.',
      },
    },
  },
  argTypes: {
    mfaResults: { description: 'Per-member MFA scan results, or null before a scan has run.' },
    scanStatus: { description: 'Current MFA scan lifecycle status.' },
    memberCount: { description: 'Member count; scanning is disabled for an empty group.' },
    onScanClick: { description: 'Start (or confirm) the scan.' },
    size: { description: 'Button size; defaults to `sm`.' },
  },
  args: {
    mfaResults: null,
    scanStatus: 'idle',
    memberCount: 250,
    onScanClick: fn(),
  },
} satisfies Meta<typeof MfaScanButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before any scan — primary "Run MFA scan". Pressing it asks the caller to start one. */
export const NotScanned: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /run mfa scan/i }));
    await expect(args.onScanClick).toHaveBeenCalledTimes(1);
  },
};

/** A scan in progress: the button is disabled, so a second scan cannot be queued. */
export const Scanning: Story = {
  args: { scanStatus: 'scanning' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button');
    await expect(button).toBeDisabled();
    await userEvent.click(button);
    await expect(args.onScanClick).not.toHaveBeenCalled();
  },
};

/** After a completed scan — secondary "Rescan". */
export const Scanned: Story = {
  args: { mfaResults, scanStatus: 'complete' },
};

/** Empty group — nothing to scan, so the button is disabled. */
export const Disabled: Story = {
  args: { memberCount: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button')).toBeDisabled();
  },
};
