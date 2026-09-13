import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ReactElement } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import GroupListItem from './GroupListItem';
import { resetEntityCache } from '../../cache/entityCache';
import { writeMemberSource } from '../../cache/memberSourceCache';
import type { GroupSummary } from '../../../shared/types';
import type { MemberSourceBreakdown } from '../../../shared/membership/groupSource';

/** A plain Okta group with no rule or push relationships at all. */
const plainGroup: GroupSummary = {
  id: '00gFAKE000000000001',
  name: 'Engineering',
  description: 'All engineering staff across every team.',
  type: 'OKTA_GROUP',
  memberCount: 128,
  hasRules: false,
  ruleCount: 0,
  usedInRuleCount: 0,
  created: new Date('2023-01-15'),
  lastUpdated: new Date('2026-06-01'),
};

/** Fed by exactly one rule, and referenced by none. */
const oneRuleGroup: GroupSummary = {
  ...plainGroup,
  id: '00gFAKE000000000002',
  name: 'Contractors',
  description: 'Non-employee workers with time-boxed access.',
  memberCount: 34,
  hasRules: true,
  ruleCount: 1,
  usedInRuleCount: 0,
};

/** Fed by two rules *and* used in three rule conditions — two different relationships. */
const multiRuleGroup: GroupSummary = {
  ...plainGroup,
  id: '00gFAKE000000000003',
  name: 'EU Employees',
  description: 'Everyone whose work location is in the EU.',
  memberCount: 412,
  hasRules: true,
  ruleCount: 2,
  usedInRuleCount: 3,
};

/** An app-mastered group, pushed on to two downstream apps. */
const appGroup: GroupSummary = {
  id: '00gFAKE000000000004',
  name: 'Salesforce Users',
  description: 'Mastered by Salesforce and pushed to AD.',
  type: 'APP_GROUP',
  memberCount: 42,
  hasRules: false,
  ruleCount: 0,
  usedInRuleCount: 0,
  sourceAppId: '0oaFAKEapp000000001',
  sourceAppName: 'Salesforce',
  created: new Date('2022-08-02'),
  lastUpdated: new Date('2026-05-11'),
  pushMappings: [
    {
      mappingId: 'apm000000000000001',
      sourceUserGroupId: '00gFAKE000000000004',
      targetGroupName: 'AD — Salesforce Users',
      priority: 0,
      appId: '0oaFAKEapp000000002',
      appName: 'Active Directory',
    },
    {
      mappingId: 'apm000000000000002',
      sourceUserGroupId: '00gFAKE000000000004',
      targetGroupName: 'Workday — Salesforce Users',
      priority: 1,
      appId: '0oaFAKEapp000000003',
      appName: 'Workday',
    },
  ],
};

/** Nobody in it — there is nothing to attribute, and the row says so. */
const emptyGroup: GroupSummary = {
  ...plainGroup,
  id: '00gFAKE000000000005',
  name: 'Legacy VPN Access',
  description: 'Retired in the 2025 network migration.',
  memberCount: 0,
};

/** Blank description — the identity line falls back to the group id. */
const undescribedGroup: GroupSummary = {
  ...plainGroup,
  id: '00gFAKE000000000006',
  name: 'temp-group-2',
  description: '',
};

/** Long name and description, exercising truncation. */
const longTextGroup: GroupSummary = {
  ...plainGroup,
  id: '00gFAKE000000000007',
  name: 'A Very Long Group Name That Describes A Highly Specific Cross-Functional Access Boundary',
  description:
    'A correspondingly long description explaining the purpose, scope, and ownership of this group in more detail than the row can possibly show.',
};

/** A clean rule/manual split with nothing indeterminate. */
const cleanSplit: MemberSourceBreakdown = {
  total: 34,
  direct: 6,
  ruleBased: 28,
  unattributed: 0,
  byRule: [{ ruleId: '0prFAKE000000000001', ruleName: 'Contractor onboarding', count: 28 }],
};

/**
 * A split where two feeding rules use expressions the client cannot evaluate, so
 * 90 of the 380 rule-managed members are only *inferred* to be rule-managed.
 * `unattributed` is a subset of `ruleBased`, never a fourth bucket.
 */
const indeterminateSplit: MemberSourceBreakdown = {
  total: 412,
  direct: 32,
  ruleBased: 380,
  unattributed: 90,
  byRule: [
    { ruleId: '0prFAKE000000000002', ruleName: 'EU work location', count: 250 },
    { ruleId: '0prFAKE000000000003', ruleName: 'EU contractor sync', count: 40 },
  ],
};

/** Seeds a computed breakdown into the session cache before a story renders. */
const withBreakdown = (groupId: string, breakdown: MemberSourceBreakdown) => () => {
  writeMemberSource(groupId, breakdown);
};

/** One compact row in the groups list. */
const meta = {
  title: 'Groups/GroupListItem',
  component: GroupListItem,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'One compact row in the groups list, built around a single question: where do this group’s members come from? The signal line carries the member-source meter, the member count, and the rule and push facts — with "fed by" (rules that assign into the group) and "used in" (rules that merely test membership) kept apart.\n\n' +
          '**The meter never fetches.** A split costs `ceil(N/200)` member requests, so the row renders one only when the Group Detail view has already banked it; otherwise it says "Source not analyzed" and offers an explicit analyze action. Two open affordances carry two names: the chevron expands an inline preview, the row body drills into the detail view.',
      },
    },
  },
  argTypes: {
    group: { description: 'The group to render.' },
    selected: {
      description: 'Whether this row is selected — a selected row shows its checkbox always.',
    },
    onToggleSelect: { description: "Toggles selection for this group's id." },
    oktaOrigin: {
      description: 'Okta origin, enabling the "Open in Okta" deep link when present.',
    },
    onOpenDetail: {
      description: "Drills into this group's read-only detail view (the row-body affordance).",
    },
    onAnalyzeSource: {
      description: 'Requests the (paid) member-source analysis; offered only while none is cached.',
    },
    isHighlighted: {
      description: 'When true, the row auto-expands and shows a highlight ring (deep-link target).',
    },
  },
  args: {
    group: plainGroup,
    selected: false,
    onToggleSelect: fn(),
    onOpenDetail: fn(),
    onAnalyzeSource: fn(),
  },
  beforeEach: () => {
    // Breakdowns live in a module-level cache that outlives a single story.
    resetEntityCache();
  },
} satisfies Meta<typeof GroupListItem>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No rules, no push, no analysis yet — the quietest a row gets. */
export const Default: Story = {};

/** Fed by exactly one rule; the fact is singular, and still not a sum. */
export const OneFeedingRule: Story = {
  args: { group: oneRuleGroup },
};

/**
 * Two feeding rules *and* three rules that reference the group in a condition: different
 * questions, so they stay separate facts rather than one summed badge.
 */
export const MultipleRuleRelationships: Story = {
  args: { group: multiRuleGroup },
};

/**
 * A split already computed by the detail view, where 90 of the 380 rule-managed members
 * could not be confirmed client-side: an *Indeterminate* segment carved out of the
 * rule-managed bucket, never added alongside it.
 */
export const MeterWithIndeterminateMembers: Story = {
  args: { group: multiRuleGroup },
  beforeEach: withBreakdown(multiRuleGroup.id, indeterminateSplit),
};

/** A clean, fully-attributed split: every member is confirmed one way or the other. */
export const MeterComputed: Story = {
  args: { group: oneRuleGroup },
  beforeEach: withBreakdown(oneRuleGroup.id, cleanSplit),
};

/**
 * Nothing has been analyzed for this group, which is the state a freshly loaded
 * list is in for every row. The row says so instead of implying a split, and
 * offers the analyze action rather than fetching.
 */
export const MeterNotComputed: Story = {
  args: { group: multiRuleGroup },
};

/** No analyze handler wired — the row states the gap without offering an action. */
export const MeterNotComputedWithoutAction: Story = {
  args: { group: multiRuleGroup, onAnalyzeSource: undefined },
};

/** An app-mastered group: source-app chip plus a push fact. */
export const AppGroup: Story = {
  args: { group: appGroup },
};

/** An empty group — nothing to attribute, so the meter stays silent. */
export const Empty: Story = {
  args: { group: emptyGroup },
};

/** Blank description — the identity line falls back to the group id, in mono. */
export const WithoutDescription: Story = {
  args: { group: undescribedGroup },
};

/** Selected: primary border, and the checkbox stays visible without hover. */
export const Selected: Story = {
  args: { selected: true },
};

/** Expanded through the chevron, showing the inline record preview. */
export const Expanded: Story = {
  args: { group: appGroup },
  // The disclosure control names its group, so this play reads the name off `args`:
  // `ExpandedWithMeter` below reuses this exact function against a different group.
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const { name } = args.group;
    await userEvent.click(canvas.getByRole('button', { name: `Expand ${name}` }));
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: `Collapse ${name}` })).toHaveAttribute(
        'aria-expanded',
        'true',
      ),
    );
  },
};

/** Expanded with a computed split — the full meter legend joins the preview. */
export const ExpandedWithMeter: Story = {
  args: { group: oneRuleGroup },
  beforeEach: withBreakdown(oneRuleGroup.id, cleanSplit),
  play: Expanded.play,
};

/** Auto-expands and shows a highlight ring (deep-linked from the Rules tab). */
export const Highlighted: Story = {
  args: { isHighlighted: true },
};

/** `oktaOrigin` present — adds the "Open in Okta" action to the icon cluster. */
export const WithOktaLink: Story = {
  args: { oktaOrigin: 'https://example.okta.com' },
};

/** No detail view to drill into — the row body is inert; the chevron still works. */
export const WithoutOpenDetail: Story = {
  args: { onOpenDetail: undefined },
};

/** A harness owning the selection, so ticking the row really selects it. */
const SelectableRow = (): ReactElement => {
  const [selected, setSelected] = useState(false);
  return (
    <GroupListItem
      group={plainGroup}
      selected={selected}
      onToggleSelect={() => setSelected((current) => !current)}
      onOpenDetail={fn()}
      onAnalyzeSource={fn()}
    />
  );
};

/** Ticking the row's checkbox selects it; ticking again clears it. */
export const Selecting: Story = {
  render: () => <SelectableRow />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const checkbox = canvas.getByRole('checkbox', { name: `Select ${plainGroup.name}` });
    await expect(checkbox).not.toBeChecked();

    await userEvent.click(checkbox);
    await expect(checkbox).toBeChecked();

    await userEvent.click(checkbox);
    await expect(checkbox).not.toBeChecked();
  },
};

/** Hover state (forced): the checkbox and action icons fade in. */
export const Hover: Story = {
  parameters: { pseudo: { hover: true } },
};

/**
 * Long name and description, exercising truncation: the name's `title` carries the
 * untruncated text, so it stays reachable once `truncate` clips it at the 360px floor.
 */
export const LongText: Story = {
  args: { group: longTextGroup },
  parameters: { viewport: { value: 'sidepanelCompact' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = canvas.getByText(longTextGroup.name);
    await expect(name).toBeInTheDocument();
    await expect(name).toHaveAttribute('title', longTextGroup.name);
  },
};
