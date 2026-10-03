/**
 * The rule inventory a memberships cache hit ends up holding.
 *
 * `loadMemberships` serves a cached analysis through an early return that skips
 * the fetcher, and the inventory is per-hook-instance state that fetcher writes.
 * Two things are pinned:
 *
 * 1. An inventory already in hand — the org snapshot's `rules` collection — is
 *    adopted with no request at all, since that is a local read.
 * 2. Nothing in hand does not end the story: the path asks for the rules listing
 *    and publishes what the attempt returned. `unresolved` surviving an attempt
 *    would be a bug, since it reports "not computed" on a fully-loaded screen.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// jsdom has no IndexedDB and `fake-indexeddb` is not a dependency, so `idb` is
// faked with a Map, exactly as `shared/snapshot/orgSnapshotStore.test.ts` does.
const { fakeDB, idbTables } = vi.hoisted(() => {
  const idbTables = new Map<string, Map<string, unknown>>();
  const keyOf = (key: unknown) => (Array.isArray(key) ? key.join('::') : String(key));
  const table = (name: string) => {
    if (!idbTables.has(name)) idbTables.set(name, new Map());
    return idbTables.get(name) as Map<string, unknown>;
  };
  const fakeDB = {
    get: async (name: string, key: unknown) => table(name).get(keyOf(key)),
    put: async () => {},
    delete: async () => {},
    getAllFromIndex: async (name: string, _i: string, origin: string) =>
      [...table(name).values()].filter((v) => (v as { origin: string }).origin === origin),
    getAllKeysFromIndex: async () => [],
    transaction: () => ({
      store: { put: async () => {}, delete: async () => {} },
      done: Promise.resolve(),
    }),
  };
  return { fakeDB, idbTables };
});

vi.mock('idb', () => ({ openDB: vi.fn(async () => fakeDB) }));

import { useUserMemberships } from './useUserMemberships';
import { setEntry, resetEntityCache } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import { detectConflicts, formatRuleForDisplay } from '../../shared/ruleUtils';
import { emptySyncMeta } from '../../shared/snapshot/syncMeta';
import type { OktaGroupRule, OktaUser } from '../../shared/types';

const tabsSendMessage = vi.fn();
/**
 * The background scheduler's transport. Answers the one paginated rules listing
 * with the same raw row the snapshot fixture uses, so the two cases below differ
 * only in *where* the inventory came from.
 */
const runtimeSendMessage = vi.fn(async (_message: unknown) => ({
  success: true,
  data: [rawRule],
  headers: {},
}));

globalThis.chrome = {
  tabs: { sendMessage: tabsSendMessage },
  runtime: { sendMessage: runtimeSendMessage, lastError: undefined },
  storage: { local: { get: vi.fn(), set: vi.fn(), remove: vi.fn() } },
} as unknown as typeof chrome;

const ORIGIN = 'https://example.okta.com';
const WALKED_AT = 1_800_000_000_000;
const user = { id: 'u1' } as OktaUser;

/** An obviously-fake rule; only its identity matters to these assertions. */
const rawRule: OktaGroupRule = {
  id: '0prFAKErule00001',
  name: 'Contractors → VPN Access',
  status: 'ACTIVE',
  type: 'group_rule',
  created: '2026-01-01T00:00:00.000Z',
  lastUpdated: '2026-01-01T00:00:00.000Z',
  conditions: {
    expression: { value: 'user.userType == "Contractor"', type: 'urn:okta:expression:1.0' },
  },
  actions: { assignUserToGroups: { groupIds: ['00gFAKEgroup0001'] } },
};

/** The display shape the hook derives that raw row into. */
const rule = formatRuleForDisplay(rawRule, undefined, detectConflicts([rawRule]));

/**
 * Seed the org snapshot's `rules` collection as a completed walk would. The
 * snapshot is IndexedDB the background already filled, so it is served with no
 * content-script traffic.
 */
const primeSnapshotRules = (rawRules: OktaGroupRule[]): void => {
  const rows = new Map<string, unknown>(
    rawRules.map((entity) => [
      `${ORIGIN}::${entity.id}`,
      { origin: ORIGIN, id: entity.id, entity, syncedAt: WALKED_AT },
    ]),
  );
  idbTables.set('rules', rows);
  idbTables.set(
    'syncMeta',
    new Map([
      [
        `${ORIGIN}::rules`,
        {
          ...emptySyncMeta(ORIGIN, 'rules'),
          complete: true,
          lastFullWalkAt: WALKED_AT,
          itemCount: rawRules.length,
        },
      ],
    ]),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  resetEntityCache();
  idbTables.clear();
});

describe('useUserMemberships rule inventory on a memberships cache hit', () => {
  it('adopts an already-cached inventory without issuing a request', async () => {
    setEntry(['userMemberships', user.id], []);
    primeSnapshotRules([rawRule]);

    const { result } = renderHook(() => useUserMemberships({ targetTabId: 1, oktaOrigin: ORIGIN }));
    expect(result.current.rules).toEqual({ status: 'unresolved' });

    await act(async () => {
      await result.current.loadMemberships(user);
    });

    // Adoption is fire-and-forget so the cached analysis still renders instantly.
    await waitFor(() =>
      expect(result.current.rules).toEqual({ status: 'available', rules: [rule] }),
    );
    expect(tabsSendMessage).not.toHaveBeenCalled();
  });

  it('never adopts another org’s inventory (D-162)', async () => {
    setEntry(['userMemberships', user.id], []);
    setEntry(cacheKeys.ruleInventory(ORIGIN), [rule]);

    const { result } = renderHook(() =>
      useUserMemberships({ targetTabId: 1, oktaOrigin: 'https://other.okta.com' }),
    );
    await act(async () => {
      await result.current.loadMemberships(user);
    });

    await waitFor(() =>
      expect(runtimeSendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ endpoint: expect.stringContaining('/api/v1/groups/rules') }),
      ),
    );
  });

  it('asks for the rules listing when neither local source holds one', async () => {
    setEntry(['userMemberships', user.id], []);

    const { result } = renderHook(() => useUserMemberships({ targetTabId: 1, oktaOrigin: ORIGIN }));

    await act(async () => {
      await result.current.loadMemberships(user);
    });

    // The rules listing is scheduler-routed, so the request goes to the
    // background rather than straight to the tab.
    await waitFor(() =>
      expect(runtimeSendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'scheduleApiRequest' }),
      ),
    );
    expect(runtimeSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: expect.stringContaining('/api/v1/groups/rules') }),
    );
    expect(tabsSendMessage).not.toHaveBeenCalled();

    // And the attempt's outcome is published. It stays `unresolved` only while
    // nobody has tried; somebody has now.
    await waitFor(() => expect(result.current.rules.status).not.toBe('unresolved'));
    // Identity, not the whole row: the fetched path additionally stamps the
    // group-name fields the snapshot-derived path leaves off, and which of the
    // two shapes arrives is `fetchGroupRulesRequest`'s contract, not this one's.
    expect(result.current.rules).toMatchObject({
      status: 'available',
      rules: [{ id: rule.id, conditionExpression: rule.conditionExpression }],
    });
  });
});
