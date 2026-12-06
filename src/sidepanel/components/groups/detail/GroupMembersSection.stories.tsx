import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupMembersSection from './GroupMembersSection';
import type { MembershipRule, OktaUser } from '../../../../shared/types';
import {
  summarizeMemberSources,
  type GroupIdentity,
} from '../../../../shared/membership/groupSource';
import { buildMemberSourceIndex } from '../../../../shared/membership/memberSourceIndex';

/** Obviously-fake members — no real org data ever ships in a story. */
const makeUser = (
  id: string,
  firstName: string,
  lastName: string,
  department?: string,
): OktaUser => ({
  id,
  status: 'ACTIVE',
  profile: {
    login: `${firstName.toLowerCase()}@example.com`,
    email: `${firstName.toLowerCase()}@example.com`,
    firstName,
    lastName,
    ...(department ? { department } : {}),
  },
});

const members: OktaUser[] = [
  makeUser('00uFAKE1', 'Ada', 'Lovelace'),
  makeUser('00uFAKE2', 'Grace', 'Hopper'),
  makeUser('00uFAKE3', 'Katherine', 'Johnson'),
];

/*
  A roster with a real mix of sources, classified by the real classifier rather
  than a hand-written index — so the meter, the pills and the counts in this story
  can only agree with each other if the production path agrees with itself.
*/
const identity: GroupIdentity = { id: '00gFAKE1', name: 'Engineering', type: 'OKTA_GROUP' };

const rules: MembershipRule[] = [
  {
    id: '0prFAKE1',
    name: 'Engineering department',
    status: 'ACTIVE',
    conditionExpression: 'user.department == "Engineering"',
    actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } },
  },
  {
    id: '0prFAKE2',
    name: 'Platform department',
    status: 'ACTIVE',
    conditionExpression: 'user.department == "Platform"',
    actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } },
  },
];

const mixedMembers: OktaUser[] = [
  makeUser('00uFAKE1', 'Ada', 'Lovelace', 'Engineering'),
  makeUser('00uFAKE2', 'Grace', 'Hopper', 'Engineering'),
  makeUser('00uFAKE3', 'Katherine', 'Johnson', 'Engineering'),
  makeUser('00uFAKE4', 'Annie', 'Easley', 'Platform'),
  makeUser('00uFAKE5', 'Mary', 'Jackson', 'Support'),
  makeUser('00uFAKE6', 'Dorothy', 'Vaughan'),
];

const mixedBreakdown = summarizeMemberSources(identity, mixedMembers, rules);
const mixedIndex = buildMemberSourceIndex(identity, mixedMembers, rules);

const meta = {
  title: 'Components/App screens/Groups/GroupMembersSection',
  component: GroupMembersSection,
  tags: ['autodocs'],
  parameters: {
    // The roster's own outline starts at `<h3>` with no page heading above it
    // in isolation — the pane that mounts this supplies the surrounding levels.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          "The Group Detail view's roster: who is in the group, why, and — per row — a " +
          'confirm-gated remove. Before the shared member analysis has run it shows a gated ' +
          'prompt, never an empty list: an empty list would read as "this group has no ' +
          'members," a different fact.\n\n' +
          'The roster itself is `MemberExplorer`. What stays here is the part the explorer must ' +
          'not learn: the `SourceStatus` gate, the read-only reason for an `APP_GROUP`/`BUILT_IN` ' +
          'group, and the remove confirmation. Pass `breakdown` **and** `memberSourceIndex` to ' +
          'get the membership-source meter whose segments double as filters.',
      },
    },
  },
  argTypes: {
    groupType: { description: 'Determines whether the per-row remove control renders at all.' },
    memberCount: { description: "The group's member count, used for the pre-load cost estimate." },
    members: { description: 'The roster, once the shared member analysis has populated it.' },
    status: {
      description: "Status of the shared member-source analysis ('idle'/'loading'/'done'/'error').",
    },
  },
  args: {
    groupType: 'OKTA_GROUP',
    memberCount: 3,
    members: null,
    status: 'idle',
    failure: null,
    onAnalyze: fn(),
    canAnalyze: true,
    breakdown: null,
    memberSourceIndex: null,
    mfaResults: null,
    scanStatus: 'idle',
    onRunScan: fn(),
    onRequestConfirm: fn(),
    onCancelConfirm: fn(),
    removeTarget: null,
    onRequestRemove: fn(),
    onCancelRemove: fn(),
    onConfirmRemove: fn(),
    removeStatus: 'idle',
    removeFailure: null,
  },
} satisfies Meta<typeof GroupMembersSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Not loaded yet: the gate states what loading costs. `GroupDetailView` auto-loads any
 * group at or under 1,000 members, so `idle` only persists for a larger group or a
 * disconnected Okta tab.
 */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Load members' }));
    await expect(args.onAnalyze).toHaveBeenCalledTimes(1);
  },
};

/** Loading the roster (or waiting on the shared analysis). */
export const Loading: Story = { args: { status: 'loading' } };

/**
 * The walk's first page has landed and the rest are still loading: those rows
 * paint at once, as a plain list with no remove control, and the count row says
 * how many of the group's members have loaded. No source meter and no facets —
 * those wait for the whole roster.
 */
export const Streaming: Story = {
  args: {
    status: 'loading',
    memberCount: 450,
    provisional: { kind: 'streaming', members },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/loaded 3 of 450/)).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
  },
};

/**
 * A revisit whose roster has passed its TTL: that roster paints at once — no
 * skeleton — and its count row says when it was read and that it is refreshing.
 * No meter, facets or remove until the fresh walk lands.
 */
export const RefreshingStale: Story = {
  args: {
    status: 'loading',
    provisional: { kind: 'stale', members, readAt: Date.UTC(2026, 0, 5, 15, 42) },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/as read at .*, refreshing/)).toHaveAttribute(
      'aria-live',
      'polite',
    );
    await expect(canvas.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
  },
};

/** The underlying member-source read failed; offers a retry. */
export const ErrorState: Story = {
  args: { status: 'error', failure: { code: 'rate-limited' } },
};

/** An empty group: nothing to add or remove, and no gate on offer. */
export const Empty: Story = { args: { memberCount: 0 } };

/**
 * Okta sent no `_embedded.stats`, so the count is unread: the gate states no
 * figure, never says the group is empty, and still offers the load.
 */
export const CountUnread: Story = { args: { memberCount: null } };

/** Loaded: the roster with per-member remove. */
export const Loaded: Story = { args: { status: 'done', members } };

/** A remove is armed: the confirm modal is open, and cancelling is the way back. */
export const RemoveConfirm: Story = {
  args: { status: 'done', members, removeTarget: members[0] },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await expect(await canvas.findByRole('dialog')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(args.onCancelRemove).toHaveBeenCalledTimes(1);
  },
};

/** An app-imported group: read-only, with the one-line reason why. */
export const AppGroupReadOnly: Story = {
  args: { groupType: 'APP_GROUP', status: 'done', members },
};

/** A built-in Okta group (e.g. Everyone): read-only, with the one-line reason why. */
export const BuiltInReadOnly: Story = {
  args: { groupType: 'BUILT_IN', status: 'done', members },
};

/**
 * The membership-source meter, with the same split offered as filters. Three members
 * match the Engineering rule, one matches Platform, and two match nothing. The bar is
 * never the click target — the pills beside it are.
 */
export const WithSourceMeter: Story = {
  args: {
    status: 'done',
    members: mixedMembers,
    memberCount: mixedMembers.length,
    breakdown: mixedBreakdown,
    memberSourceIndex: mixedIndex,
  },
};
