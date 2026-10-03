import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import HeldValuePicker from './HeldValuePicker';

const USER = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };

const meta = {
  title: 'Home/Ask/HeldValuePicker',
  component: HeldValuePicker,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The predicate picker a concierge card narrows to one user: each searchable attribute ' +
          'they hold a value for, with that value read from their profile. The reader picks the ' +
          'attribute; the value is theirs, never typed.',
      },
    },
  },
  args: {
    id: 'picker',
    user: USER,
    values: {
      status: 'ready',
      items: [
        { key: 'costCenter', label: 'Cost center', value: 'CC-104' },
        { key: 'department', label: 'Department', value: 'Engineering' },
      ],
    },
    onPick: fn(),
    onRetry: fn(),
    onUnscope: fn(),
  },
} satisfies Meta<typeof HeldValuePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A tap fills the predicate with the user's own value. */
export const Values: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Department/ }));
    await expect(args.onPick).toHaveBeenCalledWith({
      attr: 'department',
      op: 'eq',
      value: 'Engineering',
    });
  },
};

/** The profile is being read. */
export const Reading: Story = {
  args: { values: { status: 'loading' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(
      'Reading Joe Park’s profile…',
    );
  },
};

/** The profile could not be read. */
export const Unread: Story = {
  args: { values: { status: 'failed' } },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Try again' }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};

/** The user holds no value the org can search on. */
export const NothingHeld: Story = {
  args: { values: { status: 'ready', items: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(/holds no value/);
  },
};
