/**
 * @module shared/snapshot/snapshotSync.test
 * @description Tests for the snapshot's full walk.
 *
 * The transport is injected, so these drive the walk with canned pages and
 * `Link` headers — no `chrome.*`, no network. `idb` is faked the same way
 * `orgSnapshotStore.test.ts` fakes it, because the walk's whole job is what it
 * leaves in the store.
 *
 * The cases that matter are the reconciliation ones. A full walk is the only
 * thing entitled to conclude a deletion, so a walk that *failed* must sweep
 * nothing and must not present as complete; and a walk that *resumed* must still
 * sweep the rows its interrupted pages had returned, which is the property the
 * timestamp mark buys over a set of seen ids.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { PaginatedPageResult } from '../utils/oktaPagination';
import type { SnapshotRecord } from './types';

const { fakeDB, tables, control } = vi.hoisted(() => {
  const tables = new Map<string, Map<string, unknown>>();
  const control = { failAll: false };

  const keyOf = (key: unknown): string => (Array.isArray(key) ? key.join('::') : String(key));
  const table = (name: string): Map<string, unknown> => {
    if (!tables.has(name)) tables.set(name, new Map());
    return tables.get(name) as Map<string, unknown>;
  };
  const guard = (): void => {
    if (control.failAll) throw new Error('IndexedDB unavailable');
  };
  const primaryKey = (name: string, value: unknown): unknown[] => {
    const row = value as Record<string, string>;
    return name === 'syncMeta' ? [row.origin, row.collection] : [row.origin, row.id];
  };

  const fakeDB = {
    get: vi.fn(async (name: string, key: unknown) => {
      guard();
      return table(name).get(keyOf(key));
    }),
    put: vi.fn(async (name: string, value: unknown) => {
      guard();
      table(name).set(keyOf(primaryKey(name, value)), value);
    }),
    delete: vi.fn(async (name: string, key: unknown) => {
      guard();
      table(name).delete(keyOf(key));
    }),
    getAllFromIndex: vi.fn(async (name: string, _index: string, origin: string) => {
      guard();
      return [...table(name).values()].filter((v) => (v as SnapshotRecord).origin === origin);
    }),
    getAllKeysFromIndex: vi.fn(async (name: string, _index: string, origin: string) => {
      guard();
      return [...table(name).values()]
        .filter((v) => (v as SnapshotRecord).origin === origin)
        .map((v) => primaryKey(name, v));
    }),
    // Single- or multi-store, like `idb`'s: `store` is the first named store,
    // `objectStore(name)` any of them, and the `origin` index opens a cursor.
    transaction: vi.fn((names: string | string[]) => {
      guard();
      const storeOf = (name: string) => ({
        get: async (key: unknown) => {
          guard();
          return table(name).get(keyOf(key));
        },
        put: async (value: unknown) => {
          guard();
          table(name).set(keyOf(primaryKey(name, value)), value);
        },
        delete: async (key: unknown) => {
          guard();
          table(name).delete(keyOf(key));
        },
        index: () => ({
          openCursor: async (origin: string) => {
            guard();
            const entries = [...table(name).entries()].filter(
              ([, v]) => (v as SnapshotRecord).origin === origin,
            );
            const at = (i: number): unknown =>
              i >= entries.length
                ? null
                : {
                    value: entries[i][1],
                    delete: async () => {
                      table(name).delete(entries[i][0]);
                    },
                    continue: async () => at(i + 1),
                  };
            return at(0);
          },
        }),
      });
      return {
        store: storeOf(Array.isArray(names) ? names[0] : names),
        objectStore: storeOf,
        done: Promise.resolve(),
      };
    }),
  };

  return { fakeDB, tables, control };
});

vi.mock('idb', () => ({ openDB: vi.fn(async () => fakeDB) }));

import { orgSnapshotStore } from './orgSnapshotStore';
import { z } from 'zod';
import {
  APPS_SPEC,
  GROUPS_SPEC,
  RULES_SPEC,
  runFullWalk,
  runRangedWalk,
  runShardedWalk,
  syncCollection,
  syncOrg,
  type CollectionSpec,
  type PageRequest,
} from './snapshotSync';

const ORIGIN = 'https://example.okta.com';

/**
 * Single-chain copies of the shipped groups and apps specs. Those specs are
 * ranged now (see the `a ranged walk` suites below), but the rules these suites
 * pin — the chain walk, resume, sweep, the delta, the drift check, the ladder,
 * the parse version, `syncOrg`'s ordering — still govern every chain-walked
 * collection and the ranged walk's own fallback. The groups copy keeps its old
 * two-`expand` URL because the `preserveParams` case needs a repeated parameter.
 */
const CHAIN_GROUPS: CollectionSpec = {
  ...GROUPS_SPEC,
  firstUrl: '/api/v1/groups?limit=200&expand=stats&expand=app',
  ranged: undefined,
};
const CHAIN_APPS: CollectionSpec = { ...APPS_SPEC, ranged: undefined };
const CHAIN_SPECS = [CHAIN_GROUPS, RULES_SPEC, CHAIN_APPS];
const NOW = 1_800_000_000_000;

/** One Okta group row, as `/api/v1/groups?expand=stats` returns it. */
function group(id: string, name: string, lastUpdated = '2026-08-20T09:00:00.000Z') {
  return {
    id,
    type: 'OKTA_GROUP',
    profile: { name, description: null },
    lastUpdated,
    _embedded: { stats: { usersCount: 3 } },
  };
}

/** A `Link` header pointing at `nextPath` on the org origin. */
function linkTo(nextPath: string): Record<string, string> {
  return { link: `<${ORIGIN}${nextPath}>; rel="next"` };
}

/**
 * A transport that replays scripted pages, keyed by the URL requested, and
 * records the URLs it was asked for so a test can assert what the walk sent.
 */
function scriptedRequest(pages: Record<string, PaginatedPageResult>): {
  request: PageRequest;
  urls: string[];
} {
  const urls: string[] = [];
  const request: PageRequest = async (url) => {
    urls.push(url);
    const page = pages[url];
    if (!page) throw new Error(`unscripted URL: ${url}`);
    return page;
  };
  return { request, urls };
}

/** Names of the groups currently in the snapshot, sorted. */
async function storedGroupNames(): Promise<string[]> {
  const rows = await orgSnapshotStore.getCollection<{ profile?: { name?: string } }>(
    'groups',
    ORIGIN,
  );
  return rows.map((row) => row.profile?.name ?? '?').sort();
}

beforeEach(() => {
  tables.clear();
  control.failAll = false;
  vi.clearAllMocks();
});

describe('a completed full walk', () => {
  it('accumulates every page into the snapshot and marks the collection complete', async () => {
    const page2 = '/api/v1/groups?limit=200&after=cur1';
    const { request } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng'), group('00g2', 'Sales')],
        headers: linkTo(page2),
      },
      [`${page2}&expand=stats&expand=app`]: {
        success: true,
        data: [group('00g3', 'Support')],
        headers: {},
      },
    });

    const outcome = await runFullWalk(CHAIN_GROUPS, { origin: ORIGIN, request, now: NOW });

    expect(outcome).toMatchObject({ collection: 'groups', complete: true, written: 3, swept: 0 });
    await expect(storedGroupNames()).resolves.toEqual(['Eng', 'Sales', 'Support']);

    const meta = await orgSnapshotStore.getMeta('groups', ORIGIN);
    expect(meta).toMatchObject({
      complete: true,
      lastFullWalkAt: NOW,
      cursor: null,
      walkStartedAt: null,
      itemCount: 3,
    });
  });

  it('announces each page as it lands rather than once at the end', async () => {
    const page2 = '/api/v1/groups?limit=200&after=cur1';
    const { request } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng')],
        headers: linkTo(page2),
      },
      [`${page2}&expand=stats&expand=app`]: {
        success: true,
        data: [group('00g2', 'Sales')],
        headers: {},
      },
    });
    const onPage = vi.fn();

    await runFullWalk(CHAIN_GROUPS, { origin: ORIGIN, request, now: NOW, onPage });

    // This is the whole point of streaming: the first row is announced after the
    // first page, not after the last.
    expect(onPage.mock.calls).toEqual([
      ['groups', 1],
      ['groups', 2],
    ]);
  });

  it('announces a page only once its rows are readable from the store', async () => {
    const page2 = '/api/v1/groups?limit=200&after=cur1';
    const { request } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng')],
        headers: linkTo(page2),
      },
      [`${page2}&expand=stats&expand=app`]: {
        success: true,
        data: [group('00g2', 'Sales')],
        headers: {},
      },
    });
    // What a reader woken by the broadcast would find in the store at that moment.
    const storedAtAnnounce: number[] = [];
    const onPage = vi.fn(() => {
      storedAtAnnounce.push(tables.get('groups')?.size ?? 0);
    });

    await runFullWalk(CHAIN_GROUPS, { origin: ORIGIN, request, now: NOW, onPage });

    // A broadcast that outruns its write sends the panel to re-read a store that
    // does not have the page yet, and it paints one page behind.
    expect(storedAtAnnounce).toEqual([1, 2]);
  });

  it('writes each page and its resume point in one transaction, and reconciles in one pass', async () => {
    const page2 = '/api/v1/groups?limit=200&after=cur1';
    const { request } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng')],
        headers: linkTo(page2),
      },
      [`${page2}&expand=stats&expand=app`]: {
        success: true,
        data: [group('00g2', 'Sales')],
        headers: {},
      },
    });

    await runFullWalk(CHAIN_GROUPS, { origin: ORIGIN, request, now: NOW });

    // Two pages: one transaction each, carrying the rows and the cursor together,
    // plus one cursor pass that sweeps and counts. The only standalone meta
    // round-trips left are the walk's opening read, its start mark and its
    // completion stamp.
    expect(fakeDB.transaction).toHaveBeenCalledTimes(3);
    expect(fakeDB.get).toHaveBeenCalledTimes(3);
    expect(fakeDB.put).toHaveBeenCalledTimes(2);
    expect(fakeDB.getAllFromIndex).not.toHaveBeenCalled();
    expect(fakeDB.getAllKeysFromIndex).not.toHaveBeenCalled();
    const meta = await orgSnapshotStore.getMeta('groups', ORIGIN);
    expect(meta).toMatchObject({ complete: true, itemCount: 2, cursor: null });
  });

  it('advances the watermark to the newest lastUpdated it saw, whatever the page order', async () => {
    const page2 = '/api/v1/groups?limit=200&after=cur1';
    const { request } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng', '2026-08-24T11:00:00.000Z')],
        headers: linkTo(page2),
      },
      [`${page2}&expand=stats&expand=app`]: {
        success: true,
        data: [group('00g2', 'Sales', '2026-08-20T09:00:00.000Z')],
        headers: {},
      },
    });

    await runFullWalk(CHAIN_GROUPS, { origin: ORIGIN, request, now: NOW });

    expect((await orgSnapshotStore.getMeta('groups', ORIGIN)).watermark).toBe(
      '2026-08-24T11:00:00.000Z',
    );
  });

  it('re-appends the expand values Okta dropped from its next link', async () => {
    // Okta echoes `expand=stats` and is not guaranteed to echo `expand=app`.
    // Comparing by parameter *name* would see `expand` present and conclude
    // nothing was dropped, losing the source-app embed after the first page.
    const echoed = '/api/v1/groups?limit=200&after=cur1&expand=stats';
    const { request, urls } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng')],
        headers: linkTo(echoed),
      },
      [`${echoed}&expand=app`]: { success: true, data: [group('00g2', 'Sales')], headers: {} },
    });

    await runFullWalk(CHAIN_GROUPS, { origin: ORIGIN, request, now: NOW });

    expect(urls[1]).toBe(`${echoed}&expand=app`);
    // And it did not duplicate the one Okta did echo.
    expect(urls[1].match(/expand=stats/g)).toHaveLength(1);
  });

  it('drops a row with no usable id instead of failing the walk', async () => {
    const { request } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng'), { profile: { name: 'No id' } }],
        headers: {},
      },
    });

    const outcome = await runFullWalk(CHAIN_GROUPS, { origin: ORIGIN, request, now: NOW });

    expect(outcome.complete).toBe(true);
    await expect(storedGroupNames()).resolves.toEqual(['Eng']);
  });
});

describe('reconciliation', () => {
  it('sweeps a group that Okta no longer returns', async () => {
    const first = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng'), group('00g2', 'Sales')],
        headers: {},
      },
    });
    await runFullWalk(CHAIN_GROUPS, { origin: ORIGIN, request: first.request, now: NOW });
    await expect(storedGroupNames()).resolves.toEqual(['Eng', 'Sales']);

    // Sales was deleted in Okta. No `lastUpdated` can express that, so only a
    // completed walk can conclude it.
    const second = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: { success: true, data: [group('00g1', 'Eng')], headers: {} },
    });
    const outcome = await runFullWalk(CHAIN_GROUPS, {
      origin: ORIGIN,
      request: second.request,
      now: NOW + 60_000,
    });

    expect(outcome.swept).toBe(1);
    await expect(storedGroupNames()).resolves.toEqual(['Eng']);
    expect((await orgSnapshotStore.getMeta('groups', ORIGIN)).itemCount).toBe(1);
  });

  it('keeps a row the walk re-returned unchanged', async () => {
    const pages = {
      [CHAIN_GROUPS.firstUrl]: { success: true, data: [group('00g1', 'Eng')], headers: {} },
    };
    await runFullWalk(CHAIN_GROUPS, {
      origin: ORIGIN,
      request: scriptedRequest(pages).request,
      now: NOW,
    });
    const outcome = await runFullWalk(CHAIN_GROUPS, {
      origin: ORIGIN,
      request: scriptedRequest(pages).request,
      now: NOW + 60_000,
    });

    expect(outcome.swept).toBe(0);
    await expect(storedGroupNames()).resolves.toEqual(['Eng']);
  });
});

describe('a walk that did not finish', () => {
  it('keeps the rows it got, sweeps nothing, and does not present as complete', async () => {
    const page2 = '/api/v1/groups?limit=200&after=cur1';
    const { request } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng')],
        headers: linkTo(page2),
      },
      [`${page2}&expand=stats&expand=app`]: { success: false, error: 'rate limited' },
    });

    const outcome = await runFullWalk(CHAIN_GROUPS, { origin: ORIGIN, request, now: NOW });

    expect(outcome).toMatchObject({ complete: false, swept: 0 });
    expect(outcome.error).toBe('rate limited');
    // Page 1's rows are real and are kept — but sweeping here would delete every
    // group the unreached pages would have returned.
    await expect(storedGroupNames()).resolves.toEqual(['Eng']);

    const meta = await orgSnapshotStore.getMeta('groups', ORIGIN);
    expect(meta.complete).toBe(false);
    // The resume point survives, and so does the mark that makes resuming sweep
    // correctly.
    expect(meta.cursor).toBe(`${page2}&expand=stats&expand=app`);
    expect(meta.walkStartedAt).toBe(NOW);
  });

  it("carries the failing page's HTTP status, so a 403 is distinguishable from a 429 (D-068)", async () => {
    // Two walks that both stop early must be distinguishable: a permissions
    // failure and a rate limit call for different admin-facing copy (D-166),
    // and the message string cannot carry that.
    const page2 = '/api/v1/groups?limit=200&after=cur1';
    const { request: forbidden } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng')],
        headers: linkTo(page2),
      },
      [`${page2}&expand=stats&expand=app`]: { success: false, error: 'Forbidden', status: 403 },
    });
    const forbiddenOutcome = await runFullWalk(CHAIN_GROUPS, {
      origin: ORIGIN,
      request: forbidden,
      now: NOW,
    });
    expect(forbiddenOutcome.status).toBe(403);

    const { request: rateLimited } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng')],
        headers: linkTo(page2),
      },
      [`${page2}&expand=stats&expand=app`]: {
        success: false,
        error: 'rate limited',
        status: 429,
      },
    });
    const rateLimitedOutcome = await runFullWalk(CHAIN_GROUPS, {
      origin: ORIGIN,
      request: rateLimited,
      now: NOW,
    });
    expect(rateLimitedOutcome.status).toBe(429);
    expect(rateLimitedOutcome.status).not.toBe(forbiddenOutcome.status);
  });

  it('resumes from the cursor and still sweeps what the interrupted pages had returned', async () => {
    // Seed a stale row from an older walk. It must be swept when the resumed
    // walk completes, even though the resumed portion never returned it — which
    // is exactly what a seen-id set, lost with the interrupted run, could not do.
    await orgSnapshotStore.upsertMany(
      'groups',
      ORIGIN,
      [{ id: '00gOLD', entity: group('00gOLD', 'Deleted') }],
      NOW - 100_000,
    );

    const page2 = '/api/v1/groups?limit=200&after=cur1';
    const failing = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng')],
        headers: linkTo(page2),
      },
      [`${page2}&expand=stats&expand=app`]: { success: false, error: 'worker suspended' },
    });
    await runFullWalk(CHAIN_GROUPS, { origin: ORIGIN, request: failing.request, now: NOW });

    // The retry starts at the cursor, not at the collection's first URL.
    const resumed = scriptedRequest({
      [`${page2}&expand=stats&expand=app`]: {
        success: true,
        data: [group('00g2', 'Sales')],
        headers: {},
      },
    });
    const outcome = await runFullWalk(CHAIN_GROUPS, {
      origin: ORIGIN,
      request: resumed.request,
      now: NOW + 60_000,
    });

    expect(resumed.urls).toEqual([`${page2}&expand=stats&expand=app`]);
    expect(outcome.complete).toBe(true);
    // Page 1's row survives the sweep (it carries the same mark); the stale row
    // from the older walk does not.
    expect(outcome.swept).toBe(1);
    await expect(storedGroupNames()).resolves.toEqual(['Eng', 'Sales']);
  });
});

describe('syncOrg', () => {
  it('walks the collections concurrently rather than one after the other', async () => {
    const inFlight: string[] = [];
    let releaseGroups: () => void = () => {};
    const groupsHeld = new Promise<void>((resolve) => {
      releaseGroups = resolve;
    });

    const request: PageRequest = async (url) => {
      inFlight.push(url);
      if (url === CHAIN_GROUPS.firstUrl) {
        // Hold the groups walk open. If the two walks were sequential, the rules
        // request could never be issued while this one is still pending.
        await groupsHeld;
        return { success: true, data: [group('00g1', 'Eng')], headers: {} };
      }
      return {
        success: true,
        data: [{ id: '0pr1', name: 'By dept', status: 'ACTIVE' }],
        headers: {},
      };
    };

    const running = syncOrg({ origin: ORIGIN, request, now: NOW }, CHAIN_SPECS);
    await vi.waitFor(() => expect(inFlight).toContain(RULES_SPEC.firstUrl));
    releaseGroups();

    const outcomes = await running;
    expect(outcomes.map((o) => [o.collection, o.complete])).toEqual([
      ['groups', true],
      ['rules', true],
      ['apps', true],
      ['appGroups', true],
    ]);
    await expect(orgSnapshotStore.countCollection('rules', ORIGIN)).resolves.toBe(1);
  });

  it('waits for the app inventory before deriving which apps to walk', async () => {
    // `appGroups` decides what to walk by reading the apps collection, so
    // running it alongside that walk would have it ask a cold store and record
    // an empty fan-out as a success.
    const order: string[] = [];
    const request: PageRequest = async (url) => {
      order.push(url);
      if (url === CHAIN_APPS.firstUrl) {
        return {
          success: true,
          data: [{ id: '0oaA', label: 'Payroll', features: ['GROUP_PUSH'] }],
          headers: {},
        };
      }
      if (url.startsWith('/api/v1/apps/0oaA/groups')) {
        return { success: true, data: [{ id: '00g1' }], headers: {} };
      }
      return { success: true, data: [], headers: {} };
    };

    const outcomes = await syncOrg({ origin: ORIGIN, request, now: NOW }, CHAIN_SPECS);

    // The fan-out was derived from the inventory this same pass had just written.
    expect(order.indexOf('/api/v1/apps/0oaA/groups?limit=200')).toBeGreaterThan(
      order.indexOf(CHAIN_APPS.firstUrl),
    );
    expect(outcomes.find((o) => o.collection === 'appGroups')).toMatchObject({
      complete: true,
      written: 1,
    });
    await expect(orgSnapshotStore.getIds('appGroups', ORIGIN)).resolves.toEqual(
      new Set(['0oaA::00g1']),
    );
  });

  it('starts the fan-out as soon as the app inventory lands, without waiting on groups', async () => {
    const urls: string[] = [];
    let releaseGroups: () => void = () => {};
    const groupsHeld = new Promise<void>((resolve) => {
      releaseGroups = resolve;
    });
    const request: PageRequest = async (url) => {
      urls.push(url);
      if (url === CHAIN_GROUPS.firstUrl) {
        await groupsHeld;
        return { success: true, data: [group('00g1', 'Eng')], headers: {} };
      }
      if (url === CHAIN_APPS.firstUrl) {
        return {
          success: true,
          data: [{ id: '0oaA', label: 'Payroll', features: ['GROUP_PUSH'] }],
          headers: {},
        };
      }
      if (url.startsWith('/api/v1/apps/0oaA/groups')) {
        return { success: true, data: [{ id: '00g1' }], headers: {} };
      }
      return { success: true, data: [], headers: {} };
    };

    const running = syncOrg({ origin: ORIGIN, request, now: NOW }, CHAIN_SPECS);
    // The apps answered with a push-enabled app, so the shard set is known; a
    // groups walk still in flight has nothing to add to it.
    await vi.waitFor(() => expect(urls).toContain('/api/v1/apps/0oaA/groups?limit=200'));
    releaseGroups();

    const outcomes = await running;
    // The outcome order callers read is unchanged: independent first.
    expect(outcomes.map((o) => [o.collection, o.complete])).toEqual([
      ['groups', true],
      ['rules', true],
      ['apps', true],
      ['appGroups', true],
    ]);
  });

  it('waits for the groups walk only when it must derive the fan-out from groups', async () => {
    const urls: string[] = [];
    let releaseGroups: () => void = () => {};
    const groupsHeld = new Promise<void>((resolve) => {
      releaseGroups = resolve;
    });
    const appGroup = {
      ...group('00gAPP', 'Pushed'),
      type: 'APP_GROUP',
      source: { id: '0oaS' },
    };
    const request: PageRequest = async (url) => {
      urls.push(url);
      if (url === CHAIN_GROUPS.firstUrl) {
        await groupsHeld;
        return { success: true, data: [appGroup], headers: {} };
      }
      if (url === CHAIN_APPS.firstUrl) {
        // No app reports the push feature, so the app set comes from the groups.
        return { success: true, data: [{ id: '0oaS', label: 'Source' }], headers: {} };
      }
      if (url.startsWith('/api/v1/apps/0oaS/groups')) {
        return { success: true, data: [{ id: '00gAPP' }], headers: {} };
      }
      return { success: true, data: [], headers: {} };
    };

    const running = syncOrg({ origin: ORIGIN, request, now: NOW }, CHAIN_SPECS);
    await vi.waitFor(() => expect(urls).toContain(RULES_SPEC.firstUrl));
    await vi.waitFor(() => expect(urls).toContain(CHAIN_APPS.firstUrl));
    // Let everything not blocked on groups run to quiescence.
    for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
    expect(urls.some((url) => url.startsWith('/api/v1/apps/0oaS/groups'))).toBe(false);

    releaseGroups();
    const outcomes = await running;

    expect(urls).toContain('/api/v1/apps/0oaS/groups?limit=200');
    expect(outcomes.find((o) => o.collection === 'appGroups')).toMatchObject({
      complete: true,
      written: 1,
    });
  });

  it('retries rather than recording an empty fan-out when the inventory is cold', async () => {
    // A failed apps walk leaves nothing to derive shards from. Concluding "no app
    // pushes groups" from that would satisfy the collection for its whole refresh
    // interval on the strength of a request that failed.
    const request: PageRequest = async (url) => {
      if (url === CHAIN_APPS.firstUrl) return { success: false, error: 'apps unavailable' };
      return { success: true, data: [], headers: {} };
    };

    const outcomes = await syncOrg({ origin: ORIGIN, request, now: NOW }, CHAIN_SPECS);

    expect(outcomes.find((o) => o.collection === 'appGroups')).toMatchObject({ complete: false });
    const meta = await orgSnapshotStore.getMeta('appGroups', ORIGIN);
    expect(meta.complete).toBe(false);
    expect(meta.lastFullWalkAt).toBeNull();
  });

  it('reports each collection as it settles, not once the slowest has', async () => {
    let releaseApps = (): void => undefined;
    const appsHeld = new Promise<void>((resolve) => (releaseApps = resolve));
    const request: PageRequest = async (url) => {
      if (url === CHAIN_APPS.firstUrl) await appsHeld;
      return { success: true, data: [], headers: {} };
    };
    const settled: string[] = [];
    const running = syncOrg(
      {
        origin: ORIGIN,
        request,
        now: NOW,
        onCollectionSettled: (outcome) => settled.push(outcome.collection),
      },
      CHAIN_SPECS,
    );

    await vi.waitFor(() => expect(settled).toEqual(expect.arrayContaining(['groups', 'rules'])));
    expect(settled).not.toContain('apps');

    releaseApps();
    await running;
    expect([...settled].sort()).toEqual(['appGroups', 'apps', 'groups', 'rules']);
  });

  it('lands the collections that succeeded when one of them fails', async () => {
    const request: PageRequest = async (url) => {
      if (url === CHAIN_GROUPS.firstUrl) return { success: false, error: 'groups unavailable' };
      return {
        success: true,
        data: [{ id: '0pr1', name: 'By dept', status: 'ACTIVE' }],
        headers: {},
      };
    };

    const outcomes = await syncOrg({ origin: ORIGIN, request, now: NOW }, CHAIN_SPECS);

    expect(outcomes[0]).toMatchObject({ collection: 'groups', complete: false });
    expect(outcomes[1]).toMatchObject({ collection: 'rules', complete: true });
    await expect(orgSnapshotStore.countCollection('rules', ORIGIN)).resolves.toBe(1);
  });
});

// The cheap modes. A delta sees creates and edits but cannot see a deletion;
// the drift check is the one-request backstop that catches exactly that, and
// escalates. These pin both halves, plus the probe that refuses to trust a
// `search` filter Okta may have silently ignored.

/** `limit=1`, no expands — the drift check only wants the count header. */
const COUNT_URL = '/api/v1/groups?limit=1';

/** The support probe: a watermark no row can be newer than. */
const PROBE_URL = `/api/v1/groups?${new URLSearchParams({
  limit: '1',
  search: 'lastUpdated gt "9999-01-01T00:00:00.000Z"',
}).toString()}`;

/** The delta listing: the canonical first page, filtered by watermark. */
function deltaUrlFor(watermark: string): string {
  return `${CHAIN_GROUPS.firstUrl}&search=${encodeURIComponent(`lastUpdated gt "${watermark}"`)}`;
}

const WATERMARK = '2026-08-20T09:00:00.000Z';

/**
 * Put the groups collection in the state a completed walk would have left it,
 * so the freshness ladder has something to reason about.
 *
 * `parseVersion` is stamped to the spec's, because that is what a walk by this
 * build leaves behind; without it every case below would escalate to a full walk
 * before reaching the rung it is about. The version-mismatch cases override it.
 */
async function seedSyncedCollection(
  rows: ReturnType<typeof group>[],
  meta: Record<string, unknown> = {},
): Promise<void> {
  await orgSnapshotStore.upsertMany(
    'groups',
    ORIGIN,
    rows.map((row) => ({ id: row.id, entity: row })),
    NOW,
  );
  await orgSnapshotStore.patchMeta('groups', ORIGIN, {
    complete: true,
    lastFullWalkAt: NOW,
    lastDeltaAt: NOW,
    watermark: WATERMARK,
    itemCount: rows.length,
    cursor: null,
    walkStartedAt: null,
    deltaSupported: true,
    parseVersion: CHAIN_GROUPS.parseVersion,
    ...meta,
  });
}

describe('delta sync', () => {
  it('refuses to trust a search filter the org silently ignored, and full-walks instead', async () => {
    await seedSyncedCollection([group('00g1', 'Eng')], { deltaSupported: null });
    const { request, urls } = scriptedRequest({
      // The org answered 200 and returned everything — i.e. it ignored `search`.
      [PROBE_URL]: { success: true, data: [], headers: { 'x-total-count': '1' } },
      [CHAIN_GROUPS.firstUrl]: { success: true, data: [group('00g1', 'Eng')], headers: {} },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    expect(outcome.mode).toBe('full');
    expect(urls).toContain(CHAIN_GROUPS.firstUrl);
    // Recorded, so the org is never asked to prove it twice.
    const meta = await orgSnapshotStore.getMeta('groups', ORIGIN);
    expect(meta.deltaSupported).toBe(false);
  });

  it('treats an unanswerable probe as unsupported rather than as support', async () => {
    await seedSyncedCollection([group('00g1', 'Eng')], { deltaSupported: null });
    const { request } = scriptedRequest({
      // No `x-total-count` at all: the org did not say whether it filtered.
      [PROBE_URL]: { success: true, data: [], headers: {} },
      [CHAIN_GROUPS.firstUrl]: { success: true, data: [group('00g1', 'Eng')], headers: {} },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    expect(outcome.mode).toBe('full');
    await expect(
      orgSnapshotStore.getMeta('groups', ORIGIN).then((m) => m.deltaSupported),
    ).resolves.toBe(false);
  });

  it('fetches only what changed, and leaves untouched rows alone', async () => {
    await seedSyncedCollection([group('00g1', 'Eng'), group('00g2', 'Sales')]);
    const { request, urls } = scriptedRequest({
      [deltaUrlFor(WATERMARK)]: {
        success: true,
        data: [
          group('00g2', 'Sales EMEA', '2026-08-24T10:00:00.000Z'),
          group('00g3', 'Support', '2026-08-24T11:00:00.000Z'),
        ],
        headers: {},
      },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    expect(outcome).toMatchObject({ mode: 'delta', complete: true, written: 2, swept: 0 });
    // 'Eng' was never returned by the delta — and a filtered listing is no
    // evidence at all about the rows it excluded, so it must survive.
    await expect(storedGroupNames()).resolves.toEqual(['Eng', 'Sales EMEA', 'Support']);
    // One request, not a walk.
    expect(urls).toEqual([deltaUrlFor(WATERMARK)]);

    const meta = await orgSnapshotStore.getMeta('groups', ORIGIN);
    expect(meta.watermark).toBe('2026-08-24T11:00:00.000Z');
    expect(meta.lastDeltaAt).toBe(NOW + 1000);
    expect(meta.itemCount).toBe(3);
  });

  it('leaves the snapshot whole and retryable when the delta request fails', async () => {
    await seedSyncedCollection([group('00g1', 'Eng')]);
    const { request } = scriptedRequest({
      [deltaUrlFor(WATERMARK)]: { success: false, error: 'delta unavailable' },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    expect(outcome).toMatchObject({ mode: 'delta', complete: true, error: 'delta unavailable' });
    // Still whole as of the last full walk — just no fresher than it was.
    const meta = await orgSnapshotStore.getMeta('groups', ORIGIN);
    expect(meta.complete).toBe(true);
    expect(meta.lastDeltaAt).toBe(NOW);
    await expect(storedGroupNames()).resolves.toEqual(['Eng']);
  });
});

describe('drift check', () => {
  /** Far enough past the last check that a drift check is owed. */
  const LATER = NOW + 16 * 60 * 1000;

  it('catches a deletion a delta could never see, and escalates to a full walk', async () => {
    await seedSyncedCollection([group('00g1', 'Eng'), group('00g2', 'Sales')]);
    const { request, urls } = scriptedRequest({
      // Okta says one; the snapshot holds two. Something was deleted.
      [COUNT_URL]: { success: true, data: [], headers: { 'x-total-count': '1' } },
      [CHAIN_GROUPS.firstUrl]: { success: true, data: [group('00g1', 'Eng')], headers: {} },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, { origin: ORIGIN, request, now: LATER });

    expect(outcome.mode).toBe('full');
    expect(outcome.swept).toBe(1);
    await expect(storedGroupNames()).resolves.toEqual(['Eng']);
    expect(urls[0]).toBe(COUNT_URL);
  });

  it('escalates when the org does not answer the count question at all', async () => {
    await seedSyncedCollection([group('00g1', 'Eng')]);
    const { request } = scriptedRequest({
      [COUNT_URL]: { success: true, data: [], headers: {} },
      [CHAIN_GROUPS.firstUrl]: { success: true, data: [group('00g1', 'Eng')], headers: {} },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, { origin: ORIGIN, request, now: LATER });

    // An absent header is not agreement: treating it as agreement would let a
    // diverged snapshot escape a full walk indefinitely.
    expect(outcome.mode).toBe('full');
  });

  it('still runs the delta when the counts agree, because an edit moves no count', async () => {
    await seedSyncedCollection([group('00g1', 'Eng')]);
    const { request, urls } = scriptedRequest({
      [COUNT_URL]: { success: true, data: [], headers: { 'x-total-count': '1' } },
      [deltaUrlFor(WATERMARK)]: {
        success: true,
        data: [group('00g1', 'Engineering', '2026-08-24T12:00:00.000Z')],
        headers: {},
      },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, { origin: ORIGIN, request, now: LATER });

    expect(outcome.mode).toBe('delta');
    await expect(storedGroupNames()).resolves.toEqual(['Engineering']);
    // Two requests total — and never the full listing.
    expect(urls).toEqual([COUNT_URL, deltaUrlFor(WATERMARK)]);
  });
});

describe('the freshness ladder', () => {
  it('does nothing for a snapshot that is complete, fresh and has no watermark', async () => {
    await seedSyncedCollection([], { watermark: null, itemCount: 0 });
    const { request, urls } = scriptedRequest({});

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    expect(outcome).toMatchObject({ mode: 'none', complete: true, written: 0 });
    expect(urls).toEqual([]);
  });

  it('walks in full when forced, however fresh the snapshot is', async () => {
    await seedSyncedCollection([group('00g1', 'Eng')]);
    const { request, urls } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng'), group('00g2', 'Sales')],
        headers: {},
      },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
      force: true,
    });

    // Refresh means Refresh: no probe, no count check, no delta.
    expect(outcome.mode).toBe('full');
    expect(urls).toEqual([CHAIN_GROUPS.firstUrl]);
    await expect(storedGroupNames()).resolves.toEqual(['Eng', 'Sales']);
  });

  it('full-walks a collection whose last walk was interrupted, rather than topping it up', async () => {
    await seedSyncedCollection([group('00g1', 'Eng')], {
      complete: false,
      // Exactly what an interrupted walk stores: the next link with the
      // expands already re-applied.
      cursor: '/api/v1/groups?limit=200&after=cur1&expand=stats&expand=app',
      walkStartedAt: NOW,
    });
    const { request } = scriptedRequest({
      '/api/v1/groups?limit=200&after=cur1&expand=stats&expand=app': {
        success: true,
        data: [group('00g2', 'Sales')],
        headers: {},
      },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    // A delta over a half-built snapshot would leave the unwalked pages missing
    // forever while every later check reported agreement.
    expect(outcome.mode).toBe('full');
    expect(outcome.complete).toBe(true);
  });
});

describe('the parse version', () => {
  it('serves a snapshot at the current version from cache, never re-walking it', async () => {
    // The control case for the two below: complete, fresh, delta-capable, and
    // recorded at the version this build walks. Nothing about it is re-fetched.
    await seedSyncedCollection([group('00g1', 'Eng')]);
    const { request, urls } = scriptedRequest({
      [deltaUrlFor(WATERMARK)]: { success: true, data: [], headers: {} },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    // The cheap rung, and the full listing never requested.
    expect(outcome.mode).toBe('delta');
    expect(urls).toEqual([deltaUrlFor(WATERMARK)]);
    await expect(storedGroupNames()).resolves.toEqual(['Eng']);
  });

  it('re-walks a collection whose stored rows were written by an older parser', async () => {
    // Everything here says "leave me alone": complete, walked seconds ago, a
    // watermark to delta from, and a proven delta filter. The only thing wrong
    // with it is that the walk that wrote it asked Okta a different question.
    await seedSyncedCollection([group('00g1', 'Eng')], { parseVersion: 0 });
    const { request, urls } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng'), group('00g2', 'Sales')],
        headers: {},
      },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    // A mismatch outranks every cheap rung: no count probe, no delta listing,
    // just the full walk. A delta only rewrites rows Okta reports as changed, so
    // it could never repair a row that is merely old-shaped.
    expect(outcome.mode).toBe('full');
    expect(urls).toEqual([CHAIN_GROUPS.firstUrl]);
    await expect(storedGroupNames()).resolves.toEqual(['Eng', 'Sales']);
  });

  it('re-walks a collection that has never recorded a version at all', async () => {
    // Rows written before parse versioning, whose meta has no such field. One
    // upgrade walk each, once.
    await seedSyncedCollection([group('00g1', 'Eng')], { parseVersion: undefined });
    const stored = await orgSnapshotStore.getMeta('groups', ORIGIN);
    expect(stored.parseVersion ?? null).toBeNull();

    const { request } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: { success: true, data: [group('00g1', 'Eng')], headers: {} },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    expect(outcome.mode).toBe('full');
  });

  it('records the new version once the upgrade walk completes, and stops re-walking', async () => {
    await seedSyncedCollection([group('00g1', 'Eng')], { parseVersion: 0 });
    const pages = {
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng')],
        headers: {},
      },
    };

    await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request: scriptedRequest(pages).request,
      now: NOW + 1000,
    });

    expect((await orgSnapshotStore.getMeta('groups', ORIGIN)).parseVersion).toBe(
      CHAIN_GROUPS.parseVersion,
    );

    // The upgrade is once, not every attempt — that distinction is the whole
    // cost argument for putting the version on the spec rather than globally.
    const second = scriptedRequest({
      [deltaUrlFor(WATERMARK)]: { success: true, data: [], headers: {} },
    });
    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request: second.request,
      now: NOW + 2000,
    });

    expect(outcome.mode).toBe('delta');
    expect(second.urls).not.toContain(CHAIN_GROUPS.firstUrl);
  });

  it('leaves the old version in place when the upgrade walk is interrupted', async () => {
    // Half a collection at the new version would mark itself upgraded and never
    // revisit the pages it did not reach.
    await seedSyncedCollection([group('00g1', 'Eng')], { parseVersion: 0 });
    const page2 = '/api/v1/groups?limit=200&after=cur1';
    const { request } = scriptedRequest({
      [CHAIN_GROUPS.firstUrl]: {
        success: true,
        data: [group('00g1', 'Eng')],
        headers: linkTo(page2),
      },
      [`${page2}&expand=stats&expand=app`]: { success: false, error: 'rate limited' },
    });

    const outcome = await syncCollection(CHAIN_GROUPS, {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    expect(outcome.complete).toBe(false);
    expect((await orgSnapshotStore.getMeta('groups', ORIGIN)).parseVersion).toBe(0);
  });

  it('keeps serving the old rows while the upgrade walk runs, rather than clearing them', async () => {
    // Deleting on a bump would turn every field addition into a cold load, with
    // the panel painting nothing while the walk runs.
    await seedSyncedCollection([group('00g1', 'Eng')], { parseVersion: 0 });
    let duringWalk: string[] = [];
    const request: PageRequest = async (url) => {
      duringWalk = await storedGroupNames();
      if (url !== CHAIN_GROUPS.firstUrl) throw new Error(`unscripted URL: ${url}`);
      return { success: true, data: [group('00g1', 'Engineering')], headers: {} };
    };

    await syncCollection(CHAIN_GROUPS, { origin: ORIGIN, request, now: NOW + 1000 });

    expect(duringWalk).toEqual(['Eng']);
    await expect(storedGroupNames()).resolves.toEqual(['Engineering']);
  });
});

// Sharded walks: N listings that together are the collection. Modelled on a
// minimal spec rather than on `APP_CHAIN_GROUPS`, so these pin the engine and
// stay true whatever shards a real collection chooses.

/** One assignment row, shaped like `/api/v1/apps/{id}/groups` returns it. */
const assignmentSchema = z.object({ id: z.string() }).passthrough();

/** A shard's listing URL, matching the shape a real fan-out spec would build. */
const shardUrl = (appId: string): string => `/api/v1/apps/${appId}/groups?limit=200`;

/**
 * A fan-out spec over `apps`, keyed so two apps assigning the same group do not
 * collide. `apps` is borrowed purely as a store to write into.
 */
function shardedSpec(appIds: string[]): CollectionSpec<{ id: string }> {
  return {
    collection: 'apps',
    firstUrl: '/api/v1/apps?limit=200',
    schema: assignmentSchema,
    parseVersion: 1,
    context: 'GET /api/v1/apps/{id}/groups',
    shards: async () => appIds.map((key) => ({ key, firstUrl: shardUrl(key) })),
    identify: (row, shard) => {
      const id = (row as { id?: unknown }).id;
      if (typeof id !== 'string' || !shard) return null;
      return { id: `${shard.key}::${id}` };
    },
    refreshIntervalMs: 6 * 60 * 60 * 1000,
  };
}

/** Every stored row key for the fan-out's collection, sorted. */
async function storedShardKeys(): Promise<string[]> {
  return [...(await orgSnapshotStore.getIds('apps', ORIGIN))].sort();
}

describe('a sharded walk', () => {
  it('keys rows by shard, so one group assigned to two apps is not one row', async () => {
    // The trap this exists for: Okta returns the assigned *group's* id as the
    // assignment id, so without the shard prefix both apps write `[origin,
    // 00g1]` and the second silently overwrites the first — an app's push
    // mappings vanishing because another app happened to share a group.
    const { request } = scriptedRequest({
      [shardUrl('0oaA')]: { success: true, data: [{ id: '00g1' }], headers: {} },
      [shardUrl('0oaB')]: { success: true, data: [{ id: '00g1' }], headers: {} },
    });

    const outcome = await runShardedWalk(shardedSpec(['0oaA', '0oaB']), {
      origin: ORIGIN,
      request,
      now: NOW,
    });

    expect(outcome).toMatchObject({ complete: true, written: 2, swept: 0 });
    await expect(storedShardKeys()).resolves.toEqual(['0oaA::00g1', '0oaB::00g1']);
  });

  it('keeps four listings in flight while one shard is slow, rather than waiting on it', async () => {
    const ids = ['0oa1', '0oa2', '0oa3', '0oa4', '0oa5', '0oa6', '0oa7'];
    const urls: string[] = [];
    let active = 0;
    let peak = 0;
    let releaseSlow: () => void = () => {};
    const slowHeld = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    const request: PageRequest = async (url) => {
      urls.push(url);
      active += 1;
      peak = Math.max(peak, active);
      if (url === shardUrl('0oa1')) await slowHeld;
      else await new Promise((resolve) => setTimeout(resolve, 0));
      active -= 1;
      return { success: true, data: [{ id: '00g1' }], headers: {} };
    };

    const running = runShardedWalk(shardedSpec(ids), { origin: ORIGIN, request, now: NOW });
    // Lockstep batches would hold shards 5–7 behind the slow first one; a rolling
    // pool refills each seat as it frees.
    await vi.waitFor(() => expect(urls).toContain(shardUrl('0oa7')));
    releaseSlow();

    const outcome = await running;
    expect(peak).toBe(4);
    expect(outcome).toMatchObject({ complete: true, written: 7 });
  });

  it('announces each shard only once its rows are readable from the store', async () => {
    const { request } = scriptedRequest({
      [shardUrl('0oaA')]: { success: true, data: [{ id: '00g1' }], headers: {} },
      [shardUrl('0oaB')]: { success: true, data: [{ id: '00g2' }], headers: {} },
    });
    const announced: Array<[number, number]> = [];
    const onPage = vi.fn((_collection: string, written: number) => {
      announced.push([written, tables.get('apps')?.size ?? 0]);
    });

    await runShardedWalk(shardedSpec(['0oaA', '0oaB']), {
      origin: ORIGIN,
      request,
      now: NOW,
      onPage,
    });

    // Every announcement's count is already in the store when it is made.
    expect(announced.length).toBeGreaterThan(0);
    for (const [written, stored] of announced) expect(stored).toBe(written);
    expect(announced.at(-1)).toEqual([2, 2]);
  });

  it('sweeps nothing and stays incomplete when a shard fails', async () => {
    const spec = shardedSpec(['0oaA', '0oaB']);
    const first = scriptedRequest({
      [shardUrl('0oaA')]: { success: true, data: [{ id: '00g1' }], headers: {} },
      [shardUrl('0oaB')]: { success: true, data: [{ id: '00g2' }], headers: {} },
    });
    await runShardedWalk(spec, { origin: ORIGIN, request: first.request, now: NOW });

    // Second walk: one listing fails. Its rows are still real, and a fan-out
    // missing a leg is missing rows — not looking at deletions.
    const second: PageRequest = async (url) => {
      if (url === shardUrl('0oaB')) throw new Error('rate limited');
      return { success: true, data: [{ id: '00g1' }], headers: {} };
    };
    const outcome = await runShardedWalk(spec, {
      origin: ORIGIN,
      request: second,
      now: NOW + 1000,
    });

    expect(outcome).toMatchObject({ complete: false, swept: 0 });
    // 0oaB's row survives: sweeping it would have deleted a live app's
    // assignments because one request failed.
    await expect(storedShardKeys()).resolves.toEqual(['0oaA::00g1', '0oaB::00g2']);
    const meta = await orgSnapshotStore.getMeta('apps', ORIGIN);
    expect(meta.complete).toBe(false);
    // Only the shard that succeeded is recorded, so the retry is targeted.
    expect(meta.completedShards).toEqual(['0oaA']);
  });

  it('resumes without re-requesting the shards it already finished', async () => {
    const spec = shardedSpec(['0oaA', '0oaB']);
    const failing: PageRequest = async (url) => {
      if (url === shardUrl('0oaB')) throw new Error('suspended');
      return { success: true, data: [{ id: '00g1' }], headers: {} };
    };
    await runShardedWalk(spec, { origin: ORIGIN, request: failing, now: NOW });

    const retry = scriptedRequest({
      [shardUrl('0oaB')]: { success: true, data: [{ id: '00g2' }], headers: {} },
    });
    const outcome = await runShardedWalk(spec, {
      origin: ORIGIN,
      request: retry.request,
      now: NOW + 1000,
    });

    // 0oaA is not asked for again — that is the whole point of the resume unit.
    expect(retry.urls).toEqual([shardUrl('0oaB')]);
    expect(outcome).toMatchObject({ complete: true, swept: 0 });
    await expect(storedShardKeys()).resolves.toEqual(['0oaA::00g1', '0oaB::00g2']);
    // Finished: the resume record is cleared so the next walk starts fresh.
    const meta = await orgSnapshotStore.getMeta('apps', ORIGIN);
    expect(meta.completedShards).toEqual([]);
    expect(meta.walkStartedAt).toBeNull();
  });

  it('sweeps an app that has dropped out of the org entirely', async () => {
    const first = scriptedRequest({
      [shardUrl('0oaA')]: { success: true, data: [{ id: '00g1' }], headers: {} },
      [shardUrl('0oaB')]: { success: true, data: [{ id: '00g2' }], headers: {} },
    });
    await runShardedWalk(shardedSpec(['0oaA', '0oaB']), {
      origin: ORIGIN,
      request: first.request,
      now: NOW,
    });

    // 0oaB is gone, so it is not in the shard list and never gets re-marked.
    // The shared mark is what lets one sweep notice that.
    const second = scriptedRequest({
      [shardUrl('0oaA')]: { success: true, data: [{ id: '00g1' }], headers: {} },
    });
    const outcome = await runShardedWalk(shardedSpec(['0oaA']), {
      origin: ORIGIN,
      request: second.request,
      now: NOW + 1000,
    });

    expect(outcome).toMatchObject({ complete: true, swept: 1 });
    await expect(storedShardKeys()).resolves.toEqual(['0oaA::00g1']);
  });

  it('records that it has no cheap mode, so the ladder gates it on its interval', async () => {
    const spec = shardedSpec(['0oaA']);
    const { request } = scriptedRequest({
      [shardUrl('0oaA')]: { success: true, data: [{ id: '00g1' }], headers: {} },
    });
    await runShardedWalk(spec, { origin: ORIGIN, request, now: NOW });

    // There is no org-wide count to drift-check a fan-out against and no listing
    // to filter by `lastUpdated`, so this is written rather than probed.
    const meta = await orgSnapshotStore.getMeta('apps', ORIGIN);
    expect(meta.deltaSupported).toBe(false);

    // And `syncCollection` therefore leaves it alone until the spec's interval
    // elapses, rather than re-walking every shard on every attempt.
    const idle = scriptedRequest({});
    const outcome = await syncCollection(spec, {
      origin: ORIGIN,
      request: idle.request,
      now: NOW + 60_000,
    });
    expect(outcome.mode).toBe('none');
    expect(idle.urls).toEqual([]);
  });

  it('reports a failure to discover its shards rather than sweeping the collection', async () => {
    const first = scriptedRequest({
      [shardUrl('0oaA')]: { success: true, data: [{ id: '00g1' }], headers: {} },
    });
    await runShardedWalk(shardedSpec(['0oaA']), {
      origin: ORIGIN,
      request: first.request,
      now: NOW,
    });

    const spec: CollectionSpec<{ id: string }> = {
      ...shardedSpec(['0oaA']),
      shards: async () => {
        throw new Error('inventory unreadable');
      },
    };
    const outcome = await runShardedWalk(spec, {
      origin: ORIGIN,
      request: first.request,
      now: NOW + 1000,
    });

    // An empty shard list must never be inferred from a failure to read one —
    // that would sweep the entire collection.
    expect(outcome).toMatchObject({ complete: false, written: 0, swept: 0 });
    await expect(storedShardKeys()).resolves.toEqual(['0oaA::00g1']);
  });
});

describe('the parse version, on a fan-out', () => {
  /** The state a completed fan-out leaves, at a chosen parse version. */
  async function seedCompletedFanOut(parseVersion: number | null): Promise<void> {
    await orgSnapshotStore.patchMeta('apps', ORIGIN, {
      complete: true,
      lastFullWalkAt: NOW,
      cursor: null,
      walkStartedAt: null,
      completedShards: [],
      deltaSupported: false,
      itemCount: 1,
      parseVersion,
    });
  }

  it('leaves a fan-out alone inside its interval when the version matches', async () => {
    await seedCompletedFanOut(1);
    const { request, urls } = scriptedRequest({});

    const outcome = await syncCollection(shardedSpec(['0oaA']), {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    // Six hours have not passed, and the rows were written by this build's walk.
    expect(outcome.mode).toBe('none');
    expect(urls).toEqual([]);
  });

  it('re-runs a fan-out on a version mismatch, ignoring its refresh interval', async () => {
    // The interval exists to stop a fresh snapshot being re-derived; a
    // version-mismatched one is known-incomplete, so it walks even though a
    // fan-out is the costliest walk in the system.
    await seedCompletedFanOut(0);
    const { request, urls } = scriptedRequest({
      [shardUrl('0oaA')]: { success: true, data: [{ id: '00g1' }], headers: {} },
    });

    const outcome = await syncCollection(shardedSpec(['0oaA']), {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    expect(outcome.mode).toBe('full');
    expect(urls).toEqual([shardUrl('0oaA')]);
    expect((await orgSnapshotStore.getMeta('apps', ORIGIN)).parseVersion).toBe(1);
  });

  it('does not record the new version when a shard failed', async () => {
    await seedCompletedFanOut(0);
    const { request } = scriptedRequest({
      [shardUrl('0oaA')]: { success: true, data: [{ id: '00g1' }], headers: {} },
      [shardUrl('0oaB')]: { success: false, error: 'rate limited' },
    });

    const outcome = await syncCollection(shardedSpec(['0oaA', '0oaB']), {
      origin: ORIGIN,
      request,
      now: NOW + 1000,
    });

    // A fan-out that lost a leg has not re-walked the collection, so it earns
    // neither the new version nor the sweep.
    expect(outcome.complete).toBe(false);
    expect((await orgSnapshotStore.getMeta('apps', ORIGIN)).parseVersion).toBe(0);
  });
});

/**
 * A fake Okta org for the ranged walks: groups listed in an opaque stable order
 * (with or without `expand=stats`), apps sorted by id. Honours `limit` and an
 * exclusive `after=` the way the real endpoints were measured to.
 */
function fakeOrg(options: {
  groups?: Array<ReturnType<typeof group>>;
  apps?: Array<{ id: string; label: string }>;
  failOn?: string;
  /** Hold every `expand=stats` request until released. */
  holdStats?: Promise<void>;
}): { request: PageRequest; urls: string[] } {
  const urls: string[] = [];
  const request: PageRequest = async (url) => {
    urls.push(url);
    if (options.failOn && url.includes(options.failOn)) {
      return { success: false, error: 'Forbidden', status: 403 };
    }
    const parsed = new URL(url, ORIGIN);
    const params = parsed.searchParams;
    const isApps = parsed.pathname === '/api/v1/apps';
    const withStats = params.getAll('expand').includes('stats');
    if (withStats && options.holdStats) await options.holdStats;
    const all: Array<{ id: string }> = isApps
      ? [...(options.apps ?? [])]
      : (options.groups ?? []).map((g) =>
          withStats
            ? g
            : (Object.fromEntries(Object.entries(g).filter(([key]) => key !== '_embedded')) as {
                id: string;
              }),
        );
    const limit = Number(params.get('limit'));
    const after = params.get('after');
    let start = 0;
    if (after !== null) {
      start = isApps
        ? all.findIndex((row) => row.id > after)
        : all.findIndex((row) => row.id === after) + 1;
      if (start === -1) start = all.length;
    }
    const page = all.slice(start, start + limit);
    const more = start + limit < all.length && page.length > 0;
    const next = `${parsed.pathname}?limit=${limit}&after=${page[page.length - 1]?.id}`;
    return { success: true, status: 200, data: page, headers: more ? linkTo(next) : {} };
  };
  return { request, urls };
}

/** Okta-shaped app ids, sorted, 20 characters. */
const appIdOf = (n: number): string => `0oa${String(n).padStart(5, '0')}${'x'.repeat(12)}`;

/** Member counts currently stored, by group id. `null` for an unread count. */
async function storedCounts(): Promise<Record<string, number | null>> {
  const rows = await orgSnapshotStore.getCollection<{
    id: string;
    _embedded?: { stats?: { usersCount?: number } };
  }>('groups', ORIGIN);
  return Object.fromEntries(rows.map((r) => [r.id, r._embedded?.stats?.usersCount ?? null]));
}

describe('a ranged groups walk', () => {
  const groups = Array.from({ length: 9 }, (_, n) => group(`00gR${n}FAKE`, `G${n}`));

  it('lists without stats, then reads every count through parallel id-ranges', async () => {
    const { request, urls } = fakeOrg({ groups });
    const outcome = await runRangedWalk(GROUPS_SPEC, { origin: ORIGIN, request, now: NOW });

    expect(outcome).toMatchObject({ complete: true, written: 9 });
    expect(urls[0]).toBe('/api/v1/groups?limit=1000');
    const ranged = urls.filter((url) => url.includes('expand=stats'));
    expect(ranged.length).toBeGreaterThan(1);
    expect(ranged.filter((url) => url.includes('after=')).length).toBe(ranged.length - 1);
    expect(Object.values(await storedCounts())).toEqual(Array(9).fill(3));
    const meta = await orgSnapshotStore.getMeta('groups', ORIGIN);
    expect(meta).toMatchObject({ complete: true, parseVersion: GROUPS_SPEC.parseVersion });
  });

  it('paints a cold collection from the listing, counts absent, before the ranges land', async () => {
    let release = (): void => undefined;
    const holdStats = new Promise<void>((resolve) => (release = resolve));
    const { request } = fakeOrg({ groups, holdStats });
    const running = runRangedWalk(GROUPS_SPEC, { origin: ORIGIN, request, now: NOW });

    await vi.waitFor(async () => expect(Object.keys(await storedCounts())).toHaveLength(9));
    expect(Object.values(await storedCounts())).toEqual(Array(9).fill(null));

    release();
    await running;
    expect(Object.values(await storedCounts())).toEqual(Array(9).fill(3));
  });

  it('keeps stored counts on screen during a refresh rather than blanking them', async () => {
    await runRangedWalk(GROUPS_SPEC, {
      origin: ORIGIN,
      request: fakeOrg({ groups }).request,
      now: NOW,
    });
    let release = (): void => undefined;
    const holdStats = new Promise<void>((resolve) => (release = resolve));
    const running = runRangedWalk(GROUPS_SPEC, {
      origin: ORIGIN,
      request: fakeOrg({ groups, holdStats }).request,
      now: NOW + 1000,
    });

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(Object.values(await storedCounts())).toEqual(Array(9).fill(3));
    release();
    await running;
  });

  it('sweeps a group Okta no longer returns, once every range finished', async () => {
    await runRangedWalk(GROUPS_SPEC, {
      origin: ORIGIN,
      request: fakeOrg({ groups }).request,
      now: NOW,
    });
    const outcome = await runRangedWalk(GROUPS_SPEC, {
      origin: ORIGIN,
      request: fakeOrg({ groups: groups.slice(1) }).request,
      now: NOW + 1000,
    });
    expect(outcome.swept).toBe(1);
    expect(Object.keys(await storedCounts())).not.toContain(groups[0].id);
  });

  it('sweeps nothing and stays incomplete when one range fails', async () => {
    await runRangedWalk(GROUPS_SPEC, {
      origin: ORIGIN,
      request: fakeOrg({ groups }).request,
      now: NOW,
    });
    const outcome = await runRangedWalk(GROUPS_SPEC, {
      origin: ORIGIN,
      request: fakeOrg({ groups: groups.slice(1), failOn: `after=${groups[4].id}` }).request,
      now: NOW + 1000,
    });
    expect(outcome).toMatchObject({ complete: false, swept: 0, status: 403 });
    expect(Object.keys(await storedCounts())).toContain(groups[0].id);
    expect((await orgSnapshotStore.getMeta('groups', ORIGIN)).complete).toBe(false);
  });

  it('is what a full sync of the shipped groups spec runs', async () => {
    const { request, urls } = fakeOrg({ groups });
    const outcome = await syncCollection(GROUPS_SPEC, {
      origin: ORIGIN,
      request,
      now: NOW,
      force: true,
    });
    expect(outcome).toMatchObject({ complete: true, mode: 'full' });
    expect(urls[0]).toBe('/api/v1/groups?limit=1000');
  });
});

describe('a ranged apps walk', () => {
  const apps = Array.from({ length: 70 }, (_, n) => ({ id: appIdOf(n * 3), label: `App ${n}` }));

  it('reads a cold inventory with no stored ids, splitting it across seats', async () => {
    const { request, urls } = fakeOrg({ apps });
    const outcome = await runRangedWalk(APPS_SPEC, { origin: ORIGIN, request, now: NOW });
    expect(outcome).toMatchObject({ complete: true, written: 70 });
    expect(urls.length).toBeGreaterThan(2);
    expect(urls[0]).toBe('/api/v1/apps?limit=30');
  });

  it('cuts a warm walk at the stored ids, one page per range', async () => {
    await runRangedWalk(APPS_SPEC, {
      origin: ORIGIN,
      request: fakeOrg({ apps }).request,
      now: NOW,
    });
    const { request, urls } = fakeOrg({ apps });
    const outcome = await runRangedWalk(APPS_SPEC, { origin: ORIGIN, request, now: NOW + 1000 });
    expect(outcome).toMatchObject({ complete: true, written: 70 });
    expect(urls).toHaveLength(4);
    const cursors = urls.map((url) => new URL(url, ORIGIN).searchParams.get('after'));
    expect(
      cursors.filter((after) => after !== null).every((after) => apps.some((a) => a.id === after)),
    ).toBe(true);
  });

  it('walks as one chain when the org does not order apps by id', async () => {
    const shuffled = [apps[40], ...apps.slice(0, 40), ...apps.slice(41)];
    const urls: string[] = [];
    // Sorted lookups for `after`, but a page order that breaks the claim.
    const request: PageRequest = async (url) => {
      urls.push(url);
      const params = new URL(url, ORIGIN).searchParams;
      if (params.get('after') === null && params.get('limit') === '30') {
        return {
          success: true,
          status: 200,
          data: shuffled.slice(0, 30),
          headers: linkTo('/api/v1/apps?limit=30&after=x'),
        };
      }
      if (url === APPS_SPEC.firstUrl)
        return { success: true, status: 200, data: apps, headers: {} };
      return { success: true, status: 200, data: [], headers: {} };
    };
    const outcome = await runRangedWalk(APPS_SPEC, { origin: ORIGIN, request, now: NOW });
    expect(outcome).toMatchObject({ complete: true, written: 70 });
    expect(urls).toContain(APPS_SPEC.firstUrl);
  });
});
