import React, { useState } from 'react';
import { NOT_UNDOABLE_STATUS, NOT_UNDOABLE_TYPE } from '../../shared/reversibility';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import AuditLogRow from './AuditLogRow';
import type { CapturedAttribute, UndoAction, UndoActionMetadata } from '../../shared/undoTypes';
import type { UseUndoActionReturn } from '../hooks/useUndoAction';

/** Five minutes ago, so every row's relative time reads the same on every run. */
const recently = Date.now() - 5 * 60 * 1000;

const entry = (
  id: string,
  description: string,
  metadata: UndoActionMetadata,
  status: UndoAction['status'] = 'completed',
): UndoAction => ({
  id,
  type: metadata.type,
  timestamp: recently,
  description,
  status,
  metadata,
});

const captured = (name: string, before: string, after: string): CapturedAttribute => ({
  name,
  label: name,
  beforeDisplay: before,
  beforeRaw: before,
  afterDisplay: after,
  restorable: true,
});

/**
 * An attribute whose prior value the capture policy dropped rather than
 * truncated — `beforeDisplay` is **absent**, not empty.
 */
const omitted = (
  name: string,
  after: string,
  reason: CapturedAttribute['omitted'],
): CapturedAttribute => ({
  name,
  label: name,
  afterDisplay: after,
  restorable: false,
  omitted: reason,
});

/** A profile write with two fully captured attributes: the undoable case. */
const profileUpdate = entry('action_profile', 'Updated department, title on Ada Lovelace', {
  type: 'UPDATE_USER_PROFILE',
  userId: '00uFAKE0000000000001',
  userLogin: 'user@example.com',
  userName: 'Ada Lovelace',
  changes: [
    captured('department', 'Platform', 'Engineering'),
    captured('title', 'Intern', 'Engineer'),
  ],
});

/** Five attributes, two of which have no prior value to put back. */
const profileUpdateMixed = entry('action_mixed', 'Updated department and 4 more on Ada Lovelace', {
  type: 'UPDATE_USER_PROFILE',
  userId: '00uFAKE0000000000001',
  userLogin: 'user@example.com',
  userName: 'Ada Lovelace',
  changes: [
    captured('department', 'Platform', 'Engineering'),
    omitted('bio', 'A long biography that exceeded the capture cap', 'too-large'),
    captured('title', 'Intern', 'Engineer'),
    omitted('notes', 'Another long note', 'too-many'),
    captured('city', '', 'Berlin'),
  ],
});

/** A group removal: recorded in full, but with no undo path in this build. */
const groupRemoval = entry('action_removal', 'Removed Ada Lovelace from Engineering', {
  type: 'REMOVE_USER_FROM_GROUP',
  userId: '00uFAKE0000000000001',
  userEmail: 'user@example.com',
  userName: 'Ada Lovelace',
  groupId: '00gFAKE0000000000001',
  groupName: 'Engineering',
});

/** A consolidation — the type the old viewer's `switch` had no branch for at all. */
const consolidation = entry('action_consolidation', 'Consolidated 2 rules into Engineering — all', {
  type: 'CONSOLIDATE_RULE',
  createdRuleId: '0prFAKE0000000000009',
  createdRuleName: 'Engineering — all',
  createdGroupIds: ['00gFAKE0000000000001', '00gFAKE0000000000002'],
  retiredRules: [
    {
      id: '0prFAKE0000000000001',
      name: 'Engineers by department',
      expression: 'user.department=="Engineering"',
      groupIds: ['00gFAKE0000000000001'],
    },
    {
      id: '0prFAKE0000000000002',
      name: 'Engineers by title',
      expression: 'user.title=="Engineer"',
      groupIds: ['00gFAKE0000000000002'],
    },
  ],
});

/**
 * An in-place merge: the kept rule took the set's groups and a new name, one
 * rule was retired, and one rule's retirement Okta did not confirm.
 */
const ruleMerge = entry(
  'action_rule_merge',
  'Merged 2 rules into Engineering - all; 1 not retired',
  {
    type: 'CONSOLIDATE_RULE',
    keptRuleId: '0prFAKE0000000000001',
    before: { groupIds: ['00gFAKE0000000000001'], name: 'Engineering - US' },
    after: {
      groupIds: ['00gFAKE0000000000001', '00gFAKE0000000000002'],
      name: 'Engineering - all',
    },
    retiredRules: [
      {
        id: '0prFAKE0000000000002',
        name: 'Engineering - EU',
        expression: 'user.department=="Engineering"',
        groupIds: ['00gFAKE0000000000002'],
      },
    ],
    unretiredRules: [{ id: '0prFAKE0000000000003', name: 'Engineering - APAC' }],
  },
  'partial',
);

/** An in-place edit of a rule's target groups that also renamed the rule. */
const ruleTargetsEdit = entry(
  'action_rule_targets',
  'Renamed rule Engineers by department to Engineering — all and edited its target groups',
  {
    type: 'UPDATE_RULE_TARGETS',
    ruleId: '0prFAKE0000000000001',
    before: { groupIds: ['00gFAKE0000000000001'], name: 'Engineers by department' },
    after: {
      groupIds: ['00gFAKE0000000000001', '00gFAKE0000000000002'],
      name: 'Engineering — all',
    },
  },
);

/** A condition edit that also renamed the rule and dropped one target group. */
const ruleConditionEdit = entry(
  'action_rule_condition',
  'Edited the condition of rule Engineers by department',
  {
    type: 'UPDATE_RULE_CONDITION',
    ruleId: '0prFAKE0000000000001',
    ruleName: 'Engineering — all',
    before: {
      name: 'Engineers by department',
      groupIds: ['00gFAKE0000000000001', '00gFAKE0000000000002'],
      expression: 'user.department=="Engineering"',
    },
    after: {
      name: 'Engineering — all',
      groupIds: ['00gFAKE0000000000001'],
      expression: 'user.department=="Engineering" OR user.title=="Engineer"',
    },
  },
);

/** Already undone: the entry carries the mark and offers no second Undo. */
const undone: UndoAction = {
  ...profileUpdate,
  id: 'action_undone',
  status: 'undone',
  undoneByActionId: 'action_undo',
};

/** The write whose outcome nobody could confirm. Never offered for undo. */
const partial: UndoAction = { ...profileUpdate, id: 'action_partial', status: 'partial' };

/**
 * The real eligibility rules, transcribed from `useUndoAction` so the stories
 * exercise the same branches the hook does without rendering the hook itself.
 */
const undoability: UseUndoActionReturn['undoability'] = (action) => {
  if (action.status !== 'completed')
    return { undoable: false, code: NOT_UNDOABLE_STATUS[action.status] };
  if (action.metadata.type === 'UPDATE_RULE_TARGETS')
    return { undoable: true, restorable: 1, total: 1 };
  if (action.metadata.type === 'UPDATE_RULE_CONDITION')
    return action.metadata.before.expression.trim() === ''
      ? { undoable: false, code: 'no-previous-condition' }
      : { undoable: true, restorable: 1, total: 1 };
  if (action.metadata.type === 'BULK_UPDATE_USER_PROFILE')
    return { undoable: false, code: 'nothing-captured-bulk' };
  if (action.metadata.type !== 'UPDATE_USER_PROFILE')
    return { undoable: false, code: NOT_UNDOABLE_TYPE[action.metadata.type] };
  const total = action.metadata.changes.length;
  const restorable = action.metadata.changes.filter((change) => change.restorable).length;
  if (restorable === 0) return { undoable: false, code: 'nothing-captured' };
  return { undoable: true, restorable, total };
};

/** One entry in the action history, with its disclosure and its way back. */
const meta = {
  title: 'Components/App screens/History/Audit Log/AuditLogRow',
  component: AuditLogRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'One recorded action: what happened, its type, when — and, for a profile write whose prior values were captured, an **Undo** button.\n\n' +
          'Undo is offered or absent, never disabled; the reason an entry cannot be undone is a line inside the expanded body. An entry already undone wears `Undone`, and one whose outcome was never confirmed wears `Outcome unknown` and is never offered a restore.',
      },
    },
  },
  decorators: [
    (Story: () => React.ReactElement) => (
      <div className="bg-canvas p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    action: profileUpdate,
    isExpanded: false,
    onToggle: fn(),
    onUndo: fn(),
    undoability,
  },
  argTypes: {
    action: { description: 'The history entry this row is about.' },
    isExpanded: {
      description:
        'Whether the disclosure is open. Owned by the list, so a refresh cannot close a row.',
    },
    onToggle: { description: "Toggles this row's disclosure, by action id." },
    onUndo: {
      description: 'Opens the undo confirmation. Omitted, no Undo button is rendered at all.',
    },
    undoability: {
      description:
        'The pure eligibility test from `useUndoAction` — the row asks rather than deciding.',
    },
  },
} satisfies Meta<typeof AuditLogRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A profile write, collapsed: description, type mark, relative time, and Undo. */
export const Default: Story = {};

/** Closed, which is how every row starts — a history of thirty open bodies is unscannable. */
export const Collapsed: Story = {
  args: { isExpanded: false },
};

/** Open: who was edited, and every attribute this write changed, `before → after`. */
export const Expanded: Story = {
  args: { isExpanded: true },
};

/** The undoable case. Every attribute here has a captured prior value. */
export const Undoable: Story = {
  args: { isExpanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Undo' })).toBeVisible();
  },
};

/** A group removal: no Undo button at all, with the reason stated in the body. */
export const NotUndoable: Story = {
  args: { action: groupRemoval, isExpanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Undo' })).toBeNull();
    await expect(canvas.getByText(/Group removals cannot be undone here/)).toBeVisible();
  },
};

/** Already undone: marked, and never offered a second restore. */
export const Undone: Story = {
  args: { action: undone, isExpanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Undone')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Undo' })).toBeNull();
  },
};

/** The write's transport threw, so undo is withheld — we cannot say what it set. */
export const OutcomeUnknown: Story = {
  args: { action: partial, isExpanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Outcome unknown')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Undo' })).toBeNull();
  },
};

/** A bulk run in which nothing landed: one failed row, no Undo, its outcome one press away. */
export const FailedRunKeepsOutcome: Story = {
  args: {
    action: {
      ...entry(
        'action_failed_run',
        'No users were removed from Contractors - All',
        {
          type: 'BULK_REMOVE_USERS_FROM_GROUP',
          users: [],
          groupId: '00gFAKEfailed0001',
          groupName: 'Contractors - All',
          operationType: 'selection',
        },
        'failed',
      ),
      runId: 'run_FAKE_failed',
      outcome: {
        status: 'failed',
        total: 2,
        done: 0,
        misses: [
          { subject: '00uFAKE0001', target: '00gFAKEfailed0001', reason: 'forbidden' },
          { subject: '00uFAKE0002', target: '00gFAKEfailed0001', reason: 'halted' },
        ],
        notKept: 0,
      },
    },
    onOpenOutcome: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Failed')).toBeVisible();
    await expect(canvas.getByText('Not undoable · the write failed')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Undo' })).toBeNull();
    await userEvent.click(
      canvas.getByRole('button', {
        name: 'Open the outcome of No users were removed from Contractors - All',
      }),
    );
    await expect(args.onOpenOutcome).toHaveBeenCalled();
  },
};

/** Two prior values were never captured: they are annotated in place, and the other three still restore. */
export const MixedRestorability: Story = {
  args: { action: profileUpdateMixed, isExpanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText('(previous value not captured)')).toHaveLength(2);
    await expect(canvas.getByRole('button', { name: 'Undo' })).toBeVisible();
  },
};

/** A consolidation left by the retired create-and-retire flow, still readable. */
export const Consolidation: Story = {
  args: { action: consolidation, isExpanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('New rule:')).toBeVisible();
  },
};

/**
 * An in-place merge: the kept rule, its rename, the group counts, what was
 * retired and what was not. Never offered for undo.
 */
export const RulesMerged: Story = {
  args: { action: ruleMerge, isExpanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Rules Merged')).toBeVisible();
    await expect(canvas.getByText('Engineering - US → Engineering - all')).toBeVisible();
    await expect(canvas.getByText('Engineering - APAC')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  },
};

/** A rule target-group edit: the rename and the group counts, with Undo offered. */
export const RuleTargetsEdited: Story = {
  args: { action: ruleTargetsEdit, isExpanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Rule Groups Edited')).toBeVisible();
    await expect(canvas.getByText('1 → 2')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Undo' })).toBeVisible();
  },
};

/**
 * A rule condition edit: the rename, the group change, and the condition before
 * and after, with Undo offered — the restore writes the whole previous
 * definition back.
 */
export const RuleConditionEdited: Story = {
  args: { action: ruleConditionEdit, isExpanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Rule Condition Edited')).toBeVisible();
    await expect(canvas.getByText('Condition — Before')).toBeVisible();
    await expect(
      canvas.getByText('user.department=="Engineering" OR user.title=="Engineer"'),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Undo' })).toBeVisible();
  },
};

/** The row on a surface that cannot undo anything: the button is absent, not disabled. */
export const WithoutUndoHandler: Story = {
  args: { onUndo: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Undo' })).toBeNull();
  },
};

/**
 * The disclosure wired to real state, so the chevron actually opens the body the
 * way a reader does.
 */
export const OpeningTheDisclosure: Story = {
  args: { isExpanded: false },
  render: (args) => {
    const Harness = () => {
      const [expanded, setExpanded] = useState(false);
      return (
        <AuditLogRow
          {...args}
          isExpanded={expanded}
          onToggle={() => setExpanded((prev) => !prev)}
        />
      );
    };
    return <Harness />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', {
      name: 'Show details for Updated department, title on Ada Lovelace',
    });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    await expect(
      canvas.getByRole('button', {
        name: 'Hide details for Updated department, title on Ada Lovelace',
      }),
    ).toHaveAttribute('aria-expanded', 'true');
  },
};

/** The 360px floor: the badge cluster wraps and the description truncates rather than pushing the controls off. */
export const Compact: Story = {
  args: { action: profileUpdateMixed },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
