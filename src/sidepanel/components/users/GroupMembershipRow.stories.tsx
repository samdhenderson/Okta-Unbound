import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SelectModeScope from '../shared/SelectModeScope';
import GroupMembershipRow from './GroupMembershipRow';
import { NavigationProvider } from '../../contexts/NavigationContext';
import type { GroupMembership, MembershipRule, OktaUser } from '../../../shared/types';

const handlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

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

/** `exact` attribution: the listed rule provably matches. Verdict `Rule`. */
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

/** Two candidate rules and nothing to separate them. Verdict `Rule · 2`. */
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

/** No rule targets the group and every condition was evaluable. Verdict `Direct`. */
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

/** The application masters its own membership. Verdict `App`. */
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

/** A group name long enough to lose an argument with the badges beside it. */
const longName: GroupMembership = {
  ...ruleAmbiguous,
  group: {
    id: '00gFAKE00000000000008',
    type: 'OKTA_GROUP',
    profile: { name: 'EMEA Engineering — Platform Infrastructure On-Call Escalation' },
  },
};

/** The same ambiguous membership after Okta answered — the hedge is gone. */
const proven: GroupMembership = {
  ...ruleAmbiguous,
  provenance: {
    source: 'okta',
    rules: [{ id: '0prFAKErule00003', name: 'Reviewers — by title' }],
  },
};

/** One row of the Groups pane: one verdict, one source line, everything else disclosed. */
const meta = {
  title: 'Components/App screens/Users/GroupMembershipRow',
  component: GroupMembershipRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'One membership, reduced to two statements: a **verdict badge** (`Rule`, `Rule · n`, `Direct`, `App`, `Unresolved`, from `membershipVerdict`) and one **source line** worded by `shared/membership/sourceLine`. Everything past those two lives behind the disclosure — the full explanation, a card per attributed rule, any apps the group also grants, the **Ask Okta** proof action, and the Okta deep link.\n\n' +
          'The disclosure is closed by default and held `inert` while closed, which keeps the proof action — one API call per press — off a row nobody has opened. Expansion is owned by the pane, not the row, so filtering the list cannot close a row the reader opened.',
      },
    },
  },
  // The pane renders these inside one bordered card; this decorator supplies that
  // frame so the row is shown as it actually appears rather than on the page
  // background. `NavigationProvider` makes the rule chips in the disclosure real
  // links rather than their plain-text fallback.
  decorators: [
    (Story: () => React.ReactElement) => (
      <NavigationProvider handlers={handlers}>
        <div className="bg-canvas p-4">
          <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
            <Story />
          </div>
        </div>
      </NavigationProvider>
    ),
  ],
  args: {
    membership: ruleExact,
    user,
    isCurrentGroup: false,
    expanded: false,
    onToggle: fn(),
    oktaOrigin: 'https://example.okta.com',
    proofEnabled: false,
    onProve: fn(),
  },
  argTypes: {
    membership: { description: 'The membership this row is about, as the classifier produced it.' },
    user: {
      description:
        'The user it belongs to; each rule condition is explained clause by clause against them.',
    },
    isCurrentGroup: {
      description: 'Whether this is the group being browsed elsewhere in the panel.',
    },
    expanded: {
      description:
        'Whether the disclosure is open. Owned by the pane, so filtering cannot close a row.',
    },
    onToggle: { description: "Toggles this row's disclosure, by group id." },
    oktaOrigin: {
      description: 'Origin for the admin-console deep link; the link hides without it.',
    },
    flash: { description: 'One-shot success flash for a group that was just added this session.' },
    appNames: {
      description: 'Apps this group also grants; absent omits the line rather than claiming none.',
    },
    proofEnabled: {
      description: 'Whether the surface can prove a membership at all (a resolver was supplied).',
    },
    proofOutcome: {
      description: "Where this row's proof request has got to, or `undefined` before anyone asked.",
    },
    onProve: {
      description: 'Asks Okta about this one membership — one API call, from a press only.',
    },
    selected: {
      description:
        "Whether this group is in the selection basket; a ticked row paints ListRow's selected state.",
    },
    onToggleSelect: {
      description: 'Tick or untick this group. Omitted ⇒ no checkbox renders at all.',
    },
  },
} satisfies Meta<typeof GroupMembershipRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A rule-fed membership, collapsed: the name, the source line, and the badge. */
export const Default: Story = {};

// ---------------------------------------------------------------------------
// One story per verdict. Read the badges together: the label names the source,
// and an answer is `primary`/`success` where a deduction is `warning`.
// ---------------------------------------------------------------------------

/** `Rule` — a single rule provably matches this user. */
export const VerdictRule: Story = {};

/** `Rule · 2` — two candidates, none of them credited. The count is the candidate set. */
export const VerdictRuleAmbiguous: Story = {
  args: { membership: ruleAmbiguous },
};

/** `Direct` — no rule targets the group and every condition was evaluable. */
export const VerdictDirect: Story = {
  args: { membership: direct },
};

/** `Direct`, in `warning` — the classifier deduced the manual add rather than proving it. */
export const VerdictDirectDeduced: Story = {
  args: { membership: directDeduced },
};

/** `App` — the application masters the group, which is the whole explanation. */
export const VerdictAppMastered: Story = {
  args: { membership: appMastered },
};

/** `Unresolved` — never classified. Not "direct", and not a failure of the group. */
export const VerdictUnresolved: Story = {
  args: { membership: unresolved },
};

/** Okta's own answer, attached: a proven `Rule` on a membership that was `Rule · 2`. */
export const VerdictProven: Story = {
  args: { membership: proven },
};

// ---------------------------------------------------------------------------
// Disclosure
// ---------------------------------------------------------------------------

/** Closed, which is how every row starts — twelve open clause checklists is the state this avoids. */
export const Collapsed: Story = {
  args: { expanded: false },
};

/** Open: the caveat in full, the rule card with its clause-by-clause explanation, and the Okta link. */
export const Expanded: Story = {
  args: { expanded: true },
};

/** The group being browsed elsewhere in the panel: highlighted, and marked "On page". */
export const CurrentGroupHighlighted: Story = {
  args: { isCurrentGroup: true },
};

/** The one-shot success flash a just-added group plays, so the confirmation lands on the row that changed. */
export const RecentlyAddedFlash: Story = {
  args: { membership: direct, flash: true },
  parameters: { motion: 'on' },
};

// ---------------------------------------------------------------------------
// The link across to the Apps pane
// ---------------------------------------------------------------------------

/** `Also grants:` — the caller already knew the answer; this row never fetches it. */
export const WithAppGrants: Story = {
  args: { expanded: true, appNames: ['Salesforce', 'Figma'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Also grants:')).toBeInTheDocument();
  },
};

/** The same row with no `appNames`: the line is gone rather than claiming the group grants nothing. */
export const WithoutAppGrants: Story = {
  args: { expanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('Also grants:')).toBeNull();
  },
};

// ---------------------------------------------------------------------------
// The four proof states
// ---------------------------------------------------------------------------

/** No resolver was supplied, so the row offers no action it could not honour. */
export const ProofDisabled: Story = {
  args: { membership: ruleAmbiguous, expanded: true, proofEnabled: false },
};

/** The action, before anyone has spent the request. One call, from this press only. */
export const ProofIdle: Story = {
  args: { membership: ruleAmbiguous, expanded: true, proofEnabled: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Ask Okta' }));
    await expect(args.onProve).toHaveBeenCalledWith(ruleAmbiguous);
  },
};

/** In flight. The button carries its own spinner rather than blanking the row. */
export const ProofPending: Story = {
  args: {
    membership: ruleAmbiguous,
    expanded: true,
    proofEnabled: true,
    proofOutcome: { status: 'pending' },
  },
};

/** Okta answered and named the rule — stated as a fact, in the same vocabulary as the row. */
export const ProofResolved: Story = {
  args: {
    membership: ruleAmbiguous,
    expanded: true,
    proofEnabled: true,
    proofOutcome: { status: 'proven', membership: proven },
  },
};

/** Okta was asked and said nothing, so the row's classification stands and the action can be pressed again. */
export const ProofUnanswered: Story = {
  args: {
    membership: ruleAmbiguous,
    expanded: true,
    proofEnabled: true,
    proofOutcome: { status: 'unanswered' },
  },
};

/** The disclosure opening, driven from the chevron the way a reader opens it. */
export const OpeningTheDisclosure: Story = {
  args: { expanded: false },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', {
      name: 'Show how Engineering Staff was granted',
    });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    await expect(args.onToggle).toHaveBeenCalledWith(ruleExact.group.id);
  },
};

/**
 * Expansion wired to real state, the way the pane owns it — so the row actually opens
 * and closes here rather than only reporting the press.
 */
const ExpandableRow = (props: React.ComponentProps<typeof GroupMembershipRow>) => {
  const [expanded, setExpanded] = React.useState(false);
  return (
    <GroupMembershipRow
      {...props}
      expanded={expanded}
      onToggle={() => setExpanded((open) => !open)}
    />
  );
};

/** Operate the disclosure end to end: open it, read the explanation, fold it back. */
export const DisclosureRoundTrip: Story = {
  render: (args) => <ExpandableRow {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = canvas.getByRole('button', { name: 'Show how Engineering Staff was granted' });
    await userEvent.click(open);

    const close = await canvas.findByRole('button', {
      name: 'Hide how Engineering Staff was granted',
    });
    await expect(close).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(close);
    await expect(
      await canvas.findByRole('button', { name: 'Show how Engineering Staff was granted' }),
    ).toHaveAttribute('aria-expanded', 'false');
  },
};

/** The 360px floor, where the name, the verdict and the "On page" badge share one line. */
export const Compact: Story = {
  args: { membership: ruleAmbiguous, isCurrentGroup: true },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/**
 * The worst case for the name line: a long group name, both badges, and the narrow floor.
 * The badges wrap under the name, and the name's `title` keeps the full text reachable.
 */
export const LongGroupName: Story = {
  args: { membership: longName, isCurrentGroup: true },
  parameters: { viewport: { value: 'sidepanelCompact' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = canvas.getByText(longName.group.profile.name);
    await expect(name).toBeInTheDocument();
    await expect(name).toHaveAttribute('title', longName.group.profile.name);
    await expect(canvas.getByText('Rule · 2')).toBeInTheDocument();
    await expect(canvas.getByText('On page')).toBeInTheDocument();
  },
};

/**
 * The checkbox costs this row nothing: it has never been its own click target,
 * so a box beside the chevron is purely additive. The name says which group
 * (`Select Engineering Staff`).
 */
export const Selectable: Story = {
  // Rows are ticked in their list's Select mode; this pins that mode on.
  decorators: [
    (Story) => (
      <SelectModeScope mode={{ active: true, exit: () => undefined }}>
        <Story />
      </SelectModeScope>
    ),
  ],
  args: { onToggleSelect: fn() },
  play: async ({ args, canvas }) => {
    const box = canvas.getByRole('checkbox', { name: 'Select Engineering Staff' });
    await expect(box).not.toBeChecked();

    await userEvent.click(box);
    await expect(args.onToggleSelect).toHaveBeenCalledWith(ruleExact.group.id);
  },
};

/**
 * Ticked, at rest. The selection mark stays drawn outside Select mode — or a
 * pick would vanish while scrolling — and the row
 * takes `ListRow`'s `selected` state.
 */
export const Selected: Story = {
  args: { onToggleSelect: fn(), selected: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('checkbox', { name: 'Select Engineering Staff' })).toBeChecked();
  },
};
