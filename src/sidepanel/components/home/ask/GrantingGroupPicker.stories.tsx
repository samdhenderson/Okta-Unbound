import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GrantingGroupPicker from './GrantingGroupPicker';

const APP = { kind: 'app' as const, id: '0oaFAKE0000000000001', name: 'Salesforce' };
const group = (n: number, name: string) => ({
  kind: 'group' as const,
  id: `00gFAKE00000000000${String(n).padStart(2, '0')}`,
  name,
});
const FEW = [group(1, 'Engineering'), group(2, 'Sales NA')];
const MANY = [
  'Accounts',
  'Engineering',
  'Finance',
  'Legal',
  'Marketing',
  'Ops',
  'Sales EMEA',
  'Sales NA',
  'Support',
].map((name, i) => group(i + 1, name));

const meta = {
  title: 'Home/Ask/GrantingGroupPicker',
  component: GrantingGroupPicker,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The group picker a concierge card narrows to one app’s assigned groups: every one by ' +
          'name, nothing ranked or picked for the reader, and a way back to every group.',
      },
    },
  },
  args: {
    id: 'picker',
    app: APP,
    groups: { status: 'ready', items: FEW },
    onPick: fn(),
    onRetry: fn(),
    onUnscope: fn(),
  },
} satisfies Meta<typeof GrantingGroupPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The app's groups; a tap fills the slot, and the reader can widen the picker. */
export const Groups: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Sales NA' }));
    await expect(args.onPick).toHaveBeenCalledWith(FEW[1]);
    await userEvent.click(canvas.getByRole('button', { name: 'Choose any group' }));
    await expect(args.onUnscope).toHaveBeenCalled();
  },
};

/** Enough groups to scan: a filter narrows them. */
export const Filtered: Story = {
  args: { groups: { status: 'ready', items: MANY } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox', { name: /Filter/ }), 'sales');
    await expect(
      within(canvas.getByRole('list'))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Sales EMEA', 'Sales NA']);
  },
};

/** The walk failed: said, with a way to try again. */
export const Unread: Story = {
  args: { groups: { status: 'failed' } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(/couldn’t be read/);
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};

/** The app is assigned to no group. */
export const NoGroups: Story = {
  args: { groups: { status: 'ready', items: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(
      'Salesforce is assigned to no group.',
    );
  },
};
