import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ComparisonOverviewTab from './ComparisonOverviewTab';
import { mockGroup } from '../../../../test/mocks/fixtures';
import type { GroupMembership } from '../../../../shared/types';
import type { AppEntry, GroupBuckets } from './comparisonAnalytics';
import type { AccessCause } from './accessCause';

/** Buckets carry whole memberships, so a fixture must too. */
const makeMembership = (id: string, name: string): GroupMembership => ({
  group: { ...mockGroup, id, profile: { ...mockGroup.profile, name } },
  membershipType: 'DIRECT',
  rules: [],
  attribution: 'exact',
});

const groupBuckets: GroupBuckets = {
  onlyCompared: [
    makeMembership('g1', 'Engineering - Platform'),
    makeMembership('g2', 'VPN Access'),
  ],
  shared: [makeMembership('g3', 'All Employees')],
  onlyContext: [makeMembership('g4', 'Finance Approvers')],
};

const appBuckets: {
  onlyCompared: AppEntry[];
  shared: AppEntry[];
  onlyContext: AppEntry[];
} = {
  onlyCompared: [{ id: 'a1', label: 'Salesforce' }],
  shared: [
    { id: 'a2', label: 'Slack' },
    { id: 'a3', label: 'Google Workspace' },
  ],
  onlyContext: [],
};

/** Worklist fixtures are hand-built: the view is what these stories exercise. */
const causes: AccessCause[] = [
  {
    groupId: '00gFAKE001',
    groupName: 'Engineering - Platform',
    remedy: 'blocked-by-attribute',
    ruleId: '0prFAKE001',
    ruleName: 'Platform engineers',
    failingClauses: [
      {
        node: 'leaf',
        expressionText: 'user.department == "Platform"',
        resolvedValue: 'Support',
        status: 'fail',
        reads: [{ path: 'user.department', value: 'Support' }],
      },
    ],
  },
  {
    groupId: '00gFAKE002',
    groupName: 'VPN Access',
    remedy: 'cannot-determine',
    undeterminedReason: 'needs-group-context',
    failingClauses: [],
  },
];

/** Summary tab: two proportion cards (groups + apps) plus the cause worklist. */
const meta = {
  title: 'Components/App screens/Users/Comparison/ComparisonOverviewTab',
  component: ComparisonOverviewTab,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Summary tab of the comparison modal: two proportion cards (groups + apps) with ' +
          'jump-to-detail links, followed by the cause worklist. Each card shows the shared ' +
          'vs unique split for one dimension and its whole-percent overlap, entirely from ' +
          'pre-bucketed props.\n\n' +
          'The `causes` prop is optional on purpose: absent means not computed, which reads ' +
          'differently from an empty array meaning computed and nothing found.',
      },
    },
  },
  args: {
    contextName: 'Jane Doe',
    comparedName: 'John Smith',
    groupBuckets,
    appBuckets,
    groupSimilarity: 33,
    appSimilarity: 67,
    onJumpToGroups: fn(),
    onJumpToApps: fn(),
    causes,
    onViewClauses: fn(),
  },
  argTypes: {
    contextName: { description: 'Display name for the context user.' },
    comparedName: { description: 'Display name for the compared user.' },
    groupBuckets: {
      description: 'Bucketed group memberships (only-compared / shared / only-context).',
    },
    appBuckets: {
      description: 'Bucketed app assignments (only-compared / shared / only-context).',
    },
    groupSimilarity: { description: 'Group overlap as a whole percent (0–100).' },
    appSimilarity: {
      description: 'App overlap as a whole percent, or `null` when the read did not complete.',
    },
    onJumpToGroups: { description: 'Jumps to the Groups detail tab.' },
    onJumpToApps: { description: 'Jumps to the Apps detail tab.' },
    causes: { description: 'Access differences classified by remedy. Absent means not computed.' },
    onViewClauses: { description: 'Opens the full clause checklist for one cause.' },
  },
} satisfies Meta<typeof ComparisonOverviewTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A mix of shared and unique groups/apps. Each card's link routes to its detail tab. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const [groupsLink, appsLink] = canvas.getAllByRole('button', { name: 'View details' });

    await userEvent.click(groupsLink);
    await expect(args.onJumpToGroups).toHaveBeenCalledTimes(1);

    await userEvent.click(appsLink);
    await expect(args.onJumpToApps).toHaveBeenCalledTimes(1);
  },
};

/** Perfect overlap on both groups and apps. */
export const FullOverlap: Story = {
  args: {
    groupBuckets: { onlyCompared: [], shared: groupBuckets.shared, onlyContext: [] },
    appBuckets: { onlyCompared: [], shared: appBuckets.shared, onlyContext: [] },
    groupSimilarity: 100,
    appSimilarity: 100,
    // Perfect overlap: the worklist WAS computed and found nothing.
    causes: [],
  },
};

/** No overlap at all between the two users. */
export const NoOverlap: Story = {
  args: {
    groupBuckets: {
      onlyCompared: groupBuckets.onlyCompared,
      shared: [],
      onlyContext: groupBuckets.onlyContext,
    },
    appBuckets: { onlyCompared: appBuckets.onlyCompared, shared: [], onlyContext: [] },
    groupSimilarity: 0,
    appSimilarity: 0,
  },
};

/** The app walk did not finish: its card drops the percentage, the groups card is untouched. */
export const AppOverlapUnavailable: Story = {
  args: {
    appBuckets: { onlyCompared: [], shared: [], onlyContext: [] },
    appSimilarity: null,
  },
};

/** Both users have zero groups and zero apps. */
export const Empty: Story = {
  args: {
    groupBuckets: { onlyCompared: [], shared: [], onlyContext: [] },
    appBuckets: { onlyCompared: [], shared: [], onlyContext: [] },
    groupSimilarity: 0,
    appSimilarity: 0,
    causes: [],
  },
};

/** `causes` absent: the worklist says not computed, rather than nothing to fix. */
export const CausesNotComputed: Story = {
  args: { causes: undefined },
};
