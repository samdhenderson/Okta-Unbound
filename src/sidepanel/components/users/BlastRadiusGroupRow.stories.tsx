import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import BlastRadiusGroupRow from './BlastRadiusGroupRow';
import type { GroupEffect } from '../../../shared/membership/blastRadiusTypes';

/** Obviously fake ids — no real org data ever ships in a story. */
const RULE_ID = '0prFAKErule00001';

const effect = (
  over: Partial<GroupEffect> & Pick<GroupEffect, 'groupId' | 'groupName' | 'kind'>,
): GroupEffect => ({
  contributingRuleIds: [RULE_ID],
  currentlyHeld: false,
  ...over,
});

/** What one profile edit is predicted to do to one group's membership. */
const meta = {
  title: 'Components/App screens/Users/BlastRadiusGroupRow',
  component: BlastRadiusGroupRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'What one profile edit is predicted to do to one group’s membership. The marker is a status, not a control: its accessible name is `Added` / `Removed`, so the row asserts the effect rather than qualifying it.\n\n' +
          '`Not predicted` is a third peer kind, neutral rather than `danger` — it is emitted only where something was implicated and the engine declined to call it, and it always names why and shows how Okta credits the membership today.',
      },
    },
  },
  decorators: [
    // A row is an `<li>`, and an `<li>` outside a list is an axe violation.
    (Story) => (
      <ul className="space-y-3">
        <Story />
      </ul>
    ),
  ],
  argTypes: {
    effect: {
      description:
        'One entry from `BlastRadiusReport.groups`; its names are untrusted tenant data.',
    },
  },
  args: {
    // Spied so a disclosure story can assert the row reports the toggle rather
    // than owning the state itself.
    onToggle: fn(),
    effect: effect({
      groupId: '00gFAKE00000000000001',
      groupName: 'Sales-All',
      kind: 'added',
      ruleId: RULE_ID,
      ruleName: 'Sales auto-add',
    }),
  },
} satisfies Meta<typeof BlastRadiusGroupRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A gain: one rule starts matching, and the user does not already hold the group. */
export const AddedEffect: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Sales-All')).toBeInTheDocument();
    // The marker's accessible name asserts the effect outright.
    await expect(canvas.getByRole('img', { name: 'Added' })).toBeInTheDocument();
    await expect(canvas.queryByRole('img', { name: 'Likely added' })).toBeNull();
    await expect(canvas.getByText(/starts matching this user/i)).toBeInTheDocument();
  },
};

/** A loss: `warning`, not `danger`, because it is a consequence to flag rather than a failure that happened. */
export const RemovedEffect: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000002',
      groupName: 'Engineering-All',
      kind: 'removed',
      ruleId: RULE_ID,
      ruleName: 'Eng auto-add',
      currentlyHeld: true,
      currentBucket: 'rule',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('img', { name: 'Removed' })).toBeInTheDocument();
    await expect(canvas.getByText(/stops matching this user/i)).toBeInTheDocument();
  },
};

/** More than one rule is implicated, so the row counts them rather than naming whichever sorted first. */
export const SeveralRules: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000003',
      groupName: 'EMEA-Everyone',
      kind: 'added',
      contributingRuleIds: [RULE_ID, '0prFAKErule00002', '0prFAKErule00003'],
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('3 rules start matching this user.')).toBeInTheDocument();
  },
};

/** Withheld: a different active rule holds the membership open, and it is named. */
export const NotPredictedAnotherRuleMatches: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000004',
      groupName: 'Contractors',
      kind: 'not-predicted',
      withheldReason: 'another-active-rule-still-matches',
      blockingRuleName: 'Contractor catch-all',
      currentlyHeld: true,
      currentBucket: 'rule',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Neutral marker, hedged glyph, and a reason — never a quiet "no change".
    await expect(canvas.getByRole('img', { name: 'Not predicted' })).toBeInTheDocument();
    await expect(canvas.getByText(/Contractor catch-all/)).toBeInTheDocument();
    // How Okta credits it today is on the row, so the refusal is legible.
    await expect(canvas.getByText('Rule')).toBeInTheDocument();
  },
};

/** Withheld: Okta credits the membership to a direct add, so no rule can take it. */
export const NotPredictedDirectMembership: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000005',
      groupName: 'Ops-Handbook',
      kind: 'not-predicted',
      withheldReason: 'membership-not-credited-to-rule',
      currentlyHeld: true,
      currentBucket: 'direct',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/credits this membership to a direct add/i)).toBeInTheDocument();
    await expect(canvas.getByText('Direct')).toBeInTheDocument();
  },
};

/** Withheld: the attribution behind the membership was itself a deduction. */
export const NotPredictedAttributionHedged: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000006',
      groupName: 'Security-Reviewers',
      kind: 'not-predicted',
      withheldReason: 'membership-attribution-deduced',
      currentlyHeld: true,
      currentBucket: 'rule',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/was never established/i)).toBeInTheDocument();
  },
};

/** Another rule targeting the group could not be evaluated, so an `unevaluable` is never read as a "no". */
export const NotPredictedRuleUnevaluable: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000007',
      groupName: 'Finance-All',
      kind: 'not-predicted',
      withheldReason: 'rule-unevaluable-after',
      currentlyHeld: true,
      currentBucket: 'rule',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/could not be evaluated here/i)).toBeInTheDocument();
    // The sentence stops short of saying the membership survives, too.
    await expect(canvas.getByText(/cannot say the membership ends/i)).toBeInTheDocument();
  },
};

/** Withheld: the only implicated rule is INACTIVE, so it places nobody either way. */
export const NotPredictedRuleInactive: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000008',
      groupName: 'Legacy-Interns',
      kind: 'not-predicted',
      withheldReason: 'rule-inactive',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // This reason fires whenever no candidate rule is ACTIVE — which includes
    // INVALID — so the copy names both cases rather than saying "inactive".
    await expect(canvas.getByText(/deactivated or no longer evaluable/i)).toBeInTheDocument();
    await expect(canvas.queryByText(/rule is inactive/i)).not.toBeInTheDocument();
  },
};

/** Withheld: an `APP_GROUP` roster is fed by its application, not by group rules. */
export const NotPredictedAppMastered: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000009',
      groupName: 'workday.contractors',
      kind: 'not-predicted',
      withheldReason: 'app-mastered-group',
      currentlyHeld: true,
      currentBucket: 'app',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/managed by its application/i)).toBeInTheDocument();
    await expect(canvas.getByText('App')).toBeInTheDocument();
  },
};

/** Withheld: the rule that would place them names them in its exclusion list. */
export const NotPredictedRuleExcludesUser: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000011',
      groupName: 'Contractors-All',
      kind: 'not-predicted',
      withheldReason: 'rule-excludes-user',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/exclusion list names this user/i)).toBeInTheDocument();
  },
};

/** The 360px floor: a long group name wraps rather than truncating. */
export const Compact: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000010',
      groupName: 'emea-sales-enablement-contractors-2026',
      kind: 'removed',
      ruleId: RULE_ID,
      ruleName: 'EMEA sales enablement — contractors only',
      currentlyHeld: true,
      currentBucket: 'rule',
    }),
  },
};

/**
 * Adding this group brings other rules into scope. The trigger carries no count —
 * the cascade scan under-reports by design, so a tally would be a completeness
 * claim it cannot back — and the disclosure is controlled by the report, so this
 * story supplies the state itself.
 */
export const WithCascade: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000011',
      groupName: 'New Hires',
      kind: 'added',
      ruleId: RULE_ID,
      ruleName: 'Sales onboarding',
    }),
    expanded: false,
    cascade: [
      {
        ruleId: '0prFAKErule00021',
        ruleName: 'Downstream feeder',
        direction: 'toward-match',
        matchedBy: 'name',
        targetGroupNames: ['Finance'],
      },
      {
        ruleId: '0prFAKErule00022',
        ruleName: 'Contractor guard',
        direction: 'away-from-match',
        matchedBy: 'nameStartsWith',
        targetGroupNames: ['Vendors', 'Temp Access'],
      },
    ],
  },
  render: (args) => {
    const Harness = () => {
      const [expanded, setExpanded] = useState(false);
      return (
        <BlastRadiusGroupRow
          {...args}
          expanded={expanded}
          onToggle={() => setExpanded((prev) => !prev)}
        />
      );
    };
    return <Harness />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: /Rules that use this group/ });

    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText('Downstream feeder')).toBeInTheDocument();
  },
};

/** The same row already open — the false→true pair `WithCascade` starts. */
export const CascadeOpen: Story = {
  args: { ...WithCascade.args, expanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole('button', { name: /Rules that use this group/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(canvas.getByText('Downstream feeder')).toBeInTheDocument();
    await expect(canvas.getByText(/Finance/)).toBeInTheDocument();
    await expect(canvas.getByText('Toward matching')).toBeInTheDocument();
    // A pattern match says so: the link to the group above is not self-evident.
    await expect(canvas.getByText(/Matched by name pattern/)).toBeInTheDocument();
    await expect(canvas.getByText(/prediction stops at one hop/i)).toBeInTheDocument();
  },
};

/** Nothing reads this group, so there is no trigger at all — not a disabled one, and no "no rules" sentence. */
export const NoCascade: Story = {
  args: {
    effect: effect({
      groupId: '00gFAKE00000000000012',
      groupName: 'Sales-All',
      kind: 'added',
      ruleId: RULE_ID,
      ruleName: 'Sales onboarding',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: /Rules that use/ })).toBeNull();
  },
};
