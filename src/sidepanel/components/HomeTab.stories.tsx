import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import HomeTab from './HomeTab';
import { NavigationProvider } from '../contexts/NavigationContext';
import { OrgEntityIndexProvider } from '../contexts/OrgEntityIndexContext';
import { useOktaApi, makeUseOktaApiValue } from '../../../.storybook/mocks/useOktaApi.mock';
import {
  resetSyncSnapshotResponder,
  resetStorageSeed,
  setStorageSeed,
  setSyncSnapshotResponder,
} from '../../../.storybook/mocks/chrome';
import { orgSnapshotStore } from '../../shared/snapshot/orgSnapshotStore';
import { WORKING_SET_STORAGE_KEY } from '../../shared/storage/workingSetStore';
import type { RawOktaGroup } from './groups/groupSummary';
import type { OktaAppListItem } from '../../shared/schemas/okta';
import type { OktaGroupRule } from '../../shared/types';

/** The org these stories render against; the snapshot is scoped by origin. */
const ORIGIN = 'https://example.okta.com';

const ENG_ID = '00gFAKE0000000000001';
const ADA_ID = '00uFAKE0000000000001';

const sampleGroups = [
  {
    id: ENG_ID,
    type: 'OKTA_GROUP',
    profile: { name: 'Engineering', description: 'All engineers' },
  },
  {
    id: '00gFAKE0000000000002',
    type: 'OKTA_GROUP',
    profile: { name: 'Engineering — On-call' },
  },
] as RawOktaGroup[];

const sampleRules = [
  {
    id: '0prFAKE0000000000001',
    name: 'Eng — All ICs',
    status: 'INACTIVE',
    type: 'group_rule',
    created: '2026-01-04T09:00:00.000Z',
    lastUpdated: '2026-05-11T09:00:00.000Z',
  },
] as OktaGroupRule[];

const sampleApps = [
  { id: '0oaFAKE0000000000001', name: 'salesforce', label: 'Salesforce', status: 'ACTIVE' },
] as OktaAppListItem[];

/**
 * Put rows in the org snapshot the way a completed background walk would. `complete` is
 * the knob: it separates "this org has no such group" from "this snapshot cannot say".
 */
async function seedSnapshot({ complete = true }: { complete?: boolean } = {}): Promise<void> {
  await orgSnapshotStore.clearOrigin(ORIGIN);
  await orgSnapshotStore.upsertMany(
    'groups',
    ORIGIN,
    sampleGroups.map((entity) => ({ id: entity.id, entity })),
    Date.now(),
  );
  await orgSnapshotStore.upsertMany(
    'rules',
    ORIGIN,
    sampleRules.map((entity) => ({ id: entity.id, entity })),
    Date.now(),
  );
  await orgSnapshotStore.patchMeta('groups', ORIGIN, {
    complete,
    lastFullWalkAt: complete ? Date.now() : null,
    itemCount: sampleGroups.length,
  });
  await orgSnapshotStore.upsertMany(
    'apps',
    ORIGIN,
    sampleApps.map((entity) => ({ id: entity.id, entity })),
    Date.now(),
  );
  await orgSnapshotStore.patchMeta('rules', ORIGIN, {
    complete,
    lastFullWalkAt: complete ? Date.now() : null,
    itemCount: sampleRules.length,
  });
  // Apps are seeded complete even in the incomplete case: that story is about
  // one interrupted collection, and leaving a second one unwalked would make
  // the org snapshot card top up and muddy what the story is showing.
  await orgSnapshotStore.patchMeta('apps', ORIGIN, {
    complete: true,
    lastFullWalkAt: Date.now(),
    itemCount: sampleApps.length,
  });
}

/** The four operations Home can reach for, as spies the stories assert against. */
function makeOps() {
  return {
    searchGroups: fn(async (query: string) =>
      query.toLowerCase().startsWith('eng')
        ? [{ id: ENG_ID, name: 'Engineering', description: 'All engineers' }]
        : [],
    ).mockName('searchGroups'),
    searchUsers: fn(async () => [
      {
        id: ADA_ID,
        firstName: 'Ada',
        lastName: 'Lovelace',
        login: 'ada@example.com',
        email: 'ada@example.com',
      },
    ]).mockName('searchUsers'),
    getGroupById: fn(async (id: string) => ({
      id,
      name: 'Engineering',
      description: 'All engineers',
    })).mockName('getGroupById'),
    getUserById: fn(async (id: string) => ({
      id,
      firstName: 'Ada',
      lastName: 'Lovelace',
      login: 'ada@example.com',
      email: 'ada@example.com',
    })).mockName('getUserById'),
  };
}

let ops = makeOps();

/** How many `syncSnapshot` messages the panel sent during a story. */
let syncRequests = 0;

/** The jump field, by the label a screen reader would use to find it. */
const field = (canvasElement: HTMLElement) =>
  within(canvasElement).getByLabelText('Search groups, apps, users, rules');

const meta = {
  title: 'Home/HomeTab',
  component: HomeTab,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    // heading-order disabled: the "nothing matched" `EmptyState` renders an `h3`
    // with no surrounding page heading, which axe reads as a skipped level.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          'The side panel’s first tab. The reader says what they want, and every fact ' +
          'either arrives free, arrives in one list request, or is a button. Home has no ' +
          '`PageHeader` — one could only say "Home" — so the jump bar is the first thing in ' +
          'the scroller.\n\n' +
          'The stories below are about that cost rule, which is the part a screenshot cannot ' +
          'show: each asserts the number of Okta requests its interaction spends. An id ' +
          'already in the local org snapshot resolves at zero, a user id costs one because ' +
          'user records are deliberately kept out of local storage, and an incomplete ' +
          'snapshot spends one rather than reporting an absence it cannot support.',
      },
    },
  },
  decorators: [
    // Home builds its searchers from `canNavigateTo`, so with no provider it can
    // reach nothing and searches nothing. The real app registers group and user.
    //
    // `OrgEntityIndexProvider` stands in for the shell: the snapshot index is
    // mounted once there and read by both Home and the ⌘K palette (`I-033`), so
    // a story renders it with the same arguments `App` passes — including
    // `enabled`, which is what decides whether this tab spends a sync.
    (Story, { args }) => (
      <NavigationProvider handlers={{ group: fn(), user: fn() }}>
        <OrgEntityIndexProvider
          oktaOrigin={args.oktaOrigin ?? null}
          targetTabId={args.targetTabId}
          enabled={args.isActive}
        >
          <Story />
        </OrgEntityIndexProvider>
      </NavigationProvider>
    ),
  ],
  argTypes: {
    isActive: {
      description: 'Whether Home is the tab on screen. A hidden Home issues no traffic.',
    },
    targetTabId: { description: 'Chrome tab id of the connected Okta tab.' },
    oktaOrigin: { description: 'Okta org origin — scopes the snapshot and builds deep links.' },
  },
  args: {
    isActive: true,
    targetTabId: 1,
    oktaOrigin: ORIGIN,
    onOpenListView: fn(),
    onOpenTab: fn(),
    onScanGroupMfa: fn(),
  },
  beforeEach: async () => {
    resetSyncSnapshotResponder();
    resetStorageSeed();
    ops = makeOps();
    useOktaApi.mockReturnValue(makeUseOktaApiValue(ops));
    await seedSnapshot();
  },
} satisfies Meta<typeof HomeTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Resting state: one empty field, and the placeholder naming what it reaches. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(field(canvasElement)).toHaveValue('');
    await expect(field(canvasElement)).toHaveAttribute(
      'placeholder',
      'Search groups, apps, users, rules, etc.',
    );
  },
};

/** A pasted group id, resolved out of the local snapshot: `getGroupById` is never called. */
export const IdResolvesWithoutARequest: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(field(canvasElement), `${ENG_ID}{Enter}`);

    await expect(await canvas.findByText('Engineering')).toBeInTheDocument();
    await expect(canvas.getByText(/no request/)).toBeInTheDocument();
    await expect(ops.getGroupById).not.toHaveBeenCalled();
  },
};

/** A user id: kept out of local storage on purpose, so this one costs a read, and says so. */
export const UserIdCostsOneRequest: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(field(canvasElement), `${ADA_ID}{Enter}`);

    await expect(await canvas.findByText('Ada Lovelace')).toBeInTheDocument();
    await expect(canvas.getByText(/1 request/)).toBeInTheDocument();
    await expect(ops.getUserById).toHaveBeenCalledTimes(1);
  },
};

/** An id absent from a finished walk: the snapshot can deny it, at zero requests. */
export const AbsentIdCostsNothing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(field(canvasElement), '00gFAKE0000000000009{Enter}');

    await expect(await canvas.findByText('Nothing matched')).toBeInTheDocument();
    await expect(ops.getGroupById).not.toHaveBeenCalled();
  },
};

/** The same id against an interrupted walk: a miss means "not fetched yet", so Home asks. */
export const IncompleteSnapshotFallsThroughToOkta: Story = {
  beforeEach: async () => {
    await seedSnapshot({ complete: false });
  },
  play: async ({ canvasElement }) => {
    await userEvent.type(field(canvasElement), '00gFAKE0000000000009{Enter}');
    await waitFor(() => expect(ops.getGroupById).toHaveBeenCalledTimes(1));
  },
};

/** Typing a name: search holds until the third character, so a two-letter pause costs nothing. */
export const NameSearch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(field(canvasElement), 'eng');

    await expect(await canvas.findByText('Engineering')).toBeInTheDocument();
    await expect(await canvas.findByText('Ada Lovelace')).toBeInTheDocument();
    // The floor, stated as the absence it is: 'e' and 'en' passed through the
    // field on the way to 'eng' and neither bought a request.
    await expect(ops.searchGroups).not.toHaveBeenCalledWith('e');
    await expect(ops.searchGroups).not.toHaveBeenCalledWith('en');
  },
};

/** A well-formed id while still typing: every prefix matches nothing, so the bar waits. */
export const IdTypedNotYetSubmitted: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.type(field(canvasElement), ENG_ID);

    await expect(ops.searchGroups).not.toHaveBeenCalled();
    await expect(ops.getGroupById).not.toHaveBeenCalled();
  },
};

/** Home while another tab is on screen: the field renders, and the resolver is inert. */
export const Inactive: Story = {
  args: { isActive: false },
  play: async ({ canvasElement }) => {
    await userEvent.type(field(canvasElement), 'eng');
    await expect(ops.searchGroups).not.toHaveBeenCalled();
  },
};

/** What the reader pinned and last looked at: one press, and no request at all. */
export const WithWorkingSet: Story = {
  beforeEach: async () => {
    setStorageSeed({
      [WORKING_SET_STORAGE_KEY]: {
        version: 1,
        origins: {
          [ORIGIN]: {
            pinned: [
              {
                kind: 'group',
                id: ENG_ID,
                name: 'Engineering',
                lastPane: 'Members',
                lastSeenAt: Date.now(),
              },
            ],
            recent: [
              {
                kind: 'user',
                id: ADA_ID,
                name: 'Ada Lovelace',
                lastPane: 'Profile',
                lastSeenAt: Date.now() - 86_400_000,
              },
            ],
          },
        },
      },
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Engineering')).toBeInTheDocument();
    await expect(await canvas.findByText('Ada Lovelace')).toBeInTheDocument();
    // Pinned and recent are read from storage, not fetched.
    await expect(ops.getGroupById).not.toHaveBeenCalled();
    await expect(ops.getUserById).not.toHaveBeenCalled();
  },
};

/** Nothing remembered: `Pinned` holds its space and says how to fill it. */
export const ColdWorkingSet: Story = {
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/Nothing pinned yet/)).toBeInTheDocument();
  },
};

/** The org snapshot region: counts come from rows on disk, so no `syncSnapshot` is issued. */
export const OrgFiguresAreFree: Story = {
  beforeEach: async () => {
    setSyncSnapshotResponder(async () => {
      syncRequests += 1;
      return { success: true };
    });
    syncRequests = 0;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The findings and the totals caption both come out of rows already on
    // disk, so a warm org paints the whole card without issuing a request. The
    // row is the control now — `ListRow as="button"` — and it names its own
    // count, so this pins the figure as well as the row's existence.
    await expect(
      await canvas.findByRole('button', {
        name: 'Groups with no members that no rule fills — 2',
      }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole('button', { name: '2 groups' })).toBeInTheDocument();
    // And so does the report, off the same handles — no second mount, no second
    // sync ladder. Its presence in the same story is what pins that.
    await expect(await canvas.findByText('App access no rule maintains')).toBeInTheDocument();
    await waitFor(() => expect(syncRequests).toBe(0));
  },
};

/**
 * The four regions arrive as one cascade. `data-stagger-reveal="on"` appears only once
 * the `IntersectionObserver` exists, so the attribute is proof the hook engaged.
 */
export const CardStackCascades: Story = {
  play: async ({ canvasElement }) => {
    const stack = await within(canvasElement).findByTestId('home-card-stack');
    await waitFor(() => expect(stack).toHaveAttribute('data-stagger-reveal', 'on'));
  },
};
