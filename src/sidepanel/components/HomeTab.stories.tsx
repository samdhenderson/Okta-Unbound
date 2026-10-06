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
import { PARSE_VERSIONS } from '../../shared/snapshot/parseVersions';
import { WORKING_SET_STORAGE_KEY } from '../../shared/storage/workingSetStore';
import type { EntitySearchApi } from '../hooks/useEntitySearchSources';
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
async function seedSnapshot({
  complete = true,
  walkedAt = Date.now(),
  apps = {},
}: {
  complete?: boolean;
  walkedAt?: number;
  /** `complete: false` leaves the apps walk unfinished, so an app id is a miss to ask Okta about. */
  apps?: { complete?: boolean };
} = {}): Promise<void> {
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
    lastFullWalkAt: complete ? walkedAt : null,
    ...(complete ? { parseVersion: PARSE_VERSIONS.groups } : {}),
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
    lastFullWalkAt: complete ? walkedAt : null,
    ...(complete ? { parseVersion: PARSE_VERSIONS.rules } : {}),
    itemCount: sampleRules.length,
  });
  // Apps are seeded complete unless a story says otherwise: the incomplete-groups
  // story is about one interrupted collection, and leaving a second one unwalked
  // would muddy what it is showing.
  const appsComplete = apps.complete ?? true;
  await orgSnapshotStore.patchMeta('apps', ORIGIN, {
    complete: appsComplete,
    lastFullWalkAt: appsComplete ? Date.now() : null,
    ...(appsComplete ? { parseVersion: PARSE_VERSIONS.apps } : {}),
    itemCount: sampleApps.length,
  });
}

/** The five operations Home can reach for, as spies the stories assert against. */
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
    getAppById: fn(
      async (_id: string): Promise<Awaited<ReturnType<EntitySearchApi['getAppById']>>> => ({
        kind: 'missing',
      }),
    ).mockName('getAppById'),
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
          'The side panel’s first tab: Search, the concierge, Ask and Pinned. Home has no ' +
          '`PageHeader` — one could only say "Home".\n\n' +
          'Most stories below are about cost, which is the part a screenshot cannot show: ' +
          'each asserts the number of Okta requests its interaction spends. An id ' +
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
    // mounted once there and read by both Home and the launchpad (`I-033`), so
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
    // A returning reader: the greeting has played and the invitation is
    // answered, so these stories show Home at rest.
    firstRun: {
      greeting: 'played',
      invite: 'answered',
      markPlayed: fn(),
      dismissInvite: fn(),
      openGuide: fn(),
      browseGuide: fn(),
      replay: fn(),
    },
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

const APP_ID = '0oaFAKE0000000000009';

/** An app id against an unfinished apps walk, and a session that ended: Home says so, after one read. */
export const AppIdSessionExpired: Story = {
  beforeEach: async () => {
    await seedSnapshot({ apps: { complete: false } });
    ops.getAppById.mockResolvedValue({ kind: 'session-expired' });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(field(canvasElement), `${APP_ID}{Enter}`);

    await expect(
      await canvas.findByText('Your Okta session has expired. Sign in again on the Okta tab.'),
    ).toBeInTheDocument();
    await expect(ops.getAppById).toHaveBeenCalledTimes(1);
  },
};

/** The same lookup when Okta did not answer it: Home says the lookup did not complete, never "no such app". */
export const AppIdLookupFailed: Story = {
  beforeEach: async () => {
    await seedSnapshot({ apps: { complete: false } });
    ops.getAppById.mockResolvedValue({ kind: 'failed', status: 500 });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(field(canvasElement), `${APP_ID}{Enter}`);

    await expect(
      await canvas.findByText('Could not look that app up. Try again.'),
    ).toBeInTheDocument();
    await expect(canvas.queryByText('Nothing matched')).not.toBeInTheDocument();
    await expect(ops.getAppById).toHaveBeenCalledTimes(1);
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

/** The transport {@link WithAPin} would answer a pin read through; it should see none. */
let pinTransport = fn();

/**
 * A pin: the Pinned list names it in one row that opens it, and spends nothing
 * on it — the pin's facts live on its own page, not on Home.
 */
export const WithAPin: Story = {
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
            recent: [],
          },
        },
      },
    });
    pinTransport = fn(async (endpoint: string) =>
      endpoint === `/api/v1/groups/${ENG_ID}?expand=stats`
        ? {
            success: true,
            status: 200,
            data: {
              id: ENG_ID,
              type: 'OKTA_GROUP',
              profile: { name: 'Engineering' },
              _embedded: { stats: { usersCount: 1284 } },
            },
          }
        : { success: true, status: 200, data: [] },
    ).mockName('makeApiRequest');
    useOktaApi.mockReturnValue(makeUseOktaApiValue({ ...ops, makeApiRequest: pinTransport }));
  },
  play: async ({ canvasElement }) => {
    const pinned = within(await within(canvasElement).findByRole('region', { name: 'Pinned' }));
    await expect(pinned.getByRole('button', { name: 'Open Engineering' })).toBeInTheDocument();
    await expect(pinned.getByRole('button', { name: 'Unpin Engineering' })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const pinReads = pinTransport.mock.calls.filter(([endpoint]) =>
      String(endpoint).startsWith(`/api/v1/groups/${ENG_ID}`),
    );
    await expect(pinReads).toHaveLength(0);
  },
};

/** Nothing pinned: the section does not exist until something is. */
export const NothingPinned: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('region', { name: 'Ask' })).toBeInTheDocument();
    await expect(canvas.queryByRole('region', { name: 'Pinned' })).not.toBeInTheDocument();
  },
};

/** Count the `syncSnapshot` messages a story sends. */
const countSyncs = async () => {
  setSyncSnapshotResponder(async () => {
    syncRequests += 1;
    return { success: true };
  });
  syncRequests = 0;
};

/** A snapshot walked minutes ago: a visit to Home tops nothing up. */
export const AFreshSnapshotCostsNothing: Story = {
  beforeEach: countSyncs,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('region', { name: 'Ask' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect(syncRequests).toBe(0);
  },
};

/** A snapshot walked two hours ago: Home asks for one cheap top-up, once. */
export const AStaleSnapshotIsToppedUpOnce: Story = {
  beforeEach: async () => {
    await seedSnapshot({ walkedAt: Date.now() - 2 * 60 * 60 * 1000 });
    await countSyncs();
  },
  play: async () => {
    await waitFor(() => expect(syncRequests).toBe(1));
  },
};

/**
 * On a group's page the concierge names it, with its member count once read,
 * and its Pin card pins it — the Pinned section appears holding it.
 */
export const ConciergeOnAGroup: Story = {
  args: { tabEntity: { kind: 'group', id: ENG_ID, label: 'Engineering' } },
  beforeEach: () => {
    pinTransport = fn(async (endpoint: string) =>
      endpoint === `/api/v1/groups/${ENG_ID}?expand=stats`
        ? {
            success: true,
            status: 200,
            data: {
              id: ENG_ID,
              type: 'OKTA_GROUP',
              profile: { name: 'Engineering' },
              _embedded: { stats: { usersCount: 1284 } },
            },
          }
        : { success: true, status: 200, data: [] },
    ).mockName('makeApiRequest');
    useOktaApi.mockReturnValue(makeUseOktaApiValue({ ...ops, makeApiRequest: pinTransport }));
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const welcome = within(await canvas.findByRole('region', { name: 'Welcome' }));
    await expect(
      await welcome.findByText(
        'You’re on Engineering, a group of 1,284 members. What would you like to know?',
        { ignore: '[aria-hidden="true"], script, style' },
      ),
    ).toBeInTheDocument();
    await userEvent.click(welcome.getByRole('button', { name: 'Pin Engineering' }));
    const pinned = within(await canvas.findByRole('region', { name: 'Pinned' }));
    await expect(pinned.getByRole('button', { name: 'Open Engineering' })).toBeInTheDocument();
    await expect(welcome.queryByRole('button', { name: 'Pin Engineering' })).toBeNull();
  },
};

/**
 * The concierge's cards are an opening offer: once the reader works the Ask card
 * on this page, they step aside and the greeting stands alone above it.
 */
export const ConciergeStepsAside: Story = {
  args: { tabEntity: { kind: 'group', id: ENG_ID, label: 'Engineering' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const welcome = within(await canvas.findByRole('region', { name: 'Welcome' }));
    await welcome.findByRole('list', { name: 'Suggested questions' });
    const ask = within(canvas.getByRole('region', { name: 'Ask' }));
    await userEvent.click(ask.getByRole('radio', { name: 'Compare' }));
    await waitFor(() =>
      expect(welcome.queryByRole('list', { name: 'Suggested questions' })).toBeNull(),
    );
  },
};

/**
 * The bands arrive as one cascade. `data-stagger-reveal="on"` appears only once
 * the `IntersectionObserver` exists, so the attribute is proof the hook engaged.
 */
export const CardStackCascades: Story = {
  play: async ({ canvasElement }) => {
    const stack = await within(canvasElement).findByTestId('home-card-stack');
    await waitFor(() => expect(stack).toHaveAttribute('data-stagger-reveal', 'on'));
  },
};
