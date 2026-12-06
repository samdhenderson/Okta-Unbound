import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import StopRunModal from './StopRunModal';

const meta = {
  title: 'Components/App screens/Sidepanel/Operations/StopRunModal',
  component: StopRunModal,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The panel’s one stop question, in a shared `Modal`: **Keep running** and **Stop run**, ' +
          'never OK/Cancel on a question about cancelling. It says what stays written before the ' +
          'reader decides, and only `Stop run` is red.',
      },
    },
  },
  args: {
    isOpen: true,
    many: false,
    answered: 12,
    total: 40,
    queued: 3,
    onKeep: fn(),
    onStop: fn(),
  },
} satisfies Meta<typeof StopRunModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One run, part-answered, with other requests queued behind it. */
export const OneRun: Story = {
  play: async ({ canvasElement, args }) => {
    const dialog = within(within(canvasElement).getByRole('dialog', { name: 'Stop this run?' }));
    await expect(dialog.getByText(/12 of 40/)).toBeInTheDocument();
    await expect(dialog.getByText('This also clears 3 queued requests.')).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Keep running' }));
    await expect(args.onKeep).toHaveBeenCalled();
    await expect(args.onStop).not.toHaveBeenCalled();
  },
};

/** Several operations: the stop takes them all, and says so. */
export const EveryRun: Story = {
  args: { many: true, answered: undefined, total: undefined, queued: 0 },
  play: async ({ canvasElement }) => {
    const dialog = within(within(canvasElement).getByRole('dialog', { name: 'Stop every run?' }));
    await expect(dialog.getByRole('button', { name: 'Stop all' })).toBeInTheDocument();
  },
};
