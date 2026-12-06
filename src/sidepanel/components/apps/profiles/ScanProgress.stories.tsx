import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import ScanProgress from './ScanProgress';

/** A running scan: four steps, the bar, and the measured elapsed time. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/ScanProgress',
  component: ScanProgress,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    progress: { step: 'user-assignments', done: 48, total: 126 },
    startedAt: Date.now() - 83_000,
  },
} satisfies Meta<typeof ScanProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Walking the user assignments, paced. */
export const UserAssignments: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('User assignments — 48 of 126 pages')).toBeVisible();
    await expect(canvas.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '38');
    await expect(canvas.getByText(/Stop it from the activity bar below\./)).toBeVisible();
  },
};

/** Before the first page lands, no bar: there is no fraction to state. */
export const Starting: Story = {
  args: { progress: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('progressbar')).toBeNull();
  },
};
