/**
 * @module sidepanel/hooks/useUserMemberships.ruleSource.test
 * @description Where the rule inventory behind "why is this user in this group" comes
 * from (D-029b): the background-owned org snapshot, the same collection every other
 * rule-derived surface reads.
 *
 * Two kinds of case. **Characterisation**: when the shared org-rules source and the
 * snapshot agree, the inventory is the derived display shape — `detectConflicts`
 * once, then `formatRuleForDisplay` per raw row, with no `currentGroupId` because the
 * inventory is org-wide. **Disagreement**: when the two hold different rules, the
 * completed snapshot is the answer and the shared source is never asked.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// jsdom has no IndexedDB and `fake-indexeddb` is not a dependency, so `idb` is faked
// with a Map, as `shared/snapshot/orgSnapshotStore.test.ts` does.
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

vi.mock('./getUserGroupsRequest', () => ({ getUserGroupsRequest: vi.fn() }));
// The shared org-rules source is stubbed at its one entry point; the snapshot gate
// beside it stays real.
vi.mock('./fetchGroupRulesRequest', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./fetchGroupRulesRequest')>()),
  loadOrgRules: vi.fn(),
}));

import { useUserMemberships } from './useUserMemberships';
import { getUserGroupsRequest } from './getUserGroupsRequest';
import { loadOrgRules } from './fetchGroupRulesRequest';
import { setEntry, resetEntityCache } from '../cache/entityCache';
import { detectConflicts, formatRuleForDisplay } from '../../shared/ruleUtils';
import { emptySyncMeta } from '../../shared/snapshot/syncMeta';
import type { SyncMeta } from '../../shared/snapshot/types';
import type { FormattedRule, OktaGroupRule, OktaUser } from '../../shared/types';

const ORIGIN = 'https://example.okta.com';
const WALKED_AT = 1_800_000_000_000;
globalThis.chrome = {
  tabs: { sendMessage: vi.fn() },
} as unknown as typeof chrome;

const user = { id: '00uFAKEuser00001' } as OktaUser;

/** The rule the org actually has right now, raw, as the snapshot stores it. */
const currentRawRule: OktaGroupRule = {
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

/** A rule that no longer exists in the org — only a stale second source has it. */
const staleRawRule: OktaGroupRule = {
  ...currentRawRule,
  id: '0prFAKErule00002',
  name: 'Interns → VPN Access',
  conditions: {
    expression: { value: 'user.userType == "Intern"', type: 'urn:okta:expression:1.0' },
  },
};

/**
 * The display shape a raw inventory derives to — the same two calls `useGroupsLoader`
 * makes: conflicts detected once across the inventory, then each row formatted with no
 * `currentGroupId`, which would be wrong for every other consumer of an org-wide list.
 */
const derive = (rawRules: OktaGroupRule[]): FormattedRule[] => {
  const conflicts = detectConflicts(rawRules);
  return rawRules.map((rule) => formatRuleForDisplay(rule, undefined, conflicts));
};

/** Have the shared org-rules source answer with `rawRules`, as a held walk would. */
function primeOrgRules(rawRules: OktaGroupRule[]): void {
  vi.mocked(loadOrgRules).mockResolvedValue({
    rules: derive(rawRules),
    rawRules,
    stats: { total: rawRules.length, active: rawRules.length, inactive: 0, conflicts: 0 },
    conflicts: [],
    source: 'walk',
    obtainedAt: WALKED_AT,
  });
}

/** Write the `rules` collection's sync bookkeeping, as the background walk would. */
function seedRulesMeta(patch: Partial<SyncMeta>): void {
  const table = (idbTables.get('syncMeta') ?? new Map()) as Map<string, unknown>;
  table.set(`${ORIGIN}::rules`, { ...emptySyncMeta(ORIGIN, 'rules'), ...patch });
  idbTables.set('syncMeta', table);
}

/** Seed the org snapshot's `rules` collection as a completed walk would. */
function primeSnapshotRules(rawRules: OktaGroupRule[], complete = true): void {
  const table = (idbTables.get('rules') ?? new Map()) as Map<string, unknown>;
  for (const entity of rawRules) {
    table.set(`${ORIGIN}::${entity.id}`, {
      origin: ORIGIN,
      id: entity.id,
      entity,
      syncedAt: WALKED_AT,
    });
  }
  idbTables.set('rules', table);
  seedRulesMeta({
    complete,
    lastFullWalkAt: complete ? WALKED_AT : null,
    itemCount: rawRules.length,
  });
}

/** Render the hook for the connected org and run a full (uncached) load. */
async function loadFresh(): Promise<FormattedRule[] | undefined> {
  const { result } = renderHook(() => useUserMemberships({ targetTabId: 1, oktaOrigin: ORIGIN }));
  await act(async () => {
    await result.current.loadMemberships(user);
  });
  const inventory = result.current.rules;
  return inventory.status === 'available' ? inventory.rules : undefined;
}

/** Render the hook and take the memberships-cache-hit (adopt-only) path. */
async function loadFromCacheHit(): Promise<FormattedRule[] | undefined> {
  setEntry(['userMemberships', user.id], []);
  const { result } = renderHook(() => useUserMemberships({ targetTabId: 1, oktaOrigin: ORIGIN }));
  await act(async () => {
    await result.current.loadMemberships(user);
  });
  // Adoption is fire-and-forget so the cached analysis still renders instantly.
  await waitFor(() => expect(result.current.rules.status).toBe('available'));
  const inventory = result.current.rules;
  return inventory.status === 'available' ? inventory.rules : undefined;
}

beforeEach(() => {
  vi.clearAllMocks();
  resetEntityCache();
  idbTables.clear();
  vi.mocked(getUserGroupsRequest).mockResolvedValue({
    success: true,
    count: 0,
    data: [],
  } as unknown as Awaited<ReturnType<typeof getUserGroupsRequest>>);
  vi.mocked(loadOrgRules).mockRejectedValue(new Error('the test did not expect a rules listing'));
});

describe('useUserMemberships rule inventory shape', () => {
  it('publishes the derived display shape on a full load', async () => {
    primeOrgRules([currentRawRule]);
    primeSnapshotRules([currentRawRule]);

    expect(await loadFresh()).toEqual(derive([currentRawRule]));
    expect(loadOrgRules).not.toHaveBeenCalled();
  });

  it('publishes the derived display shape on a memberships cache hit', async () => {
    primeOrgRules([currentRawRule]);
    primeSnapshotRules([currentRawRule]);

    expect(await loadFromCacheHit()).toEqual(derive([currentRawRule]));
    expect(loadOrgRules).not.toHaveBeenCalled();
  });
});

describe('useUserMemberships when the two rule stores disagree', () => {
  it('answers from the org snapshot on a full load', async () => {
    // The org has one rule; a held walk still holds a rule that was deleted from
    // Okta within its TTL. Attribution must not be derived from the deleted
    // one while the rest of the panel derives from the live collection.
    primeOrgRules([staleRawRule]);
    primeSnapshotRules([currentRawRule]);

    expect(await loadFresh()).toEqual(derive([currentRawRule]));
  });

  it('answers from the org snapshot on a memberships cache hit', async () => {
    primeOrgRules([staleRawRule]);
    primeSnapshotRules([currentRawRule]);

    expect(await loadFromCacheHit()).toEqual(derive([currentRawRule]));
  });
});

describe('useUserMemberships when the snapshot cannot answer', () => {
  it('lists the rules when the org has no completed walk', async () => {
    // A mid-walk snapshot is a prefix of the org, not the org: a rule missing from it
    // makes its target group look untargeted, which the classifier would report as a
    // confident "added by hand". So it is not served.
    primeSnapshotRules([currentRawRule], false);
    primeOrgRules([currentRawRule, staleRawRule]);

    expect(await loadFresh()).toEqual(derive([currentRawRule, staleRawRule]));
    expect(loadOrgRules).toHaveBeenCalledWith(expect.any(Function), ORIGIN);
  });

  it('reports an empty completed walk as an answer, not as a failure', async () => {
    // "The org genuinely has no rules" is a fact; degrading it into a fetch (or
    // into `unavailable`) is what turns a real answer into a wrong one.
    primeSnapshotRules([]);

    expect(await loadFresh()).toEqual([]);
    expect(loadOrgRules).not.toHaveBeenCalled();
  });
});

describe('useUserMemberships request order', () => {
  it('asks for the user’s groups and the org’s rules before either answers', async () => {
    // The two reads are independent; awaiting one before issuing the other
    // doubles the wait for every user opened on a cold org.
    primeSnapshotRules([currentRawRule], false);
    let releaseGroups: (value: Awaited<ReturnType<typeof getUserGroupsRequest>>) => void = () => {};
    let releaseRules: (value: Awaited<ReturnType<typeof loadOrgRules>>) => void = () => {};
    vi.mocked(getUserGroupsRequest).mockReturnValue(
      new Promise((resolve) => {
        releaseGroups = resolve;
      }) as ReturnType<typeof getUserGroupsRequest>,
    );
    vi.mocked(loadOrgRules).mockReturnValue(
      new Promise((resolve) => {
        releaseRules = resolve;
      }) as ReturnType<typeof loadOrgRules>,
    );
    const { result } = renderHook(() => useUserMemberships({ targetTabId: 1, oktaOrigin: ORIGIN }));

    let loading: Promise<void> = Promise.resolve();
    act(() => {
      loading = result.current.loadMemberships(user);
    });
    await waitFor(() => {
      expect(getUserGroupsRequest).toHaveBeenCalledTimes(1);
      expect(loadOrgRules).toHaveBeenCalledTimes(1);
    });

    releaseGroups({ success: true, count: 0, data: [] } as unknown as Awaited<
      ReturnType<typeof getUserGroupsRequest>
    >);
    releaseRules({
      rules: derive([currentRawRule]),
      rawRules: [currentRawRule],
      stats: { total: 1, active: 1, inactive: 0, conflicts: 0 },
      conflicts: [],
      source: 'walk',
      obtainedAt: WALKED_AT,
    });
    await act(async () => {
      await loading;
    });

    expect(result.current.memberships).toEqual([]);
    expect(result.current.rules).toEqual({ status: 'available', rules: derive([currentRawRule]) });
  });

  it('still reports a failed groups read when the rules arrive', async () => {
    primeSnapshotRules([currentRawRule]);
    vi.mocked(getUserGroupsRequest).mockResolvedValue({
      success: false,
      status: 403,
      error: 'Forbidden',
    } as unknown as Awaited<ReturnType<typeof getUserGroupsRequest>>);
    const { result } = renderHook(() => useUserMemberships({ targetTabId: 1, oktaOrigin: ORIGIN }));

    await act(async () => {
      await result.current.loadMemberships(user);
    });

    // Retargeted (security review): the thrown error keeps the status, never Okta's text.
    expect(result.current.failure).toEqual({ code: 'forbidden' });
    expect(result.current.error).not.toContain('Forbidden');
    expect(result.current.memberships).toBeUndefined();
    // The org-wide inventory is still published: it is a fact about the org.
    expect(result.current.rules).toEqual({ status: 'available', rules: derive([currentRawRule]) });
  });
});
