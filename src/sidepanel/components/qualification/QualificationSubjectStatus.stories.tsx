import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import QualificationSubjectStatus from './QualificationSubjectStatus';

const meta = {
  title: 'Components/App screens/Qualification/QualificationSubjectStatus',
  component: QualificationSubjectStatus,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The non-verdict states of a subject load: a spinner while the two requests run, a danger alert naming the leg that failed. Never a verdict — absent is not zero.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="max-w-md p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof QualificationSubjectStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {
  args: { state: { status: 'loading', userId: '00uFAKEQUAL001' } },
};

export const UserNotFound: Story = {
  args: {
    state: {
      status: 'failed',
      userId: '00uFAKEQUAL001',
      reason: 'user-not-found',
      failure: { code: 'not-found' },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('The user did not load.')).toBeInTheDocument();
    await expect(canvas.getByText('Okta has no record with this id.')).toBeInTheDocument();
    // A 404 is the same answer twice: no Retry.
    await expect(canvas.queryByRole('button', { name: 'Retry' })).toBeNull();
  },
};

export const GroupsFailed: Story = {
  args: {
    state: {
      status: 'failed',
      userId: '00uFAKEQUAL001',
      reason: 'groups-failed',
      failure: { code: 'rate-limited' },
    },
    onRetry: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

export const NoTab: Story = {
  args: {
    state: {
      status: 'failed',
      userId: '00uFAKEQUAL001',
      reason: 'no-tab',
      failure: { code: 'no-tab' },
    },
  },
  play: async ({ canvasElement }) => {
    // The shell states a missing tab once; the section adds nothing.
    await expect(within(canvasElement).queryByRole('alert')).toBeNull();
  },
};

/** Idle and loaded render nothing here — the report owns the loaded state. */
export const Idle: Story = {
  args: { state: { status: 'idle' } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[role="alert"]')).toBeNull();
  },
};
