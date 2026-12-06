import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import GroupMembershipsList from './GroupMembershipsList';
import { selectionStore } from '../../selection/selectionStore';
import type { GroupMembership, MembershipRule, OktaUser } from '../../../shared/types';

/** An obviously fake user — no real org data ever ships in a story. */
const user: OktaUser = {
  id: '00uFAKE00000000000001',
  status: 'ACTIVE',
  profile: {
    login: 'user@example.com',
    email: 'user@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    department: 'Engineering',
    title: 'Intern',
  },
};

const rule = (id: string, name: string, conditionExpression: string): MembershipRule => ({
  id,
  name,
  status: 'ACTIVE',
  conditionExpression,
});

/** `exact` attribution: every rule listed provably matches. Verdict `Rule`. */
const ruleExact: GroupMembership = {
  group: {
    id: '00gFAKE00000000000001',
    type: 'OKTA_GROUP',
    profile: { name: 'Engineering Staff', description: 'All engineering employees' },
  },
  membershipType: 'RULE_BASED',
  attribution: 'exact',
  rules: [rule('0prFAKErule00001', 'Auto-add Engineers', 'user.department == "Engineering"')],
};

/** `inferred`: a clause could not be evaluated, so the rule is deduced. Verdict `Rule`, in `warning`. */
const ruleInferred: GroupMembership = {
  group: {
    id: '00gFAKE00000000000002',
    type: 'OKTA_GROUP',
    profile: { name: 'Platform On-call' },
  },
  membershipType: 'RULE_BASED',
  attribution: 'inferred',
  rules: [
    rule(
      '0prFAKErule00002',
      'On-call rotation',
      'user.department == "Engineering" && isMemberOfGroup("00gFAKE00000000000009")',
    ),
  ],
};

/** `ambiguous`: two candidates and nothing to separate them. Verdict `Rule · 2`. */
const ruleAmbiguous: GroupMembership = {
  group: {
    id: '00gFAKE00000000000003',
    type: 'OKTA_GROUP',
    profile: { name: 'Security Reviewers' },
  },
  membershipType: 'RULE_BASED',
  attribution: 'ambiguous',
  rules: [
    rule('0prFAKErule00003', 'Reviewers — by title', 'user.title == "Intern"'),
    rule('0prFAKErule00004', 'Reviewers — by group', 'isMemberOfGroup("00gFAKE00000000000009")'),
  ],
};

/** No rule targets the group, and every condition was evaluable. Verdict `Direct`. */
const direct: GroupMembership = {
  group: { id: '00gFAKE00000000000004', type: 'OKTA_GROUP', profile: { name: 'Ops Handbook' } },
  membershipType: 'DIRECT',
  attribution: 'exact',
  rules: [],
};

/** A manual add the classifier only deduced. Verdict `Direct`, in the `warning` treatment. */
const directDeduced: GroupMembership = {
  group: { id: '00gFAKE00000000000005', type: 'OKTA_GROUP', profile: { name: 'Travel Policy' } },
  membershipType: 'DIRECT',
  attribution: 'inferred',
  rules: [],
};

/** An app-mastered group: the application manages its own members. Verdict `App`. */
const appMastered: GroupMembership = {
  group: { id: '00gFAKE00000000000006', type: 'APP_GROUP', profile: { name: 'Salesforce Users' } },
  membershipType: 'RULE_BASED',
  attribution: 'exact',
  rules: [],
};

/** Never classified — the rules it would be checked against never loaded. Verdict `Unresolved`. */
const unresolved: GroupMembership = {
  group: { id: '00gFAKE00000000000007', type: 'OKTA_GROUP', profile: { name: 'Finance Readers' } },
  membershipType: 'UNKNOWN',
  attribution: 'ambiguous',
  rules: [],
};

/** Someone spent a request and Okta named the rule, so the hedge is gone. */
const proven: GroupMembership = {
  group: { id: '00gFAKE00000000000008', type: 'OKTA_GROUP', profile: { name: 'VPN Access' } },
  membershipType: 'RULE_BASED',
  attribution: 'ambiguous',
  rules: [
    rule('0prFAKErule00005', 'Contractors → VPN', 'user.userType == "Contractor"'),
    rule('0prFAKErule00006', 'Engineers → VPN', 'user.department == "Engineering"'),
  ],
  provenance: { source: 'okta', rules: [{ id: '0prFAKErule00006', name: 'Engineers → VPN' }] },
};

const everyVerdict = [
  ruleExact,
  ruleInferred,
  ruleAmbiguous,
  direct,
  directDeduced,
  appMastered,
  unresolved,
  proven,
];

/** The Groups pane of the user-detail rung: one verdict and one source line per row. */
const meta = {
  title: 'Components/App screens/Users/GroupMembershipsList',
  component: GroupMembershipsList,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    // heading-order disabled: this story renders the pane as a page fragment out
    // of its heading context (no surrounding app shell), so axe flags the
    // isolated row headings.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          'The Groups pane of the user-detail rung: every group the user is in, what put them ' +
          'there, and how much that answer is worth. A row says exactly two things — one verdict ' +
          'badge (`Rule`, `Rule · n`, `Direct`, `App`, `Unresolved`) and one source line.\n\n' +
          'Everything else is behind the row’s disclosure: the full explanation, a card per ' +
          'attributed rule with its condition checked clause by clause against the user, any apps ' +
          'the group also grants, the **Ask Okta** proof action, and the Okta deep link. The ' +
          'badges are deductions — the user-groups read carries no attribution embed — and a row ' +
          'carrying `provenance` is the exception: that is Okta’s own answer.',
      },
    },
  },
  // The pane is chromeless, like its two sibling panes: the rung's
  // `UserDetailPanel` owns the one card all three share. This decorator supplies
  // that card so the story shows the pane as it actually appears, rather than as
  // a bare list on the page background.
  decorators: [
    (Story: () => React.ReactElement) => (
      <div className="bg-canvas p-4">
        <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    memberships: [ruleExact, direct, appMastered],
    user,
    isLoading: false,
  },
  beforeEach: () => {
    // The basket is a module singleton that outlives one story.
    selectionStore.clearAll();
    return () => selectionStore.clearAll();
  },
  argTypes: {
    memberships: {
      description: "The user's group memberships, each already classified as direct or rule-based.",
    },
    user: {
      description:
        'The user the memberships belong to; enables the per-clause explanation of each rule condition.',
    },
    isLoading: { description: 'When true, shows row skeletons instead of the list.' },
    currentGroupId: {
      description:
        'Group id to mark as the group being browsed elsewhere in the panel — the row is highlighted and carries an "On page" badge.',
    },
    oktaOrigin: {
      description:
        'Okta origin used to build admin-console deep links; the disclosure’s "Open in Okta" link hides when absent.',
    },
    recentlyAddedGroupId: {
      description:
        'Id of a group just successfully added this session; its row plays a one-shot `animate-affirm-flash` success flash.',
    },
    appsByGroupId: {
      description:
        'Applications each group grants, keyed by group id. **Absent is not empty** — a group with no entry renders no "Also grants" line rather than claiming it grants none.',
    },
    onProveMembershipSource: {
      description:
        'Asks Okta which rules manage one membership. Each opened row gains an "Ask Okta" action, one call per row.',
    },
    onProveMembershipSources: {
      description:
        'Asks Okta about several memberships as one tracked operation. Supplied, the pane asks automatically for every unsettled row, never for a settled one.',
    },
  },
} satisfies Meta<typeof GroupMembershipsList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A rule-fed, a direct and an app-mastered membership. */
export const Default: Story = {};

/**
 * Every verdict on screen at once. Read down the badges: an answer is `primary` or
 * `success`, a deduction is `warning`, and the proven row (`VPN Access`) is an answer.
 */
export const AllVerdicts: Story = {
  args: { memberships: everyVerdict },
};

/**
 * One row opened. The disclosure is the whole explanation, in order: the caveat,
 * the rule that granted the membership with the attributes its condition reads,
 * the "Ask Okta" proof action, and the Okta link.
 */
export const OpenDisclosure: Story = {
  args: {
    memberships: [ruleExact, direct],
    oktaOrigin: 'https://example.okta.com',
    onProveMembershipSource: async () => ({ state: 'no-rules' }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show how Engineering Staff was granted' }),
    );
    await expect(
      canvas.getByRole('button', { name: 'Hide how Engineering Staff was granted' }),
    ).toHaveAttribute('aria-expanded', 'true');
  },
};

/**
 * A condition asking whether the user is in *another* group. The pane holds their whole
 * membership list, so it hands that list to the checklist and the clause resolves — the
 * group named (`Ops Handbook`) is a row further down this same list.
 */
export const GroupClauseResolvedFromMemberships: Story = {
  args: {
    memberships: [
      {
        ...ruleExact,
        rules: [
          rule(
            '0prFAKErule00007',
            'Handbook readers → Engineering',
            'isMemberOfAnyGroup("00gFAKE00000000000004")',
          ),
        ],
      },
      direct,
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show how Engineering Staff was granted' }),
    );
    await expect(canvas.getByText('Rule matches this user')).toBeInTheDocument();
    await expect(canvas.queryByText('Cannot be determined')).not.toBeInTheDocument();
  },
};

/** Skeleton rows while the memberships load, so nothing shifts when they land. */
export const Loading: Story = {
  args: { memberships: [], isLoading: true },
};

/** The user belongs to no groups at all — no filter, no pills, one sentence. */
export const Empty: Story = {
  args: { memberships: [] },
};

/** The other empty state: memberships exist, none matches the filter, and it offers the way back. */
export const FilteredToNothing: Story = {
  args: { memberships: everyVerdict },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Filter group memberships'), 'no-such-group');
    await expect(await canvas.findByText('No memberships match')).toBeInTheDocument();
  },
};

/**
 * The filter reads the source line as well as the group name, so a rule name
 * finds the group it granted even when the two share no words.
 */
export const FilteredByRuleName: Story = {
  args: { memberships: everyVerdict },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Filter group memberships'), 'auto-add');
    await expect(canvas.getByRole('heading', { name: 'Engineering Staff' })).toBeInTheDocument();
    await expect(canvas.queryByRole('heading', { name: 'Ops Handbook' })).not.toBeInTheDocument();
  },
};

/** One bucket at a time. The pills are the summary line's own terms. */
export const FilteredToOneBucket: Story = {
  args: { memberships: everyVerdict },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Direct' }));
    await expect(canvas.getByRole('heading', { name: 'Ops Handbook' })).toBeInTheDocument();
  },
};

/** The group being browsed elsewhere in the panel: highlighted, and marked "On page". */
export const CurrentGroupHighlighted: Story = {
  args: { memberships: everyVerdict, currentGroupId: ruleExact.group.id },
};

/** With an org origin known, each opened row can deep-link into the Admin Console. */
export const WithOktaOriginLinks: Story = {
  args: { oktaOrigin: 'https://example.okta.com' },
};

/**
 * `appsByGroupId` comes from whoever already knows the answer — this pane never fetches
 * it — and a group with no entry renders no line rather than claiming it grants nothing.
 */
export const WithAppGrants: Story = {
  args: {
    memberships: [ruleExact, direct],
    appsByGroupId: {
      [ruleExact.group.id]: [
        { id: '0oaFAKEsalesforce', name: 'Salesforce' },
        { id: '0oaFAKEfigma', name: 'Figma' },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show how Engineering Staff was granted' }),
    );
    await expect(canvas.getByText(/Salesforce, Figma/)).toBeInTheDocument();
  },
};

/**
 * The way out of a guess. The action lives inside the disclosure, so the request is
 * offered to a reader who has already opened the row they care about.
 */
export const ProvableAgainstOkta: Story = {
  args: {
    // Rendered off screen so the automatic backstop stays inert and this story
    // shows what the *click* does. `AskedAutomatically` covers the other path.
    isActive: false,
    memberships: [ruleAmbiguous, direct],
    onProveMembershipSource: async () => ({
      state: 'rules',
      rules: [{ id: '0prFAKErule00003', name: 'Reviewers — by title' }],
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show how Security Reviewers was granted' }),
    );
    // Scoped to the row: every row carries its own action, and the proof is
    // deliberately about this membership alone.
    const rowElement = canvas
      .getByRole('heading', { name: 'Security Reviewers' })
      .closest('[data-group-id]') as HTMLElement;
    const row = within(rowElement);
    await userEvent.click(row.getByRole('button', { name: /Ask Okta/ }));
    await expect(await row.findByText(/Okta confirms/)).toBeInTheDocument();
  },
};

/**
 * Okta answering "no rule manages this membership" is an **authoritative manual
 * add**. Okta saying *nothing* is a different story (`ProofUnanswered`) and must
 * never be shown this way.
 */
export const ProvenManualAdd: Story = {
  args: {
    // Rendered off screen so the automatic backstop stays inert and this story
    // shows what the *click* does. `AskedAutomatically` covers the other path.
    isActive: false,
    memberships: [ruleAmbiguous],
    onProveMembershipSource: async () => ({ state: 'no-rules' }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show how Security Reviewers was granted' }),
    );
    await userEvent.click(canvas.getByRole('button', { name: /Ask Okta/ }));
    await expect(await canvas.findByText('Okta confirms: added directly')).toBeInTheDocument();
  },
};

/**
 * The honest failure mode: Okta was asked and did not answer, so the row's own
 * hedged classification stands untouched and the action can be retried.
 */
export const ProofUnanswered: Story = {
  args: {
    // Rendered off screen so the automatic backstop stays inert and this story
    // shows what the *click* does. `AskedAutomatically` covers the other path.
    isActive: false,
    memberships: [ruleAmbiguous],
    onProveMembershipSource: async () => ({ state: 'unknown' }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show how Security Reviewers was granted' }),
    );
    await userEvent.click(canvas.getByRole('button', { name: /Ask Okta/ }));
    await expect(await canvas.findByText(/Okta did not answer/)).toBeInTheDocument();
  },
};

/**
 * Nobody clicks anything: a membership the pane could not settle is asked about on
 * arrival, once per unsettled row, so the row already carries Okta's answer when opened.
 */
export const AskedAutomatically: Story = {
  args: {
    memberships: [ruleAmbiguous, ruleExact],
    onProveMembershipSource: async () => ({
      state: 'rules',
      rules: [{ id: '0prFAKErule00003', name: 'Reviewers — by title' }],
    }),
    onProveMembershipSources: async (groupIds) =>
      new Map(
        groupIds.map((groupId) => [
          groupId,
          { state: 'rules', rules: [{ id: '0prFAKErule00003', name: 'Reviewers — by title' }] },
        ]),
      ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show how Security Reviewers was granted' }),
    );
    // No click on "Ask Okta" anywhere above: the answer is already there.
    await expect(await canvas.findByText(/Okta confirms/)).toBeInTheDocument();
  },
};

/**
 * No user to explain the conditions against, so each rule card falls back to the
 * raw condition text — an explanation would have nothing to evaluate.
 */
export const WithoutUser: Story = {
  args: { memberships: [ruleExact], user: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show how Engineering Staff was granted' }),
    );
    await expect(canvas.getByText('user.department == "Engineering"')).toBeInTheDocument();
  },
};

/**
 * The row for a just-added group plays a one-shot success flash, so the confirmation
 * lands on the group that changed rather than only in a banner above the fold.
 */
export const RecentlyAddedGroupFlash: Story = {
  args: { recentlyAddedGroupId: direct.group.id },
  parameters: { motion: 'on' },
};

/**
 * Every row carries a checkbox, backed by the panel-wide selection basket. Ticking one
 * here is the same basket entry as ticking that group on the Groups tab.
 */
export const Selectable: Story = {
  args: { memberships: [ruleExact, direct] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole('checkbox', { name: 'Select Engineering Staff' });
    await expect(box).not.toBeChecked();

    await userEvent.click(box);
    await expect(box).toBeChecked();
  },
};

/**
 * The 360px floor, where a verdict badge and a group name compete for one line — which
 * is why the labels are two words at most.
 */
export const Compact: Story = {
  args: { memberships: everyVerdict, currentGroupId: ruleAmbiguous.group.id },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
