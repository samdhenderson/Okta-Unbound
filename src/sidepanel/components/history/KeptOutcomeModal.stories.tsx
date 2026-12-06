import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import KeptOutcomeModal from './KeptOutcomeModal';
import type { UndoAction } from '../../../shared/undoTypes';

/** A two-group removal run whose newest entry kept the run's outcome. */
const run: UndoAction[] = [
  {
    id: 'action_1',
    type: 'BULK_REMOVE_USERS_FROM_GROUP',
    timestamp: Date.now() - 5 * 60 * 1000,
    description: 'Removed 3 selected users from AWS Prod - Admin',
    status: 'completed',
    runId: 'run_FAKE_kept',
    metadata: {
      type: 'BULK_REMOVE_USERS_FROM_GROUP',
      users: [{ userId: '00uFAKE0004', userEmail: 'user@example.com', userName: 'Kai Tanaka' }],
      groupId: '00gFAKE0101',
      groupName: 'AWS Prod - Admin',
      operationType: 'selection',
    },
    outcome: {
      status: 'partly-done',
      total: 8,
      done: 5,
      misses: [
        { subject: '00uFAKE0001', target: '00gFAKE0101', reason: 'forbidden' },
        { subject: '00uFAKE0002', target: '00gFAKE0102', reason: 'signed-out' },
        { subject: '00uFAKE0003', target: '00gFAKE0102', reason: 'signed-out' },
      ],
      notKept: 0,
    },
  },
  {
    id: 'action_2',
    type: 'BULK_REMOVE_USERS_FROM_GROUP',
    timestamp: Date.now() - 5 * 60 * 1000,
    description: 'Removed 2 selected users from Contractors - All',
    status: 'completed',
    runId: 'run_FAKE_kept',
    metadata: {
      type: 'BULK_REMOVE_USERS_FROM_GROUP',
      users: [{ userId: '00uFAKE0005', userEmail: 'user@example.com', userName: 'Lena Fischer' }],
      groupId: '00gFAKE0102',
      groupName: 'Contractors - All',
      operationType: 'selection',
    },
  },
];

const meta = {
  title: 'Components/App screens/History/Audit Log/KeptOutcomeModal',
  component: KeptOutcomeModal,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A finished run reopened from History. History keeps ids and reason codes only; ' +
          'names come from what the run’s own entries hold, and an id with no name shows as ' +
          'the id in mono. No retry: the record is not where a write is re-run.',
      },
    },
  },
  args: { actions: run, onClose: fn() },
} satisfies Meta<typeof KeptOutcomeModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Group names from the entries; the refused person, held in no entry, by id. */
export const Reopened: Story = {
  play: async () => {
    const dialog = within(within(document.body).getByRole('dialog', { name: 'What the run did' }));
    await expect(dialog.getByText(/5 of 8 done/)).toBeInTheDocument();
    await expect(dialog.getByText('00uFAKE0001')).toBeInTheDocument();
    await expect(dialog.getAllByText('AWS Prod - Admin')[0]).toBeInTheDocument();
  },
};
