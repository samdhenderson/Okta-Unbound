/**
 * Push/pop sub-navigation tests for GroupsTab.
 *
 * These pin the contract the Group Detail view depends on: the browse list is
 * **hidden, never unmounted**, the detail view renders as its sibling, focus moves
 * in and comes back to the row that opened it, and the cross-tab deep-link still
 * lands on a row rather than being swallowed by an open detail view.
 *
 * Message passing is chrome-based (not fetch), so MSW does not apply — the chrome
 * messaging surface is mocked exactly as `GroupsTab.test.tsx` does.
 */
import { describe, it, expect, vi, beforeEach, onTestFinished } from 'vitest';
import { render as rtlRender, screen, act, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import GroupsTab from './GroupsTab';
import { ProgressProvider } from '../contexts/ProgressContext';
import { withAddressBar } from '../../test/harness/addressBar';
import { setEntry } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';

// The way back up is the panel's address bar, fed by what the tab's header
// publishes — so every render carries the real one.
const render = (ui: ReactElement, container?: HTMLElement) =>
  rtlRender(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <ProgressProvider>{withAddressBar('groups', children)}</ProgressProvider>
    ),
    ...(container ? { container } : {}),
  });

/** The panel's address bar. */
const address = () => within(screen.getByRole('navigation', { name: 'Address' }));

// The list comes from the background-owned org snapshot, which is
// IndexedDB-backed. jsdom has no IndexedDB and `fake-indexeddb` is not a
// dependency, so `idb` is faked with a Map, as `GroupsTab.test.tsx` does.
const { fakeDB, idbTables } = vi.hoisted(() => {
  const idbTables = new Map<string, Map<string, any>>();
  const keyOf = (key: unknown) => (Array.isArray(key) ? key.join('::') : String(key));
  const table = (name: string) => {
    if (!idbTables.has(name)) idbTables.set(name, new Map());
    return idbTables.get(name)!;
  };
  const pk = (name: string, value: any) =>
    name === 'syncMeta' ? [value.origin, value.collection] : [value.origin, value.id];
  const fakeDB = {
    get: async (name: string, key: unknown) => table(name).get(keyOf(key)),
    put: async (name: string, value: any) => {
      table(name).set(keyOf(pk(name, value)), value);
    },
    delete: async (name: string, key: unknown) => {
      table(name).delete(keyOf(key));
    },
    getAllFromIndex: async (name: string, _i: string, origin: string) =>
      [...table(name).values()].filter((v) => v.origin === origin),
    getAllKeysFromIndex: async (name: string, _i: string, origin: string) =>
      [...table(name).values()].filter((v) => v.origin === origin).map((v) => pk(name, v)),
    transaction: (name: string) => ({
      store: {
        put: async (value: any) => {
          table(name).set(keyOf(pk(name, value)), value);
        },
        delete: async (key: unknown) => {
          table(name).delete(keyOf(key));
        },
      },
      done: Promise.resolve(),
    }),
  };
  return { fakeDB, idbTables };
});

vi.mock('idb', () => ({ openDB: vi.fn(async () => fakeDB) }));

// ---------------------------------------------------------------------------
// chrome mocks
// ---------------------------------------------------------------------------
const runtimeSendMessage = vi.fn();
const storageGet = vi.fn();
const storageSet = vi.fn();

/** The org every test renders against; the snapshot is scoped by origin. */
const ORIGIN = 'https://x.okta.com';

globalThis.chrome = {
  runtime: {
    sendMessage: runtimeSendMessage,
    getURL: (p: string) => p,
    onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  tabs: { sendMessage: vi.fn(), get: vi.fn() },
  storage: {
    local: { get: storageGet, set: storageSet, remove: vi.fn() },
    // The header's working-set pin subscribes here (`useWorkingSet`).
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
  },
} as any;

/** A serialized GroupSummary, i.e. what lives in chrome.storage.local. */
function cachedGroup(over: Record<string, any> = {}) {
  return {
    id: 'g1',
    name: 'Engineering',
    description: 'Eng team',
    type: 'OKTA_GROUP',
    memberCount: 10,
    lastUpdated: '2024-01-01T00:00:00.000Z',
    created: '2020-01-01T00:00:00.000Z',
    hasRules: false,
    ruleCount: 0,
    selected: false,
    ...over,
  };
}

/**
 * The inverse of `toGroupSummary`: the snapshot stores raw Okta rows, so the
 * `cachedGroup()` fixtures are converted rather than rewritten.
 */
function summaryToRaw(summary: Record<string, any>): Record<string, any> {
  return {
    id: summary.id,
    type: summary.type ?? 'OKTA_GROUP',
    profile: { name: summary.name, description: summary.description ?? null },
    lastUpdated: summary.lastUpdated,
    created: summary.created,
    _embedded: { stats: { usersCount: summary.memberCount ?? 0 } },
  };
}

/** Write `cachedGroup()`-shaped fixtures straight into the snapshot store. */
function seedCache(groups: Record<string, any>[]) {
  const table = new Map<string, any>();
  for (const entity of groups.map(summaryToRaw)) {
    table.set(`${ORIGIN}::${entity.id}`, { origin: ORIGIN, id: entity.id, entity, syncedAt: 1 });
  }
  idbTables.set('groups', table);
  idbTables.set(
    'syncMeta',
    new Map([
      [
        `${ORIGIN}::groups`,
        {
          origin: ORIGIN,
          collection: 'groups',
          complete: true,
          // Walked just now: a stale snapshot would trigger the tab's activation
          // top-up, a sync these navigation cases do not script.
          lastFullWalkAt: Date.now(),
          lastDeltaAt: null,
          watermark: null,
          itemCount: groups.length,
          cursor: null,
          walkStartedAt: null,
          deltaSupported: null,
        },
      ],
    ]),
  );

  // Push mappings live in the `appGroups` collection, keyed `${appId}::${groupId}`
  // — Okta returns only the assigned group's id, so the app it belongs to exists
  // only in the key. Seeded rather than replayed: these cases render without
  // loading. The app's *label* comes from the `apps` collection.
  const assignments = new Map<string, any>();
  const apps = new Map<string, any>();
  for (const group of groups) {
    for (const mapping of group.pushMappings ?? []) {
      const appId = mapping.appId ?? 'appFixture';
      if (mapping.appName) {
        apps.set(`${ORIGIN}::${appId}`, {
          origin: ORIGIN,
          id: appId,
          entity: { id: appId, label: mapping.appName, features: ['GROUP_PUSH'] },
          syncedAt: 1,
        });
      }
      const id = `${appId}::${group.id}`;
      assignments.set(`${ORIGIN}::${id}`, {
        origin: ORIGIN,
        id,
        entity: {
          id: group.id,
          priority: mapping.priority,
          profile: { name: mapping.targetGroupName ?? group.name },
          _links: { group: { href: `${ORIGIN}/api/v1/groups/${group.id}` } },
        },
        syncedAt: 1,
      });
    }
  }
  if (assignments.size > 0) idbTables.set('appGroups', assignments);
  if (apps.size > 0) idbTables.set('apps', apps);
}

/**
 * Seed the snapshot and render. Async: the snapshot read is a promise, so the
 * first paint lands a microtask later.
 */
async function renderCached(groups: Record<string, any>[], props: Record<string, any> = {}) {
  seedCache(groups);
  const result = render(<GroupsTab targetTabId={1} oktaOrigin={ORIGIN} {...props} />);
  await act(async () => {});
  return result;
}

beforeEach(() => {
  vi.clearAllMocks();
  idbTables.clear();
  storageGet.mockImplementation((_keys: any, cb?: (r: any) => void) =>
    typeof cb === 'function' ? cb({}) : Promise.resolve({}),
  );
  runtimeSendMessage.mockImplementation(async (msg: any) => {
    if (/^\/api\/v1\/groups\/rules/.test(msg.endpoint)) return { success: true, data: [] };
    return { success: true, data: [] };
  });
});

// Scoped to the row, because two rows can share a display name. Setup only: the row
// used to be expanded first, and has no expansion any more
// (ADR-0024). The drill is the row's one action.
async function drillInto(uev: ReturnType<typeof userEvent.setup>, name: string) {
  const row = screen.getByLabelText(`Select ${name}`).closest('[data-group-id]') as HTMLElement;
  const trigger = within(row).getByRole('button', { name: 'View group details' });
  await uev.click(trigger);
  return trigger;
}

describe('GroupsTab sub-navigation', () => {
  it('pushes a detail view and swaps the single header in place', async () => {
    const uev = userEvent.setup();
    await renderCached([cachedGroup()]);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Groups');

    await drillInto(uev, 'Engineering');

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Engineering');
    expect(screen.getByTestId('group-detail-view')).toBeInTheDocument();
    // Still exactly one PageHeader — its contents swapped, it did not remount.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('renders a breadcrumb trail back to the list', async () => {
    const uev = userEvent.setup();
    await renderCached([cachedGroup()]);
    await drillInto(uev, 'Engineering');

    const trail = address();
    expect(trail.getByRole('button', { name: 'Groups' })).toBeInTheDocument();
    expect(trail.getByText('Engineering')).toHaveAttribute('aria-current', 'page');

    await uev.click(trail.getByRole('button', { name: 'Groups' }));
    expect(screen.queryByTestId('group-detail-view')).not.toBeInTheDocument();
  });

  it('hides the list without unmounting it, so its state survives', async () => {
    const uev = userEvent.setup();
    await renderCached([cachedGroup()]);

    // Accumulate list state: select the row and expand it.
    await uev.click(screen.getByLabelText('Select Engineering'));
    await drillInto(uev, 'Engineering');

    // The row is still mounted (checked + expanded) behind the hidden wrapper.
    const checkbox = screen.getByLabelText('Select Engineering');
    expect(checkbox).toBeChecked();
    expect(checkbox.closest('div.hidden')).not.toBeNull();

    await uev.click(address().getByRole('button', { name: 'Groups' }));

    expect(screen.getByLabelText('Select Engineering')).toBeChecked();
    expect(screen.getByRole('button', { name: 'View group details' })).toBeInTheDocument();
    expect(screen.getByLabelText('Select Engineering').closest('div.hidden')).toBeNull();
  });

  it('pushes Compare as a rung named in the address, and pops back to the ticks', async () => {
    const uev = userEvent.setup();
    await renderCached([
      cachedGroup({ id: 'a', name: 'Alpha' }),
      cachedGroup({ id: 'b', name: 'Beta' }),
    ]);
    await uev.click(screen.getByRole('checkbox', { name: 'Select Alpha' }));
    await uev.click(screen.getByRole('checkbox', { name: 'Select Beta' }));
    await uev.click(screen.getByRole('button', { name: /^Compare/ }));

    expect(screen.getByTestId('group-comparison-view')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Compare groups');
    expect(address().getByText('Compare')).toHaveAttribute('aria-current', 'page');
    // No dialog: the comparison is a rung in the page flow, not a modal.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await uev.click(address().getByRole('button', { name: 'Groups' }));

    expect(screen.queryByTestId('group-comparison-view')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select Alpha' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select Beta' })).toBeChecked();
  });

  it('keeps the filter query and its result set across a push/pop round trip', async () => {
    const uev = userEvent.setup();
    await renderCached([cachedGroup(), cachedGroup({ id: 'g2', name: 'Design' })]);

    const search = screen.getByPlaceholderText('Search groups...');
    await uev.type(search, 'Engin');
    expect(screen.queryByLabelText('Select Design')).not.toBeInTheDocument();

    await drillInto(uev, 'Engineering');
    await uev.click(address().getByRole('button', { name: 'Groups' }));

    expect(screen.getByPlaceholderText('Search groups...')).toHaveValue('Engin');
    expect(screen.queryByLabelText('Select Design')).not.toBeInTheDocument();
  });

  it('moves focus into the pushed view and restores it to the row that opened it', async () => {
    const uev = userEvent.setup();
    await renderCached([cachedGroup()]);

    const trigger = await drillInto(uev, 'Engineering');

    const detail = screen.getByTestId('group-detail-view');
    expect(detail.parentElement?.contains(document.activeElement)).toBe(true);

    await uev.click(address().getByRole('button', { name: 'Groups' }));
    expect(document.activeElement).toBe(trigger);
  });

  /*
    The offset that survives a push belongs to the panel's shared scroller, handed
    in as `scrollRootRef`. A shorter detail view clamps it rather than destroying
    it; the repair is the same either way, which is what this asserts.
  */
  it('restores the list scroll offset a push into the detail view cost', async () => {
    const uev = userEvent.setup();
    const scroller = document.createElement('div');
    document.body.appendChild(scroller);
    const scrollRootRef = { current: scroller };

    seedCache([cachedGroup()]);
    render(
      <GroupsTab targetTabId={1} oktaOrigin={ORIGIN} scrollRootRef={scrollRootRef} />,
      scroller,
    );
    await act(async () => {});

    // jsdom has no layout, so give the scroller a real, writable scrollTop.
    Object.defineProperty(scroller, 'scrollTop', { value: 0, writable: true });
    scroller.scrollTop = 240;

    await drillInto(uev, 'Engineering');
    scroller.scrollTop = 0; // what a shorter detail view clamps it to

    await uev.click(address().getByRole('button', { name: 'Groups' }));
    expect(scroller.scrollTop).toBe(240);
  });

  it("replaces an open group's rung with the deep-linked group's", async () => {
    const uev = userEvent.setup();
    seedCache([cachedGroup(), cachedGroup({ id: 'g2', name: 'Sales' })]);
    const onGroupSelected = vi.fn();
    const { rerender } = render(
      <GroupsTab targetTabId={1} oktaOrigin={ORIGIN} onGroupSelected={onGroupSelected} />,
    );
    await act(async () => {});

    await drillInto(uev, 'Engineering');
    expect(screen.getByTestId('group-detail-view')).toBeInTheDocument();

    // RTL re-applies the render wrapper on rerender, so passing ProgressProvider
    // again would nest it — changing the element type tree, remounting GroupsTab
    // and losing the loaded list to an async cache rehydrate.
    rerender(
      <GroupsTab
        targetTabId={1}
        oktaOrigin={ORIGIN}
        selectedGroupId="g2"
        onGroupSelected={onGroupSelected}
      />,
    );

    // The arrival is one rung deep: Sales replaced Engineering rather than
    // stacking on top of it, and the trail leads straight back to the list.
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sales'),
    );
    expect(screen.getByTestId('group-detail-view')).toBeInTheDocument();
    expect(address().queryByText('Engineering')).not.toBeInTheDocument();
    expect(onGroupSelected).toHaveBeenCalledTimes(1);
  });

  it('pushes straight to the named pane when a deep-link names one', async () => {
    seedCache([cachedGroup()]);
    const onGroupSelected = vi.fn();
    render(
      <GroupsTab
        targetTabId={1}
        oktaOrigin={ORIGIN}
        selectedGroupId="g1"
        selectedGroupPane="insights"
        onGroupSelected={onGroupSelected}
      />,
    );
    await act(async () => {});

    // The detail view lands on the pane the arrival asked for.
    const detail = within(await screen.findByTestId('group-detail-view'));
    expect(detail.getByRole('tab', { name: 'Insights' })).toHaveAttribute('aria-selected', 'true');
    // One-shot: the request is reported consumed so it cannot re-push later.
    expect(onGroupSelected).toHaveBeenCalled();
  });

  it('shows the group id, dates and push state in the detail view', async () => {
    const uev = userEvent.setup();
    await renderCached([
      cachedGroup({
        pushMappings: [
          {
            mappingId: 'm1',
            sourceUserGroupId: 'g1',
            targetGroupName: 'Engineering (Slack)',
            priority: 2,
            appId: 'app1',
            appName: 'Slack',
          },
        ],
      }),
    ]);

    await drillInto(uev, 'Engineering');

    // Scoped to the detail view on purpose: the browse list is hidden rather than
    // unmounted, so its expanded row still carries a group id and a Copy ID button.
    // An unscoped query would match both and is itself proof the list stayed mounted.
    const detail = within(screen.getByTestId('group-detail-view'));
    // Scoped to the detail view's own tablist, since the app's top-level tab
    // strip is also `role="tablist"`.
    const tablist = within(detail.getByRole('tablist', { name: 'Group detail sections' }));

    // The group id lives in the Health tab's "About this group"
    // `CollapsibleSection` (`GroupInsightsPane.tsx`), so switch there first. The
    // section stays mounted once its tab is active, so no "expand" click is needed.
    await uev.click(tablist.getByRole('tab', { name: 'Insights' }));
    expect(detail.getByText('g1')).toBeInTheDocument();
    expect(detail.getByRole('button', { name: 'Copy ID' })).toBeInTheDocument();

    // Push state lives in `GroupPushSection`, under the Access tab — switch there
    // before asserting on it.
    await uev.click(tablist.getByRole('tab', { name: 'Access' }));

    // Awaited, where the rest of this case is synchronous: push mappings are a
    // separate snapshot collection, so they land on their own read rather than
    // riding the group row. Re-queried inside `waitFor` because the detail view
    // re-renders when they arrive.
    await waitFor(() =>
      expect(
        within(screen.getByTestId('group-detail-view')).getByText('Slack'),
      ).toBeInTheDocument(),
    );
    expect(detail.getByText('Target group: Engineering (Slack)')).toBeInTheDocument();
    // Okta returns no activation status for an app-group assignment — priority only.
    expect(detail.getByText('Priority 2')).toBeInTheDocument();
    expect(detail.queryByText('ACTIVE')).not.toBeInTheDocument();
    expect(detail.queryByText('Active')).not.toBeInTheDocument();
  });

  it("runs the analysis straight away when the push came from a row's analyze action", async () => {
    const uev = userEvent.setup();
    await renderCached([cachedGroup()]);

    // The row never analyzes in place — it hands the job to the detail view, which
    // is the surface that can show the cost, the progress and a failure.
    const row = screen
      .getByLabelText('Select Engineering')
      .closest('[data-group-id]') as HTMLElement;
    await uev.click(within(row).getByRole('button', { name: 'Analyze member source' }));

    const detail = within(screen.getByTestId('group-detail-view'));
    /*
      One gate, one name for it: already past the gate, unasked, with the
      analyzed (empty) result on screen.
    */
    await waitFor(() =>
      expect(detail.queryByRole('button', { name: 'Load members' })).not.toBeInTheDocument(),
    );
    expect(detail.getByText("This group's roster is empty.")).toBeInTheDocument();
  });

  it('auto-analyzes a plain drill-in when the group is within the auto-load budget', async () => {
    const uev = userEvent.setup();
    // memberCount: 10 (the fixture default) is well under `GroupDetailView`'s
    // `AUTO_LOAD_MEMBER_CAP` (1,000), so the gated analysis now fires on open
    // with no click — matching Access/Rules, which already auto-populate.
    await renderCached([cachedGroup()]);

    await drillInto(uev, 'Engineering');

    const detail = within(screen.getByTestId('group-detail-view'));

    // A plain drill-in lands on the Members tab, where the analysis has
    // already run, unasked.
    expect(
      within(detail.getByRole('tablist', { name: 'Group detail sections' })).getByRole('tab', {
        name: 'Members',
      }),
    ).toHaveAttribute('aria-selected', 'true');

    // Already past the gate: the idle "Load members" button never appears, and
    // the (empty, per the mock above) analyzed result renders directly.
    await waitFor(() =>
      expect(detail.queryByRole('button', { name: 'Load members' })).not.toBeInTheDocument(),
    );
    expect(detail.getByText("This group's roster is empty.")).toBeInTheDocument();
  });

  it('does not analyze on a plain drill-in when the group is over the auto-load budget', async () => {
    const uev = userEvent.setup();
    await renderCached([cachedGroup({ memberCount: 5000 })]);

    await drillInto(uev, 'Engineering');

    const detail = within(screen.getByTestId('group-detail-view'));

    await uev.click(
      within(detail.getByRole('tablist', { name: 'Group detail sections' })).getByRole('tab', {
        name: 'Members',
      }),
    );

    expect(detail.getByRole('button', { name: 'Load members' })).toBeInTheDocument();
  });
});

/*
  Home's "MFA coverage" row lands on the feature: the Insights pane, its MFA
  coverage section open, the roster loaded where the rung loads it anyway, and
  the scan's own confirm showing — never the scan itself.
*/
describe('GroupsTab arrival at Insights › MFA coverage', () => {
  /** A raw Okta user, as the group-members walk returns it. */
  const rawUser = (id: string) => ({
    id,
    status: 'ACTIVE',
    profile: {
      login: `${id}@example.com`,
      email: `${id}@example.com`,
      firstName: 'A',
      lastName: id,
    },
  });

  const isMembersWalk = (msg: any) => /^\/api\/v1\/groups\/g1\/users\?/.test(msg.endpoint ?? '');
  const isFactorsRead = (msg: any) => /\/factors$/.test(msg.endpoint ?? '');
  const sent = (match: (msg: any) => boolean) =>
    runtimeSendMessage.mock.calls.filter(([msg]) => match(msg)).length;

  beforeEach(() => {
    runtimeSendMessage.mockImplementation(async (msg: any) => {
      if (isMembersWalk(msg)) {
        return { success: true, data: [rawUser('00uFAKE1'), rawUser('00uFAKE2')] };
      }
      return { success: true, data: [] };
    });
  });

  /** The arrival as App hands it over. */
  const arrive = (extra: Record<string, any> = {}) => (
    <GroupsTab
      targetTabId={1}
      oktaOrigin={ORIGIN}
      selectedGroupId="g1"
      selectedGroupPane="insights"
      selectedGroupSection="mfa-coverage"
      {...extra}
    />
  );

  const mfaToggle = () =>
    within(screen.getByTestId('group-detail-view')).getByRole('button', { name: 'MFA coverage' });

  it('opens the section, loads the roster within the cap, and shows the confirm without scanning', async () => {
    // jsdom has no layout, so there is nothing to spy on; stand one in for this case.
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    onTestFinished(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });
    seedCache([cachedGroup({ memberCount: 2 })]);
    render(arrive({ onGroupSelected: vi.fn() }));
    await act(async () => {});

    const detail = within(await screen.findByTestId('group-detail-view'));
    expect(detail.getByRole('tab', { name: 'Insights' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(mfaToggle()).toHaveAttribute('aria-expanded', 'true'));
    expect(scrollIntoView).toHaveBeenCalled();

    // The confirm is up and names what the scan reads; nothing has been scanned.
    const dialog = await screen.findByRole('dialog', { name: 'Run MFA scan?' });
    expect(dialog).toHaveTextContent('Reads the enrolled MFA factors');
    expect(sent(isMembersWalk)).toBeGreaterThan(0);
    expect(sent(isFactorsRead)).toBe(0);
  });

  it('does not walk a roster over the cap — it lands on the Load members button', async () => {
    seedCache([cachedGroup({ memberCount: 5000 })]);
    render(arrive());
    await act(async () => {});

    await waitFor(() => expect(mfaToggle()).toHaveAttribute('aria-expanded', 'true'));
    const detail = within(screen.getByTestId('group-detail-view'));
    expect(detail.getByRole('button', { name: 'Load members' })).toBeEnabled();
    expect(screen.queryByRole('dialog', { name: 'Run MFA scan?' })).not.toBeInTheDocument();
    expect(sent(isMembersWalk)).toBe(0);
  });

  it('shows a finished scan as it is, with no confirm', async () => {
    setEntry(
      cacheKeys.mfaScan('g1'),
      new Map([
        [
          '00uFAKE1',
          { userId: '00uFAKE1', factors: [], enrolled: false, factorCount: 0, factorLabels: [] },
        ],
        [
          '00uFAKE2',
          { userId: '00uFAKE2', factors: [], enrolled: false, factorCount: 0, factorLabels: [] },
        ],
      ]),
    );
    seedCache([cachedGroup({ memberCount: 2 })]);
    render(arrive());
    await act(async () => {});

    await waitFor(() => expect(mfaToggle()).toHaveAttribute('aria-expanded', 'true'));
    await waitFor(() =>
      expect(
        within(screen.getByTestId('group-detail-view')).getByText('Scanned 2 of 2 members.'),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole('dialog', { name: 'Run MFA scan?' })).not.toBeInTheDocument();
  });

  it('is spent once, and a second navigation lands again', async () => {
    const uev = userEvent.setup();
    seedCache([cachedGroup({ memberCount: 2 })]);
    const { rerender } = render(arrive());
    await act(async () => {});

    // Dismissed: the arrival does not re-arm on its own.
    await uev.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );
    rerender(<GroupsTab targetTabId={1} oktaOrigin={ORIGIN} />);
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: 'Run MFA scan?' })).not.toBeInTheDocument();

    // Closed by the reader, then the same destination followed again.
    await uev.click(mfaToggle());
    expect(mfaToggle()).toHaveAttribute('aria-expanded', 'false');
    rerender(arrive());
    await act(async () => {});

    await waitFor(() => expect(mfaToggle()).toHaveAttribute('aria-expanded', 'true'));
    expect(await screen.findByRole('dialog', { name: 'Run MFA scan?' })).toBeInTheDocument();
    expect(sent(isFactorsRead)).toBe(0);
  });

  it('waits while the tab is hidden', async () => {
    seedCache([cachedGroup({ memberCount: 2 })]);
    const { rerender } = render(arrive({ isActive: false }));
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: 'Run MFA scan?' })).not.toBeInTheDocument();
    expect(sent(isMembersWalk)).toBe(0);

    rerender(arrive({ isActive: true }));
    expect(await screen.findByRole('dialog', { name: 'Run MFA scan?' })).toBeInTheDocument();
  });
});
