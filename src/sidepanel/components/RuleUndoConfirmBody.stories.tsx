import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { RuleConditionConfirmBody, RuleTargetsConfirmBody } from './RuleUndoConfirmBody';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
} from '../../shared/rules/ruleConditionFacts';
import type {
  UpdateRuleConditionMetadata,
  UpdateRuleTargetsMetadata,
} from '../../shared/undoTypes';

/** A condition edit whose expression and name both changed. */
const conditionEdit: UpdateRuleConditionMetadata = {
  type: 'UPDATE_RULE_CONDITION',
  ruleId: '0prFAKE0000000000001',
  ruleName: 'Engineering — all',
  before: {
    name: 'Engineers',
    groupIds: ['00gFAKE0000000000001'],
    expression: 'user.department=="Engineering"',
  },
  after: {
    name: 'Engineering — all',
    groupIds: ['00gFAKE0000000000001'],
    expression: 'user.department=="Engineering" OR user.title=="Engineer"',
  },
};

/** A target-group edit that added one group and renamed the rule. */
const targetsEdit: UpdateRuleTargetsMetadata = {
  type: 'UPDATE_RULE_TARGETS',
  ruleId: '0prFAKE0000000000001',
  before: { groupIds: ['00gFAKE0000000000001'], name: 'Engineers' },
  after: {
    groupIds: ['00gFAKE0000000000001', '00gFAKE0000000000002'],
    name: 'Engineering — all',
  },
};

/** The facts with the membership behaviour recorded as verified `kept`. */
const keptFacts: RuleConditionFacts = {
  ...RULE_CONDITION_FACTS,
  conditionEditRemovesNonMatching: {
    ...RULE_CONDITION_FACTS.conditionEditRemovesNonMatching,
    state: { status: 'verified', value: 'kept', verifiedOn: '2026-10-04' },
  },
};

/** What a rule condition undo will write back, and what it means for memberships. */
const meta = {
  title: 'Components/App screens/History/Undo/RuleUndoConfirmBody',
  component: RuleConditionConfirmBody,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The rule confirm bodies of the undo dialog. A condition edit shows the definition going back and a membership sentence driven by the `conditionEditRemovesNonMatching` fact: asserted once verified, named as absent while pending.\n\n' +
          'A target-group edit states counts and the previous name, since the history keeps group ids, not names.',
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
  args: { metadata: conditionEdit },
  argTypes: {
    metadata: { description: 'The condition edit being undone.' },
    facts: {
      description:
        'The facts the membership sentence branches on; defaults to `RULE_CONDITION_FACTS`.',
    },
  },
} satisfies Meta<typeof RuleConditionConfirmBody>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Today's build: the membership fact is pending, so the sentence names the absence. */
export const ConditionPending: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Who leaves the rule’s groups: not stated\./)).toBeVisible();
  },
};

/** Once the maintainer records the fact as `kept`, the same body asserts it. */
export const ConditionVerifiedKept: Story = {
  args: { facts: keptFacts },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(
        'People this rule already added stay in its groups. Okta does not remove them when the condition changes back.',
      ),
    ).toBeVisible();
  },
};

/** The target-group body: counts going back, and the previous name. */
export const TargetGroups: Story = {
  render: () => <RuleTargetsConfirmBody metadata={targetsEdit} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Its name will be set back to Engineers.')).toBeVisible();
  },
};
