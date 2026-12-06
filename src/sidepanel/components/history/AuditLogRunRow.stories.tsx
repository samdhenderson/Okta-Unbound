import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import AuditLogRunRow from './AuditLogRunRow';
import type { UndoAction } from '../../../shared/undoTypes';
import type { UseUndoActionReturn } from '../../hooks/useUndoAction';
import { NOT_UNDOABLE_STATUS, NOT_UNDOABLE_TYPE } from '../../../shared/reversibility';

const recently = Date.now() - 9 * 60 * 1000;

/** One verb pressed once, adding four users to each of three groups. */
const runActions: UndoAction[] = ['Berlin Office', 'Austin Office', 'Contractors - All'].map(
  (groupName, index) => ({
    id: `action_run_${index}`,
    type: 'BULK_ADD_USERS_TO_GROUP',
    timestamp: recently,
    description: `Added 4 users to ${groupName}`,
    status: index === 2 ? 'failed' : 'completed',
    runId: 'run_FAKE_1',
    metadata: {
      type: 'BULK_ADD_USERS_TO_GROUP',
      users: [],
      groupId: `00gFAKErun000000000${index}`,
      groupName,
    },
  }),
);

/** The real rules for these two shapes: a membership entry has no undo. */
const undoability: UseUndoActionReturn['undoability'] = (action) =>
  action.status !== 'completed'
    ? { undoable: false, code: NOT_UNDOABLE_STATUS[action.status] }
    : { undoable: false, code: NOT_UNDOABLE_TYPE.BULK_ADD_USERS_TO_GROUP };

/** A run of several History entries as one row with its entries inside. */
const meta = {
  title: 'Components/App screens/History/Audit Log/AuditLogRunRow',
  component: AuditLogRunRow,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A verb pressed once that wrote several entries, as one row: named by its newest entry and how many more, with its entries inside as `AuditLogRow`s. The row states one "Not undoable" reason only when every entry shares it; otherwise each entry states its own.',
      },
    },
  },
  args: {
    run: { key: 'run_FAKE_1', actions: runActions.slice(0, 2) },
    isExpanded: false,
    onToggle: fn(),
    expandedEntryId: null,
    onToggleEntry: fn(),
    onUndo: fn(),
    undoability,
  },
} satisfies Meta<typeof AuditLogRunRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every entry shares one reason, so the run row states it. */
export const SharedReason: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Added 4 users to Berlin Office, and 1 more')).toBeVisible();
    await expect(canvas.getAllByText('Not undoable · removing is a new bulk run')[0]).toBeVisible();
  },
};

/** One entry failed: the run says how many, and each entry inside states its own reason. */
export const OneFailedInside: Story = {
  args: { run: { key: 'run_FAKE_1', actions: runActions }, isExpanded: true },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('1 failed')).toBeVisible();
    await expect(canvas.getByText('Not undoable · the write failed')).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Hide the 3 entries in Added 4 users to Berlin Office' }),
    );
    await expect(args.onToggle).toHaveBeenCalledWith('run_FAKE_1');
  },
};
