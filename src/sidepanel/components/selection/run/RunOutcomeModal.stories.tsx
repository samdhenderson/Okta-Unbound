import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import RunOutcomeModal from './RunOutcomeModal';

const meta = {
  title: 'Components/App screens/Selection/Run/RunOutcomeModal',
  component: RunOutcomeModal,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A settled run’s outcome, opened from the activity bar after the dialog that started ' +
          'it moved on. The same body and CSV as the run’s own dialog; follow-ups and the retry ' +
          'are withheld, because the surface they would run in is gone.',
      },
    },
  },
  args: {
    run: {
      id: 'run-1',
      label: 'Remove from groups',
      state: 'settled',
      progress: '',
      outcome: {
        status: 'partly-done',
        summary: 'Removed 3 of 4 memberships.',
        misses: [
          {
            subject: { id: '00uFAKE0001', label: 'Amara Okonkwo' },
            target: { id: '00gFAKE0101', label: 'AWS Prod - Admin' },
            reason: 'forbidden',
          },
        ],
        detail: {
          filenameStem: 'memberships-removed',
          headers: ['Group', 'User', 'Outcome'],
          rows: [
            ['AWS Prod - Admin', 'Amara Okonkwo', 'refused (403)'],
            ['Engineering', 'Lena Fischer', 'removed'],
            ['Engineering', 'Diego Ramos', 'removed'],
            ['Engineering', 'Sam Wu', 'removed'],
          ],
        },
      },
      threw: false,
      visible: false,
    },
    onClose: fn(),
  },
} satisfies Meta<typeof RunOutcomeModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A partial outcome, read from the bar. */
export const FromTheBar: Story = {
  play: async ({ canvasElement }) => {
    const dialog = within(
      within(canvasElement).getByRole('dialog', { name: 'Remove from groups: what happened' }),
    );
    await expect(dialog.getByText('Removed 3 of 4 memberships.')).toBeInTheDocument();
    await expect(dialog.getByRole('button', { name: 'Download CSV' })).toBeInTheDocument();
    await expect(dialog.queryByRole('button', { name: /^Retry/ })).not.toBeInTheDocument();
  },
};
