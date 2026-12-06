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
const GRACE_ID = '00uFAKE0000000000002';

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

/** Every destination the shell registers, as spies. */
const HANDLERS = {
  group: fn(),
  user: fn(),
  app: fn(),
  rule: fn(),
  policy: fn(),
  ruleDraft: fn(),
};

/** How many `syncSnapshot` messages the panel sent during a story. */
let syncRequests = 0;

/** The jump field's label, which a screen reader would use to find it. */
const FIELD_LABEL = 'Search groups and users by name or email, or paste an id';

/** The jump field, by its label. */
const field = (canvasElement: HTMLElement) => within(canvasElement).getByLabelText(FIELD_LABEL);

/** Spine's tablist. */
const kinds = (canvasElement: HTMLElement) =>
  within(canvasElement).findByRole('tablist', { name: 'Tasks by kind' });

/** The Okta tab's group, read through the scheduler-routed transport on Use here. */
const groupRead = () =>
  fn(async (endpoint: string) =>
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

const meta = {
  title: 'Components/App screens/Home/HomeTab',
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
          'The side panel’s first tab: the search, Spine (the kinds down the left edge, ' +
          'their tasks in the body, the Okta tab’s chip in its foot), the contract line, ' +
          'Pinned and the help row. Home has no `PageHeader` — one could only say "Home" — ' +
          'and carries a visually hidden `h1`.\n\n' +
          'Most stories below are about cost, which is the part a screenshot cannot show: ' +
          'each asserts the number of Okta requests its interaction spends. An id ' +
          'already in the local org snapshot resolves at zero, a user id costs one because ' +
          'user records are deliberately kept out of local storage, an incomplete ' +
          'snapshot spends one rather than reporting an absence it cannot support, and the ' +
          'Okta tab’s group is read only when the reader says Use here.',
      },
    },
  },
  decorators: [
    // Home builds its searchers and its rows from `canNavigateTo`, so with no
    // provider it can reach nothing, searches nothing and lists no row. The real
    // app registers every kind and the seeded rule builder.
    //
    // `OrgEntityIndexProvider` stands in for the shell: the snapshot index is
    // mounted once there and read by both Home and the launchpad, so
    // a story renders it with the same arguments `App` passes — including
    // `enabled`, which is what decides whether this tab spends a sync.
    (Story, { args }) => (
      <NavigationProvider handlers={HANDLERS}>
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
    // A returning reader: the invitation is answered, so these stories show Home at rest.
    firstRun: {
      invite: 'answered',
      dismissInvite: fn(),
      openGuide: fn(),
      browseGuide: fn(),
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

/**
 * Resting state, the Okta tab on a page with no entity: one empty field whose
 * placeholder names both halves of Home, Spine on Users with no chip, the
 * contract line, and a hidden heading.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(field(canvasElement)).toHaveValue('');
    await expect(field(canvasElement)).toHaveAttribute(
      'placeholder',
      'Search by name, email or id, or choose a task below',
    );
    await expect(canvas.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    await expect(await kinds(canvasElement)).toHaveAccessibleDescription(
      'Each task leads to the page or check that answers it. Nothing changes in Okta until you confirm there.',
    );
    await expect(canvas.getByRole('tabpanel', { name: 'Users' })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /Okta tab is on/ })).toBeNull();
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

    await expect(await canvas.findByText('Waits for sign-in.')).toBeInTheDocument();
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

    await expect(await canvas.findByText('That id did not resolve.')).toBeInTheDocument();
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
    await expect(await kinds(canvasElement)).toBeInTheDocument();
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
    await kinds(canvasElement);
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

const ADA_TAB = { kind: 'user' as const, id: ADA_ID, label: 'Ada Lovelace' };
const ENG_TAB = { kind: 'group' as const, id: ENG_ID, label: 'Engineering' };

/** The transport a story watches for Home's one pull-in read. */
let transport = fn();

/** Watch the transport, answering the Okta tab's group read. */
const watchReads = () => {
  transport = groupRead();
  useOktaApi.mockReturnValue(makeUseOktaApiValue({ ...ops, makeApiRequest: transport }));
};

/** The reads of the Okta tab's group so far. */
const groupReads = () =>
  transport.mock.calls.filter(([endpoint]) =>
    String(endpoint).startsWith(`/api/v1/groups/${ENG_ID}`),
  );

/**
 * The Okta tab on a user: the foot's chip offers them, the rows stay generic,
 * and nothing has been read.
 */
export const OktaTabOnAUser: Story = {
  args: { tabEntity: ADA_TAB },
  beforeEach: watchReads,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = await canvas.findByRole('button', {
      name: 'Okta tab is on user Ada Lovelace. Show options',
    });
    await expect(chip).toHaveTextContent('Okta tab');
    await expect(canvas.getByRole('tabpanel', { name: 'Users' })).toHaveTextContent(
      'View group membership sources',
    );
    await expect(transport).not.toHaveBeenCalled();
  },
};

/** The chip's panel, open: who the Okta tab is on, and Use here. */
export const ChipPanelOpen: Story = {
  args: { tabEntity: ADA_TAB },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = await canvas.findByRole('button', { name: /Okta tab is on user/ });
    await expect(chip).not.toHaveAttribute('aria-controls');
    await userEvent.click(chip);
    const dialog = canvas.getByRole('dialog', { name: 'Okta tab' });
    await expect(chip).toHaveAttribute('aria-controls', dialog.id);
    const panel = within(dialog);
    await expect(panel.getByText('User · example.okta.com')).toBeInTheDocument();
    await expect(panel.getByRole('button', { name: 'Use here' })).toHaveFocus();
  },
};

/** Use here on a user: every Users row takes the name, and nothing is read. */
export const UserInUse: Story = {
  args: { tabEntity: ADA_TAB },
  beforeEach: watchReads,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /Okta tab is on user/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Use here' }));
    const chip = canvas.getByRole('button', { name: /Subject in use: Ada Lovelace, user/ });
    await expect(chip).toHaveTextContent('Ada');
    await expect(chip).toHaveFocus();
    await expect(canvas.getByRole('tabpanel', { name: 'Users' })).toHaveTextContent(
      'View Ada Lovelace’s membership sources',
    );
    await expect(transport).not.toHaveBeenCalled();
  },
};

/** Ada in use, Groups chosen: only the row that involves a user takes her name, first. */
export const GroupsWithAUserInUse: Story = {
  args: { tabEntity: ADA_TAB },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /Okta tab is on user/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Use here' }));
    await userEvent.click(canvas.getByRole('tab', { name: 'Groups' }));
    const panel = within(canvas.getByRole('tabpanel', { name: 'Groups' }));
    await expect(panel.getByText('With Ada Lovelace')).toBeInTheDocument();
    await expect(panel.getAllByRole('button')[0]).toHaveTextContent(
      'Check Ada Lovelace’s membership in a group',
    );
    // Switching kinds never releases the subject.
    await expect(canvas.getByRole('button', { name: /Subject in use: Ada/ })).toBeInTheDocument();
  },
};

/**
 * The Okta tab on a group: nothing is read until Use here, which reads its member
 * count once, selects Groups, and lets every roster row state its exact cost.
 */
export const GroupInUse: Story = {
  args: { tabEntity: ENG_TAB },
  beforeEach: watchReads,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /Okta tab is on group/ }));
    await expect(groupReads()).toHaveLength(0);
    await userEvent.click(canvas.getByRole('button', { name: 'Use here' }));
    const panel = within(canvas.getByRole('tabpanel', { name: 'Groups' }));
    await expect(
      await panel.findByText('1,284 members: waits for Load members.'),
    ).toBeInTheDocument();
    await expect(
      panel.getByText('Reading its roster of 1,284 members takes 7 requests.'),
    ).toBeInTheDocument();
    await expect(groupReads()).toHaveLength(1);
  },
};

/**
 * No Okta tab: no search, the kinds still switch, every row is plain text, and
 * there is no chip.
 */
export const NoOktaTab: Story = {
  args: { targetTabId: null, oktaOrigin: null, tabEntity: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByLabelText(FIELD_LABEL)).toBeNull();
    const panel = canvas.getByRole('tabpanel', { name: 'Users' });
    await expect(within(panel).queryByRole('button')).toBeNull();
    await expect(canvas.queryByRole('button', { name: /Okta tab/ })).toBeNull();
    await expect(
      canvas.getByText(/once an Okta admin page is open in this window/),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('tab', { name: 'Apps' }));
    await expect(canvas.getByRole('tabpanel', { name: 'Apps' })).toHaveTextContent(
      'View who gets an app',
    );
  },
};

/** The Okta tab does not answer: no search, and the rows are plain text, as with no tab. */
export const OktaTabNotAnswering: Story = {
  args: { connection: 'error', tabEntity: ADA_TAB },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByLabelText(FIELD_LABEL)).toBeNull();
    await expect(within(canvas.getByRole('tabpanel')).queryByRole('button')).toBeNull();
    await expect(canvas.queryByRole('button', { name: /Okta tab is on/ })).toBeNull();
    await expect(await kinds(canvasElement)).toHaveAccessibleDescription(
      'Each task leads to the page or check that answers it, once the panel can reach your Okta session.',
    );
  },
};

/** First run: the invitation, reworded to say what Home is, above Spine. */
export const FirstRun: Story = {
  args: {
    tabEntity: ADA_TAB,
    firstRun: { invite: 'open', dismissInvite: fn(), openGuide: fn(), browseGuide: fn() },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const invite = within(canvas.getByRole('region', { name: 'User guide invitation' }));
    await expect(
      invite.getByText(
        'Home lists what the panel can do in your Okta org, by kind. The user guide walks through every section.',
      ),
    ).toBeInTheDocument();
    await userEvent.click(invite.getByRole('button', { name: 'Dismiss' }));
    await expect(args.firstRun.dismissInvite).toHaveBeenCalled();
  },
};

/**
 * A row with no subject to answer it opens its chooser under the row, offering
 * the pinned group; picking it goes where the row goes.
 */
export const ChooserOpen: Story = {
  beforeEach: async () => {
    setStorageSeed({
      [WORKING_SET_STORAGE_KEY]: {
        version: 1,
        origins: {
          [ORIGIN]: {
            pinned: [{ kind: 'group', id: ENG_ID, name: 'Engineering', lastSeenAt: Date.now() }],
            recent: [],
          },
        },
      },
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('tab', { name: 'Groups' }));
    const row = canvas.getByRole('button', { name: /View group members and sources/ });
    await userEvent.click(row);
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    const chooser = within(canvas.getByRole('dialog', { name: 'View group members and sources' }));
    await expect(chooser.getByRole('combobox', { name: 'Search groups' })).toHaveFocus();
    await expect(await chooser.findByRole('group', { name: 'Pinned' })).toHaveTextContent(
      'Engineering',
    );
    await expect(
      chooser.getByText(/Members loads a roster of up to 1,000 members on open/),
    ).toBeInTheDocument();
  },
};

/**
 * Compare from a row, with a user in use: the row opens a user chooser in place
 * of a question card, so the second user is picked the way every other row
 * picks, and the pick lands on the subject's page with Compare open.
 */
export const CompareFromARow: Story = {
  args: { tabEntity: ADA_TAB },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /Okta tab is on user/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Use here' }));
    const row = canvas.getByRole('button', { name: /Compare Ada Lovelace with another user/ });
    await userEvent.click(row);
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    const chooser = within(
      canvas.getByRole('dialog', { name: 'Compare Ada Lovelace with another user' }),
    );
    await expect(chooser.getByRole('combobox', { name: 'Search users' })).toHaveFocus();
    await expect(canvas.queryByRole('region', { name: 'Ask' })).toBeNull();
  },
};

/**
 * Compare two users with no subject in use: the row asks for the first user,
 * then — in place, under the same row — for the second, never offering the
 * first again; the second pick opens the comparison on the first user's page.
 */
export const CompareTwoUsersFromARow: Story = {
  beforeEach: async () => {
    setStorageSeed({
      [WORKING_SET_STORAGE_KEY]: {
        version: 1,
        origins: {
          [ORIGIN]: {
            pinned: [
              { kind: 'user', id: ADA_ID, name: 'Ada Lovelace', lastSeenAt: Date.now() },
              { kind: 'user', id: GRACE_ID, name: 'Grace Hopper', lastSeenAt: Date.now() },
            ],
            recent: [],
          },
        },
      },
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByRole('button', { name: /Compare two users/ });
    await userEvent.click(row);
    const first = within(canvas.getByRole('dialog', { name: 'Compare two users' }));
    await userEvent.click(await first.findByRole('option', { name: /Ada Lovelace/ }));

    const second = within(
      await canvas.findByRole('dialog', { name: 'Compare Ada Lovelace with another user' }),
    );
    await expect(second.getByRole('combobox', { name: 'Search users' })).toHaveFocus();
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(second.queryByRole('option', { name: /Ada Lovelace/ })).toBeNull();
    await userEvent.click(second.getByRole('option', { name: /Grace Hopper/ }));

    await expect(HANDLERS.user).toHaveBeenLastCalledWith(ADA_ID, { compareWith: GRACE_ID });
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};

/**
 * A long user name in use: the chip shows the first word, the labels stay one
 * line, and no row carries Start here: the name never gives up room to it.
 */
export const LongUserNameInUse: Story = {
  args: { tabEntity: { ...ADA_TAB, label: 'Bartholomew Featherstonehaugh-Smythe' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /Okta tab is on user/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Use here' }));
    await expect(
      canvas.getByRole('button', { name: /Subject in use: Bartholomew Featherstonehaugh-Smythe/ }),
    ).toHaveTextContent('Bartholomew');
  },
};

/** A long group name in use, the same way. */
export const LongGroupNameInUse: Story = {
  args: { tabEntity: { ...ENG_TAB, label: 'Engineering – Platform – EMEA Contractors' } },
  beforeEach: watchReads,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /Okta tab is on group/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Use here' }));
    await expect(
      await canvas.findByRole('button', {
        name: /View Engineering – Platform – EMEA Contractors’s members and sources/,
      }),
    ).toBeInTheDocument();
  },
};
