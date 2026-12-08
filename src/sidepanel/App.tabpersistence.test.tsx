/**
 * App-level tab-lifetime tests.
 *
 * A tab **mounts on its first activation and is hidden — never unmounted —
 * thereafter**, so leaving a tab and coming back restores what was on screen.
 * Also pinned: tabs are lazy (a never-visited tab renders nothing), and a hidden
 * tab stays inert — the Applications inventory auto-load must not fire from a tab
 * the user cannot see.
 *
 * Message passing is chrome-based (not fetch), so MSW does not apply.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { ProgressProvider } from './contexts/ProgressContext';
import { WELCOME_SEEN_STORAGE_KEY } from '../shared/storage/welcomeStore';
import { GREETING_PLAYED_STORAGE_KEY } from '../shared/storage/greetingStore';

/** The org the panel resolves; the snapshot is scoped by it. */
const ORIGIN = 'https://example.okta.com';

// The Groups list comes from the background-owned org snapshot, which is
// IndexedDB-backed. jsdom has no IndexedDB and `fake-indexeddb` is not a
// dependency, so `idb` is faked with a Map. `collectionReads` counts the reads
// the "does not re-run the cache read on return" case asserts against.
const { fakeDB, idbTables, collectionReads } = vi.hoisted(() => {
  const idbTables = new Map<string, Map<string, any>>();
  const collectionReads: string[] = [];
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
    getAllFromIndex: async (name: string, _i: string, origin: string) => {
      collectionReads.push(name);
      return [...table(name).values()].filter((v) => v.origin === origin);
    },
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
  return { fakeDB, idbTables, collectionReads };
});

vi.mock('idb', () => ({ openDB: vi.fn(async () => fakeDB) }));

const OKTA_TAB = {
  id: 1,
  active: true,
  url: `${ORIGIN}/admin/groups`,
  windowId: 1,
};

const runtimeSendMessage = vi.fn();
const tabsSendMessage = vi.fn();
/**
 * Answers both first-run flags as set, so Home is at rest — no intro, no guide
 * invitation; every other key gets no answer, as before (callback-style
 * reads are never invoked, so nothing is restored).
 */
const storageGet = vi.fn((keys: unknown) =>
  keys === WELCOME_SEEN_STORAGE_KEY || keys === GREETING_PLAYED_STORAGE_KEY
    ? Promise.resolve({ [keys]: true })
    : undefined,
);
const storageSet = vi.fn();
const storageRemove = vi.fn();

/** A serialized GroupSummary — i.e. what lives in `chrome.storage.local`. */
function cachedGroup(over: Record<string, unknown> = {}) {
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

/** Write `cachedGroup()`-shaped fixtures into the snapshot the Groups tab reads. */
function seedGroupsCache(groups: Record<string, any>[]) {
  const table = new Map<string, unknown>();
  for (const summary of groups) {
    const entity = {
      id: summary.id,
      type: summary.type ?? 'OKTA_GROUP',
      profile: { name: summary.name, description: summary.description ?? null },
      lastUpdated: summary.lastUpdated,
      created: summary.created,
      _embedded: { stats: { usersCount: summary.memberCount ?? 0 } },
    };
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
          // Walked just now: a stale snapshot would add the Groups tab's activation
          // top-up to the reads this suite counts.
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
}

beforeEach(() => {
  vi.clearAllMocks();
  idbTables.clear();
  collectionReads.length = 0;

  globalThis.chrome = {
    runtime: {
      sendMessage: runtimeSendMessage,
      getURL: (p: string) => p,
      onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      lastError: undefined,
    },
    tabs: {
      query: vi.fn(async () => [OKTA_TAB]),
      get: vi.fn(),
      reload: vi.fn(),
      sendMessage: tabsSendMessage,
      onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
      onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    windows: { getCurrent: vi.fn(async () => ({ id: 1 })) },
    storage: {
      local: { get: storageGet, set: storageSet, remove: storageRemove },
      sync: { get: storageGet, set: storageSet, remove: vi.fn() },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  } as unknown as typeof chrome;

  seedGroupsCache([cachedGroup()]);

  // The side panel is on an Okta *group* page, so the panel resolves an origin
  // and a target tab id without any of the tabs having to ask for one.
  tabsSendMessage.mockImplementation(async (_tabId: number, msg: { action: string }) => {
    if (msg.action === 'getOktaOrigin') return { success: true, data: ORIGIN };
    return { success: false };
  });

  runtimeSendMessage.mockImplementation(async () => ({ success: true, data: [] }));
});

const renderApp = () =>
  render(
    <ProgressProvider>
      <App />
    </ProgressProvider>,
  );

/** Open a top-level section from the Menu button's spine, as a reader does. */
async function openTab(uev: ReturnType<typeof userEvent.setup>, label: string) {
  // Sections are reached through the spine the Menu button grows into. `findByRole`, not
  // `getByRole`, so the click waits out the mount-time reads.
  await uev.click(await screen.findByRole('button', { name: 'Menu' }));
  await uev.click(
    within(screen.getByRole('menu', { name: 'Go to' })).getByRole('menuitem', { name: label }),
  );
}

/**
 * How long a wait that crosses a tab's **first** activation gets. That activation
 * pays a dynamic `import()`, which can exceed Testing Library's 1s default
 * whenever the module graph is cold.
 */
const TAB_MOUNT_TIMEOUT = 10_000;

/**
 * The budget for a whole case. A case can cross two cold first activations
 * (Groups, then Rules) on top of its own interactions, so it must outlast more
 * than one `TAB_MOUNT_TIMEOUT` — Vitest's 5s default is shorter than a single
 * one. Since the Rules chunk took on the rule builder's module graph, a case
 * that crosses it cold runs past 5s even with the file run alone.
 */
const CASE_TIMEOUT = 30_000;

/** A group row, once the Groups tab's lazy chunk has mounted and its cache read has landed. */
const groupRow = (name: string) =>
  screen.findByLabelText(`Select ${name}`, {}, { timeout: TAB_MOUNT_TIMEOUT });

/** A heading that exists only once its own lazy tab chunk has mounted. */
const tabHeading = (name: string) =>
  screen.findByRole('heading', { name }, { timeout: TAB_MOUNT_TIMEOUT });

/** Drill into a group row: open its detail view, the row's one action. */
async function drillInto(uev: ReturnType<typeof userEvent.setup>, name: string) {
  const row = screen.getByLabelText(`Select ${name}`).closest('[data-group-id]') as HTMLElement;
  await uev.click(within(row).getByRole('button', { name: 'View group details' }));
}

/**
 * The one element that actually scrolls, with a writable `scrollTop`. jsdom does
 * no layout, so `scrollTop` is permanently a read-only `0`; redefining it as a
 * data property is the only way to observe the offsets the code reads and writes.
 */
function scrollRoot(): HTMLElement {
  const node = screen.getByTestId('app-scroll-root');
  if (!Object.getOwnPropertyDescriptor(node, 'scrollTop')) {
    Object.defineProperty(node, 'scrollTop', { value: 0, writable: true, configurable: true });
  }
  return node;
}

/** Scroll the shared container and let the passive mirror observe it. */
function scrollTo(node: HTMLElement, top: number) {
  node.scrollTop = top;
  node.dispatchEvent(new Event('scroll'));
}

/** How many `/api/v1/apps` reads the panel has issued through the scheduler. */
/**
 * The `syncSnapshot` requests the panel made, newest last. The panel no longer
 * pages the Applications inventory itself; what it still decides is *whether it
 * asks at all*.
 */
const syncMessages = () =>
  runtimeSendMessage.mock.calls
    .map(([m]) => m)
    .filter((m) => m?.action === 'syncSnapshot') as Array<{ origin?: string }>;

const appCalls = () => syncMessages().length;

/**
 * Point the panel at a different Okta tab, optionally on a different org, and wait
 * for the re-probe to reach every mounted tab — then wait long enough that a
 * re-armed auto-load firing from a hidden tab would actually show up.
 */
async function retargetTo({ id, origin }: { id: number; origin?: string }) {
  const probesBefore = tabsSendMessage.mock.calls.length;
  const onUpdated = (chrome.tabs.onUpdated.addListener as ReturnType<typeof vi.fn>).mock
    .calls[0][0] as (
    tabId: number,
    changeInfo: { status?: string; url?: string },
    tab: typeof OKTA_TAB,
  ) => void;

  if (origin) {
    tabsSendMessage.mockImplementation(async (_tabId: number, msg: { action: string }) => {
      if (msg.action === 'getOktaOrigin') return { success: true, data: origin };
      return { success: false };
    });
  }
  const tab = { ...OKTA_TAB, id, url: `${origin ?? 'https://example.okta.com'}/admin/groups` };
  (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([tab]);
  onUpdated(id, { status: 'complete' }, tab);

  await waitFor(() => expect(tabsSendMessage.mock.calls.length).toBeGreaterThan(probesBefore));
  await new Promise((resolve) => setTimeout(resolve, 250));
}

describe('App tab lifetime', { timeout: CASE_TIMEOUT }, () => {
  it('drops what retired features left in storage on boot', async () => {
    // Both keys carried entity *names*, and `chrome.storage` is plaintext.
    // Leaving either behind would keep those names readable on disk for features
    // nothing can reach any more, so the shell clears them once at boot.
    //
    // Asserted by name rather than by count, so a third retired key cannot join
    // the list without this test saying so — and so neither of these two can
    // quietly fall out of it.
    renderApp();

    await waitFor(() => expect(storageRemove).toHaveBeenCalled());
    const removed = storageRemove.mock.calls.flatMap((call) => {
      const keys = call[0] as string | string[];
      return Array.isArray(keys) ? keys : [keys];
    });
    expect(removed).toContain('okta_unbound_pinned_context');
    // The Groups tab's saved group sets, replaced by org-scoped collections. It
    // was never scoped by org, so this is the one key that could show org B a
    // name from org A.
    expect(removed).toContain('okta_unbound_group_collections');
  });

  it('mounts a tab only once it has been activated', async () => {
    const uev = userEvent.setup();
    renderApp();

    // Never visited: the Groups tab has rendered nothing at all, so the lazy
    // chunk was never fetched.
    expect(screen.queryByPlaceholderText('Search groups...')).not.toBeInTheDocument();

    await openTab(uev, 'Groups');
    expect(await groupRow('Engineering')).toBeInTheDocument();
  });

  it('keeps a visited tab mounted (hidden) after switching away', async () => {
    const uev = userEvent.setup();
    renderApp();

    await openTab(uev, 'Groups');
    const row = await groupRow('Engineering');

    await openTab(uev, 'Rules');
    await tabHeading('Group Rules');

    // Still in the document, just inside a hidden panel — not unmounted.
    expect(row).toBeInTheDocument();
    expect(row).not.toBeVisible();
  });

  it('restores the open group detail view, its filter and its selection after a trip to Rules', async () => {
    const uev = userEvent.setup();
    renderApp();

    await openTab(uev, 'Groups');
    await groupRow('Engineering');

    // Accumulate the state the bug report says is lost: a search filter, a
    // selected row, and a pushed detail view.
    await uev.type(screen.getByPlaceholderText('Search groups...'), 'Engin');
    await uev.click(screen.getByLabelText('Select Engineering'));
    await drillInto(uev, 'Engineering');
    expect(screen.getByTestId('group-detail-view')).toBeInTheDocument();

    // The trip that used to lose it all.
    await openTab(uev, 'Rules');
    await tabHeading('Group Rules');
    await openTab(uev, 'Groups');

    // Same detail view, still open, on the same group. The group id lives in the
    // Health tab's folded "About this group" section (`GroupInsightsPane.tsx`),
    // so switch there before asserting on it.
    const detail = screen.getByTestId('group-detail-view');
    expect(detail).toBeVisible();
    await uev.click(
      within(detail).getByRole('tab', {
        name: 'Insights',
      }),
    );
    expect(within(detail).getByText('g1')).toBeInTheDocument();
    // The way back up is the list glyph on the section switcher's current row, opened
    // from the address bar's section label. Found, not got: the address crossfades from
    // the Rules root for `--dur-quick` first.
    const switcher = await within(screen.getByRole('navigation', { name: 'Address' })).findByRole(
      'button',
      { name: 'Groups: switch section' },
    );
    expect(switcher).toBeVisible();
    await uev.click(switcher);
    const sections = screen.getByRole('navigation', { name: 'Sections' });
    expect(within(sections).getByText('Groups').closest('[aria-current]')).toHaveAttribute(
      'aria-current',
      'location',
    );
    const backToGroups = within(sections).getByRole('button', {
      name: /^Close .* and go to the Groups list$/,
    });

    // …and the list behind it is intact: same query, same selection.
    await uev.click(backToGroups);
    expect(screen.getByPlaceholderText('Search groups...')).toHaveValue('Engin');
    expect(screen.getByLabelText('Select Engineering')).toBeChecked();
  });

  it('Back returns across sections to the rung the reader left, then up through the way they came', async () => {
    const uev = userEvent.setup();
    renderApp();

    // Nowhere to go back to yet: Back is omitted, not disabled.
    await screen.findByRole('button', { name: 'Menu' });
    expect(screen.queryByRole('button', { name: /^Back to/ })).not.toBeInTheDocument();

    await openTab(uev, 'Groups');
    await groupRow('Engineering');
    await drillInto(uev, 'Engineering');
    await openTab(uev, 'Rules');
    await tabHeading('Group Rules');

    // Back is named for where it goes, and goes there: another section, the same rung.
    await uev.click(await screen.findByRole('button', { name: 'Back to Engineering' }));
    expect(screen.getByTestId('group-detail-view')).toBeVisible();
    const address = within(screen.getByRole('navigation', { name: 'Address' }));
    expect(await address.findByText('Engineering')).toHaveAttribute('aria-current', 'page');

    // The place before it was the Groups list.
    await uev.click(screen.getByRole('button', { name: 'Back to Groups' }));
    expect(await groupRow('Engineering')).toBeVisible();
    expect(screen.queryByTestId('group-detail-view')).not.toBeInTheDocument();
  });

  /**
   * What the shell itself reads on mount, by collection. `groups` is read
   * twice, several ticks apart: once for the list Home shows and once to
   * resolve a pasted id.
   *
   * The count is the point. Waiting for the first read of each name to land
   * leaves the second `groups` read free to arrive later and be charged to the
   * Groups tab, and waiting for a quiet period only moves the race to whichever
   * machine is slow enough to have a gap wider than the poll. Waiting for the
   * counts themselves makes the baseline independent of speed, and makes a
   * change in what boot reads a loud failure rather than a flaky one.
   */
  const BOOT_READS = { groups: 2, rules: 1, apps: 1 };

  const readsOf = (name: string) => collectionReads.filter((read) => read === name).length;

  /** Resolve once boot's own reads have all landed, and no more than those. */
  const bootReadsLanded = async () => {
    await waitFor(() => {
      for (const [name, count] of Object.entries(BOOT_READS)) {
        expect(readsOf(name)).toBe(count);
      }
    });
  };

  it('leaves the first tab mounted and does not re-run the Groups cache read on return', async () => {
    const uev = userEvent.setup();
    renderApp();

    // Home reads the `groups` collection at boot to resolve pasted ids, so the
    // count does not start at zero. Measuring the *delta* isolates the Groups
    // tab's own cost from the shell's.
    const groupReads = () => readsOf('groups');

    // Wait for boot's own reads, all of them, before taking a baseline.
    await bootReadsLanded();
    const beforeGroups = groupReads();

    await openTab(uev, 'Groups');
    await groupRow('Engineering');
    const afterGroups = groupReads();
    // The shell already holds a reader for `groups`, and every mount of one
    // collection shares it — so opening the tab paints without a read of its own.
    expect(afterGroups - beforeGroups).toBe(0);

    await openTab(uev, 'Apps');
    await openTab(uev, 'Groups');

    // A remount would rehydrate all over again; a hidden tab does not.
    expect(groupReads()).toBe(afterGroups);
  });

  it("restores each tab's own scroll offset on return, not the offset it was left at", async () => {
    const uev = userEvent.setup();
    renderApp();

    await openTab(uev, 'Groups');
    await groupRow('Engineering');

    // Every root-scrolling tab shares this one element, which is precisely why the
    // offset has to be banked per tab rather than read back off the container.
    const root = scrollRoot();
    scrollTo(root, 240);

    await openTab(uev, 'Rules');
    await tabHeading('Group Rules');
    scrollTo(root, 90);

    await openTab(uev, 'Groups');
    expect(root.scrollTop).toBe(240);

    await openTab(uev, 'Rules');
    expect(root.scrollTop).toBe(90);
  });

  it('opens a newly activated tab at the top rather than the previous tab’s offset', async () => {
    const uev = userEvent.setup();
    renderApp();

    await openTab(uev, 'Groups');
    await groupRow('Engineering');
    const root = scrollRoot();
    scrollTo(root, 320);

    // Apps has never been activated, so it has no offset of its own to restore —
    // and it must not inherit the Groups tab's position on the shared container.
    await openTab(uev, 'Apps');
    expect(root.scrollTop).toBe(0);
  });

  it('does not let a hidden Applications tab re-load the inventory when the Okta tab changes', async () => {
    const uev = userEvent.setup();
    renderApp();

    await openTab(uev, 'Apps');
    await tabHeading('Applications');
    await waitFor(() => expect(appCalls()).toBeGreaterThan(0));

    await openTab(uev, 'Groups');
    await groupRow('Engineering');
    const before = appCalls();

    // Re-target the panel at a different Okta tab on the SAME org. That re-arms the
    // Apps auto-load, which must stay armed rather than fire from a tab the user
    // cannot see.
    await retargetTo({ id: 2 });
    expect(appCalls()).toBe(before);

    // Showing the tab pays the owed load. The panel always asks and the
    // background's freshness ladder decides how much it costs — that the ask is
    // cheap is `shared/snapshot/snapshotSync.test.ts`'s to pin; that it is the
    // SAME org being asked about is this one's.
    await openTab(uev, 'Apps');
    await waitFor(() => expect(appCalls()).toBe(before + 1));
    expect(syncMessages().at(-1)?.origin).toBe(ORIGIN);
  });

  it('re-fetches the inventory when the connected tab moves to a different org', async () => {
    const uev = userEvent.setup();
    renderApp();

    await openTab(uev, 'Apps');
    await tabHeading('Applications');
    await waitFor(() => expect(appCalls()).toBeGreaterThan(0));

    await openTab(uev, 'Groups');
    await groupRow('Engineering');
    const before = appCalls();

    // A different org is a different snapshot by construction — rows are scoped
    // by origin precisely so one org's apps can never be served for another's.
    await retargetTo({ id: 2, origin: 'https://other.okta.com' });

    // Still inert while hidden: deferred, not dropped.
    expect(appCalls()).toBe(before);

    // …and paid on the next show, against the new org.
    await openTab(uev, 'Apps');
    await waitFor(() => expect(appCalls()).toBe(before + 1));
    expect(syncMessages().at(-1)?.origin).toBe('https://other.okta.com');
  });
});
