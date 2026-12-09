/**
 * Unit tests for the READ-ONLY Applications tab.
 *
 * The `useOktaApi` facade is mocked (as `overview/GroupOverview.test.tsx` does) so
 * these assertions target AppsTab's own orchestration — the auto-load, the search
 * and status filtering (the status buckets sit behind the band's filter toggle),
 * the error banner, and the two empty states — rather than
 * the scheduler transport, which `useOktaApi/appOperations.test.ts` already covers.
 *
 * The inventory arrives from the background-owned org snapshot rather than from
 * `getAllApps`, so the seam these drive is the `syncSnapshot` message and the
 * IndexedDB store.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AppsTab from './AppsTab';
import { selectionStore } from '../selection/selectionStore';
import type { OktaAppListItem } from '../../shared/schemas/okta';
import { readActivityOf } from './entityActivity/entityActivity.fixtures';

const api = vi.hoisted(() => ({
  getAppAssignmentCounts: vi.fn(),
  listAppGroupAssignments: vi.fn(),
  getAppSigningKeys: vi.fn(),
  countAppAssignmentScopes: vi.fn(),
  readActivity: vi.fn(),
  prepareAssignmentScan: vi.fn(),
  scanAssignmentProfiles: vi.fn(),
  isLoading: false,
}));

vi.mock('../hooks/useOktaApi', () => ({
  useOktaApi: () => api,
}));

// jsdom has no IndexedDB and `fake-indexeddb` is not a dependency, so `idb` is
// faked with a Map, as `shared/snapshot/orgSnapshotStore.test.ts` does.
const { fakeDB, idbTables } = vi.hoisted(() => {
  const idbTables = new Map<string, Map<string, any>>();
  const keyOf = (key: unknown) => (Array.isArray(key) ? key.join('::') : String(key));
  const table = (name: string) => {
    if (!idbTables.has(name)) idbTables.set(name, new Map());
    return idbTables.get(name)!;
  };
  const fakeDB = {
    get: async (name: string, key: unknown) => table(name).get(keyOf(key)),
    put: async () => {},
    delete: async () => {},
    getAllFromIndex: async (name: string, _i: string, origin: string) =>
      [...table(name).values()].filter((v) => v.origin === origin),
    getAllKeysFromIndex: async () => [],
    transaction: () => ({
      store: { put: async () => {}, delete: async () => {} },
      done: Promise.resolve(),
    }),
  };
  return { fakeDB, idbTables };
});

vi.mock('idb', () => ({ openDB: vi.fn(async () => fakeDB) }));

/** The org every render targets; the snapshot is scoped by origin. */
const ORIGIN = 'https://example.okta.com';

const sendMessage = vi.fn();

globalThis.chrome = {
  runtime: {
    sendMessage,
    onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  // The Activity rung's filters restore last used from here and listen for changes.
  storage: {
    local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn() },
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
  },
} as unknown as typeof chrome;

/** Write app rows into the snapshot, as a completed background walk would. */
function seedApps(apps: OktaAppListItem[], origin = ORIGIN) {
  const table = new Map<string, any>();
  for (const entity of apps) {
    table.set(`${origin}::${entity.id}`, { origin, id: entity.id, entity, syncedAt: 1 });
  }
  idbTables.set('apps', table);
  // Merged, not replaced: a test may have seeded the walk's other collections.
  const meta = idbTables.get('syncMeta') ?? new Map<string, any>();
  meta.set(`${origin}::apps`, {
    origin,
    collection: 'apps',
    complete: true,
    lastFullWalkAt: 1,
    lastDeltaAt: null,
    watermark: null,
    itemCount: apps.length,
    cursor: null,
    walkStartedAt: null,
    deltaSupported: null,
  });
  idbTables.set('syncMeta', meta);
}

/**
 * Write one more collection into the snapshot, complete, as the same whole-org
 * walk would. `appGroups` records are keyed `${appId}::${groupId}`.
 */
function seedCollection(
  collection: string,
  records: Array<{ id: string; entity: unknown }>,
  origin = ORIGIN,
) {
  const table = new Map<string, any>();
  for (const { id, entity } of records) {
    table.set(`${origin}::${id}`, { origin, id, entity, syncedAt: 1 });
  }
  idbTables.set(collection, table);
  const meta = idbTables.get('syncMeta') ?? new Map<string, any>();
  meta.set(`${origin}::${collection}`, {
    origin,
    collection,
    complete: true,
    lastFullWalkAt: 1,
    lastDeltaAt: null,
    watermark: null,
    itemCount: records.length,
    cursor: null,
    walkStartedAt: null,
    deltaSupported: null,
  });
  idbTables.set('syncMeta', meta);
}

/** The `syncSnapshot` messages the panel sent to the background. */
function syncCalls() {
  return sendMessage.mock.calls
    .map((call) => call[0])
    .filter((msg) => msg?.action === 'syncSnapshot');
}

const SAMPLE_APPS: OktaAppListItem[] = [
  {
    id: '0oaFAKE0001',
    name: 'salesforce',
    label: 'Salesforce',
    status: 'ACTIVE',
    signOnMode: 'SAML_2_0',
    created: '2026-01-15T00:00:00.000Z',
  },
  {
    id: '0oaFAKE0002',
    name: 'workday',
    label: 'Workday HR',
    status: 'INACTIVE',
    signOnMode: 'SAML_2_0',
    created: '2026-03-01T00:00:00.000Z',
  },
] as OktaAppListItem[];

beforeEach(() => {
  vi.clearAllMocks();
  idbTables.clear();
  // One side panel, one basket — and it is a module singleton, so a selection
  // made in one test is still banked in the next unless it is emptied here.
  selectionStore.clearAll();
  api.getAppAssignmentCounts.mockResolvedValue({ users: 12, groups: 3 });
  api.listAppGroupAssignments.mockResolvedValue({ outcome: 'read', value: [] });
  api.getAppSigningKeys.mockResolvedValue({ outcome: 'read', value: [] });
  api.countAppAssignmentScopes.mockResolvedValue({
    outcome: 'read',
    value: { people: 0, individual: 0 },
  });
  api.readActivity.mockImplementation(readActivityOf([]));
  // The background's default: a walk that succeeds and fills the store.
  sendMessage.mockImplementation(async (msg: { action?: string; origin?: string }) => {
    if (msg?.action !== 'syncSnapshot') return undefined;
    seedApps(SAMPLE_APPS, msg.origin);
    return { success: true };
  });
});

/** Resolve a never-settling promise on demand, to observe the loading state. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('AppsTab', () => {
  it('shows the loading state, then renders the loaded apps', async () => {
    const gate = deferred<{ success: boolean }>();
    sendMessage.mockReturnValue(gate.promise);

    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);

    expect(await screen.findByText('Loading applications from Okta...')).toBeInTheDocument();

    seedApps(SAMPLE_APPS);
    gate.resolve({ success: true });

    expect(await screen.findByText('Salesforce')).toBeInTheDocument();
    expect(screen.getByText('Workday HR')).toBeInTheDocument();
    expect(syncCalls()).toHaveLength(1);
  });

  it('keeps stored apps on screen while a sync is in flight', async () => {
    seedApps(SAMPLE_APPS);
    const gate = deferred<{ success: boolean }>();
    sendMessage.mockImplementation(async (msg: { action?: string }) =>
      msg?.action === 'syncSnapshot' ? gate.promise : undefined,
    );

    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);

    expect(await screen.findByText('Salesforce')).toBeInTheDocument();
    await waitFor(() => expect(syncCalls()).toHaveLength(1));
    // The sync answers only once the whole org has walked; the rows it already
    // has do not wait on that.
    expect(screen.queryByText('Loading applications from Okta...')).not.toBeInTheDocument();
    gate.resolve({ success: true });
  });

  it('filters the list by the search query', async () => {
    const user = userEvent.setup();
    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);

    expect(await screen.findByText('Salesforce')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search applications'), 'workday');

    await waitFor(() => expect(screen.queryByText('Salesforce')).not.toBeInTheDocument());
    expect(screen.getByText('Workday HR')).toBeInTheDocument();
  });

  it('filters the list by the status bucket', async () => {
    const user = userEvent.setup();
    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);

    expect(await screen.findByText('Salesforce')).toBeInTheDocument();

    // The buckets live in the disclosed filter panel, so the toggle beside the
    // search field opens it first. Same assertion, one press further in.
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const statusGroup = screen.getByRole('group', { name: 'Filter by status' });
    await user.click(within(statusGroup).getByRole('button', { name: 'Inactive' }));

    await waitFor(() => expect(screen.queryByText('Salesforce')).not.toBeInTheDocument());
    expect(screen.getByText('Workday HR')).toBeInTheDocument();
  });

  it('shows the no-matches empty state and clears the filters', async () => {
    const user = userEvent.setup();
    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);

    expect(await screen.findByText('Salesforce')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search applications'), 'nothing-matches-this');

    expect(await screen.findByText('No applications match your filters')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(await screen.findByText('Salesforce')).toBeInTheDocument();
  });

  it('shows the nothing-loaded empty state for an org with no apps', async () => {
    sendMessage.mockResolvedValue({ success: true });

    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);

    expect(await screen.findByText('No applications loaded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Load applications' })).toBeInTheDocument();
  });

  it('banners a load failure as a dismissible danger alert', async () => {
    const user = userEvent.setup();
    sendMessage.mockResolvedValue({
      success: false,
      error: 'Failed to fetch apps',
      outcomes: [{ collection: 'apps', status: 503 }],
    });

    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('The apps did not load.')).toBeInTheDocument();
    expect(within(alert).getByText('Okta returned a server error (503).')).toBeInTheDocument();
    // Okta's own text never reaches the banner.
    expect(within(alert).queryByText('Failed to fetch apps')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dismiss message' }));

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('does not load when no Okta tab is connected', async () => {
    render(<AppsTab targetTabId={null} oktaOrigin={ORIGIN} />);

    expect(await screen.findByText('No applications loaded')).toBeInTheDocument();
    expect(syncCalls()).toHaveLength(0);

    // Driven from the empty state's own load prompt, the rung's only remaining
    // load affordance: no tab, no request.
    await userEvent.setup().click(screen.getByRole('button', { name: 'Load applications' }));
    expect(syncCalls()).toHaveLength(0);
  });

  it('opens a deep-linked app on its detail rung, once', async () => {
    const onAppSelected = vi.fn();
    const { rerender } = render(
      <AppsTab
        targetTabId={1}
        oktaOrigin={ORIGIN}
        selectedAppId="0oaFAKE0002"
        onAppSelected={onAppSelected}
      />,
    );

    // The rung, not a filtered list: the header names the app and the detail
    // view is drawn, with the list's search box left as the reader set it.
    expect(await screen.findByTestId('app-detail-view')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Workday HR');
    expect(screen.queryByDisplayValue('Workday HR')).not.toBeInTheDocument();
    await waitFor(() => expect(onAppSelected).toHaveBeenCalledTimes(1));

    // One-shot: a re-render with the same id must not push the rung again.
    rerender(
      <AppsTab
        targetTabId={1}
        oktaOrigin={ORIGIN}
        selectedAppId="0oaFAKE0002"
        onAppSelected={onAppSelected}
      />,
    );
    expect(onAppSelected).toHaveBeenCalledTimes(1);
  });

  it('leaves the list alone when the deep-linked app is not in the inventory', async () => {
    // The inventory is the org snapshot, which may still be walking. Filtering
    // to empty would state an absence the snapshot cannot support.
    const onAppSelected = vi.fn();
    render(
      <AppsTab
        targetTabId={1}
        oktaOrigin={ORIGIN}
        selectedAppId="0oaFAKENOSUCH"
        onAppSelected={onAppSelected}
      />,
    );

    expect(await screen.findByText('Salesforce')).toBeInTheDocument();
    expect(screen.getByText('Workday HR')).toBeInTheDocument();
    await waitFor(() => expect(onAppSelected).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('app-detail-view')).not.toBeInTheDocument();
  });

  it('defers the auto-load while the tab is mounted but not the visible one', async () => {
    // App keeps every visited tab mounted and hides the inactive ones. Paging the
    // whole app inventory from a tab nobody is looking at is exactly the
    // background traffic that must not happen.
    const { rerender } = render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} isActive={false} />);

    await waitFor(() => expect(syncCalls()).toHaveLength(0));

    rerender(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} isActive />);
    expect(await screen.findByText('Salesforce')).toBeInTheDocument();
    expect(syncCalls()).toHaveLength(1);
  });
});

describe("AppsTab's selection controls", () => {
  /*
    Behavioural, and deliberately located by accessible name rather than by which
    box draws them: these pin what select-all *does* across the move of the
    controls onto the list panel's count row. Structure — which row they sit in,
    and what leads it — is asserted where that row is declared
    (`shared/ListCountRow.stories.tsx`).
  */
  const checkbox = (label: string) => screen.getByRole('checkbox', { name: `Select ${label}` });

  it('takes the filtered apps, not the whole inventory', async () => {
    const user = userEvent.setup();
    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);
    await screen.findByText('Salesforce');

    await user.type(screen.getByLabelText('Search applications'), 'workday');
    await waitFor(() => expect(screen.queryByText('Salesforce')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Select all shown' }));
    expect(checkbox('Workday HR')).toBeChecked();

    // Widening the filter shows what the narrowed select-all did *not* take.
    await user.clear(screen.getByLabelText('Search applications'));
    expect(await screen.findByText('Salesforce')).toBeInTheDocument();
    expect(checkbox('Workday HR')).toBeChecked();
    expect(checkbox('Salesforce')).not.toBeChecked();
  });

  it('disables select-all once it has nothing left to take, and deselect-all gives it back', async () => {
    const user = userEvent.setup();
    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);
    await screen.findByText('Salesforce');

    const selectAll = () => screen.getByRole('button', { name: 'Select all shown' });
    // Non-vacuity: it is live before the selection, so the disabled state below
    // is the boundary and not the control's resting state.
    expect(selectAll()).toBeEnabled();
    expect(selectAll()).not.toHaveAttribute('aria-disabled');
    expect(screen.queryByRole('button', { name: 'Deselect shown' })).not.toBeInTheDocument();

    await user.click(selectAll());
    expect(checkbox('Salesforce')).toBeChecked();
    expect(checkbox('Workday HR')).toBeChecked();
    await waitFor(() => expect(selectAll()).toHaveAttribute('aria-disabled', 'true'));

    await user.click(screen.getByRole('button', { name: 'Deselect shown' }));
    expect(checkbox('Salesforce')).not.toBeChecked();
    expect(checkbox('Workday HR')).not.toBeChecked();
    expect(selectAll()).toBeEnabled();
    expect(selectAll()).not.toHaveAttribute('aria-disabled');
  });

  it('states the counts once, above the rows', async () => {
    const user = userEvent.setup();
    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);
    await screen.findByText('Salesforce');

    const line = () => screen.getByTestId('apps-count-line');
    expect(line().textContent).toBe('Showing 2 of 2');

    await user.click(screen.getByRole('button', { name: 'Select all shown' }));
    expect(line().textContent).toBe('Showing 2 of 2 \u00b7 2 selected');

    // And nowhere else: the controls that act on the selection restate nothing
    // this line already owns, so the two can never disagree.
    for (const name of ['Select all shown', 'Deselect shown']) {
      expect(screen.getByRole('button', { name }).textContent).toBe(name);
    }
  });
});

describe("AppsTab's detail rung", () => {
  const openRow = async (label: string) => {
    const user = userEvent.setup();
    await screen.findByText(label);
    // Every row's overlay shares one label; the app's name is its description.
    await user.click(screen.getByRole('button', { name: 'View app details', description: label }));
    return user;
  };

  it('opens from a row click, naming the app in the header', async () => {
    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);
    await openRow('Salesforce');

    expect(await screen.findByTestId('app-detail-view')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Salesforce');
    expect(screen.getByRole('tab', { name: 'Access' })).toHaveAttribute('aria-selected', 'true');
  });

  it('states Access from the snapshot without a live read when the walk covered the app', async () => {
    seedCollection('groups', [
      {
        id: '00gFAKEsales',
        entity: {
          id: '00gFAKEsales',
          type: 'OKTA_GROUP',
          profile: { name: 'Sales' },
          _embedded: { stats: { usersCount: 0 } },
        },
      },
    ]);
    seedCollection('rules', []);
    seedCollection('appGroups', [
      { id: '0oaFAKE0001::00gFAKEsales', entity: { id: '00gFAKEsales', priority: 0 } },
    ]);
    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);
    await openRow('Salesforce');

    // The empty-group check fires from the snapshot, and the header counts the group.
    expect(await screen.findByText('Sales has no members')).toBeInTheDocument();
    // The header's summary lands after its swap fade.
    expect(
      await screen.findByText(
        (_, el) =>
          el?.tagName === 'LI' &&
          el.textContent?.replace('·', '').replace('\u00a0', ' ') === '1 assigned group',
      ),
    ).toBeInTheDocument();
    expect(api.listAppGroupAssignments).not.toHaveBeenCalled();
  });

  it("reads the app's group assignments live when the snapshot did not walk them", async () => {
    seedCollection('groups', []);
    seedCollection('rules', []);
    seedCollection('appGroups', []);
    render(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} />);
    await openRow('Workday HR');

    await waitFor(() => expect(api.listAppGroupAssignments).toHaveBeenCalledTimes(1));
    expect(api.listAppGroupAssignments).toHaveBeenCalledWith('0oaFAKE0002');
    expect(await screen.findByText('Workday HR is not assigned to any group')).toBeInTheDocument();
  });

  it('reads nothing for the rung while the tab is hidden', async () => {
    seedCollection('groups', []);
    seedCollection('rules', []);
    seedCollection('appGroups', []);
    const { rerender } = render(
      <AppsTab targetTabId={1} oktaOrigin={ORIGIN} selectedAppId="0oaFAKE0002" />,
    );
    expect(await screen.findByTestId('app-detail-view')).toBeInTheDocument();
    await waitFor(() => expect(api.listAppGroupAssignments).toHaveBeenCalledTimes(1));

    rerender(
      <AppsTab targetTabId={1} oktaOrigin={ORIGIN} selectedAppId="0oaFAKE0002" isActive={false} />,
    );
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Activity' }));
    // Hidden: the Activity pane's opening read is owed, not started.
    expect(api.readActivity).not.toHaveBeenCalled();

    rerender(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} selectedAppId="0oaFAKE0002" isActive />);
    await waitFor(() => expect(api.readActivity).toHaveBeenCalledTimes(1));
  });

  it("lands a deep link on its destination's pane, and again when the open app is linked anew", async () => {
    seedCollection('groups', []);
    seedCollection('rules', []);
    seedCollection('appGroups', []);
    // The preflight's answer is not this test's subject: it never settles.
    api.prepareAssignmentScan.mockReturnValue(new Promise(() => {}));
    const onAppSelected = vi.fn();
    const { rerender } = render(
      <AppsTab
        targetTabId={1}
        oktaOrigin={ORIGIN}
        selectedAppId="0oaFAKE0002"
        selectedAppDestination={{ pane: 'activity' }}
        onAppSelected={onAppSelected}
      />,
    );
    expect(await screen.findByTestId('app-detail-view')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Activity' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(onAppSelected).toHaveBeenCalledTimes(1));

    // The panel clears both once applied, as App does; the rung stays where it landed.
    rerender(<AppsTab targetTabId={1} oktaOrigin={ORIGIN} onAppSelected={onAppSelected} />);
    expect(screen.getByRole('tab', { name: 'Activity' })).toHaveAttribute('aria-selected', 'true');

    // The same app, linked again to another pane: the open rung moves.
    rerender(
      <AppsTab
        targetTabId={1}
        oktaOrigin={ORIGIN}
        selectedAppId="0oaFAKE0002"
        selectedAppDestination={{ pane: 'profiles' }}
        onAppSelected={onAppSelected}
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Profiles' })).toHaveAttribute(
        'aria-selected',
        'true',
      ),
    );
    expect(onAppSelected).toHaveBeenCalledTimes(2);
    expect(api.scanAssignmentProfiles).not.toHaveBeenCalled();
  });
});
