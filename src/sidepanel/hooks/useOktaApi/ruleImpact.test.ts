/**
 * Tests for the rule-impact capture: boundary validation — malformed rule rows
 * are dropped leniently by `parseOktaList`, so they cannot skew the "held by
 * this rule alone" set math — and the snapshot-first raw-rules read, whose gate
 * is the collection's completed walk rather than its row count.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// jsdom has no IndexedDB and `fake-indexeddb` is not a dependency, so `idb` is
// faked with a Map, exactly as `shared/snapshot/orgSnapshotStore.test.ts` does.
const { fakeDB, idbTables } = await vi.hoisted(async () => {
  const { createFakeIdb } = await import('@/test/factories/idb');
  const { fakeDB, tables } = createFakeIdb();
  return { fakeDB, idbTables: tables };
});

vi.mock('idb', () => ({ openDB: vi.fn(async () => fakeDB) }));

// The group-meta fetch's catch logs a narrowed string, never the raw caught
// error object — `warn` always emits, including in production.
const { logWarn } = vi.hoisted(() => ({ logWarn: vi.fn() }));
vi.mock('../../../shared/utils/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: logWarn, error: vi.fn() }),
}));

import { createRuleImpactOperations } from './ruleImpact';
import type { CoreApi } from './core';
import { emptySyncMeta } from '../../../shared/snapshot/syncMeta';
import type { SyncMeta } from '../../../shared/snapshot/types';
import type { OktaGroupRule, OktaUser } from '../../../shared/types';
import { OperationCancelledError } from '../../../shared/scheduler/cancellation';
import type { RequestResult } from '../../../shared/scheduler/types';
import { makeFakeCore, sequentialRunOperation } from '@/test/factories/coreApi';

/** Build a fake CoreApi whose runOperation actually drives the per-item task. */
const makeCore = (overrides: Partial<CoreApi> = {}): CoreApi =>
  makeFakeCore({ runOperation: sequentialRunOperation(), ...overrides });

/** A member of the analyzed target group. */
const member: OktaUser = {
  id: '00uFAKE1',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Fake',
  },
};

beforeEach(() => {
  // The RulesCache reads chrome.storage.local; default every test to an absent
  // entry (a cache miss) so only the cache-specific tests below seed one.
  vi.mocked(chrome.storage.local.get).mockReset();
  vi.mocked(chrome.storage.local.remove).mockReset();
  idbTables.clear();
});

describe('captureRuleImpact boundary validation', () => {
  it('drops a malformed rule row leniently so it cannot skew the impact math', async () => {
    const analyzedRule = {
      id: '0prFAKE1',
      name: 'Rule One',
      status: 'ACTIVE',
      actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } },
    };
    // Numeric `id` fails the schema, so the lenient list parser drops the row.
    // Kept, it would read as a second active rule targeting the group and flip
    // the member from "heldSolelyByRule" to "unaffected".
    const malformedRule = {
      id: 999,
      name: 'Broken Rule',
      status: 'ACTIVE',
      actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } },
    };
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint.startsWith('/api/v1/groups/rules')) {
        return { success: true, data: [analyzedRule, malformedRule], headers: {} };
      }
      if (endpoint === '/api/v1/groups/00gFAKE1') {
        return {
          success: true,
          data: { id: '00gFAKE1', profile: { name: 'Target Group' }, type: 'OKTA_GROUP' },
        };
      }
      throw new Error(`Unrouted test endpoint: ${endpoint}`);
    });
    const core = makeCore({ makeApiRequest });
    const getAllGroupMembers = vi.fn().mockResolvedValue([member]);
    const { captureRuleImpact } = createRuleImpactOperations(core, getAllGroupMembers);

    const summary = await captureRuleImpact({
      id: '0prFAKE1',
      name: 'Rule One',
      groupIds: ['00gFAKE1'],
      groupNames: ['Target Group'],
    });

    // The malformed rule was dropped, so the analyzed rule is the sole managing
    // rule and the member is held by it alone.
    expect(summary.targetGroups).toHaveLength(1);
    expect(summary.targetGroups[0].heldSolelyCount).toBe(1);
    expect(summary.totalHeldSolely).toBe(1);
  });
});

describe('captureRuleImpact group-meta fetch failure logging (D-051)', () => {
  it('falls back to the rule-supplied name and logs a narrowed message, never the raw error', async () => {
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint.startsWith('/api/v1/groups/rules')) {
        return { success: true, data: [], headers: {} };
      }
      if (endpoint === '/api/v1/groups/00gFAKE1') {
        throw new Error('boundary validation failed');
      }
      throw new Error(`Unrouted test endpoint: ${endpoint}`);
    });
    const core = makeCore({ makeApiRequest });
    const getAllGroupMembers = vi.fn().mockResolvedValue([member]);
    const { captureRuleImpact } = createRuleImpactOperations(core, getAllGroupMembers);

    const summary = await captureRuleImpact({
      id: '0prFAKE1',
      name: 'Rule One',
      groupIds: ['00gFAKE1'],
      groupNames: ['Fallback Group Name'],
    });

    // The group-meta fetch failing does not fail the whole capture — the
    // rule-supplied fallback name is used instead.
    expect(summary.targetGroups[0].groupName).toBe('Fallback Group Name');

    expect(logWarn).toHaveBeenCalledWith(
      'Failed to fetch group meta for impact preview',
      expect.objectContaining({ groupId: '00gFAKE1', message: 'boundary validation failed' }),
    );
    // Never the raw Error instance, and never anything by reference — only strings.
    for (const call of logWarn.mock.calls) {
      for (const arg of call) {
        expect(arg).not.toBeInstanceOf(Error);
      }
    }
  });
});

// Snapshot-first raw-rules read.

const ORIGIN = 'https://example.okta.com';
const WALKED_AT = 1_800_000_000_000;
const RULES_CACHE_KEY = 'global_rules_cache';

/** The analyzed rule, raw, as the snapshot's `rules` collection carries it. */
const cachedRawRule: OktaGroupRule = {
  id: '0prFAKE1',
  name: 'Rule One',
  status: 'ACTIVE',
  type: 'group_rule',
  created: '2020-01-01T00:00:00.000Z',
  lastUpdated: '2024-01-01T00:00:00.000Z',
  actions: { assignUserToGroups: { groupIds: ['00gFAKE1'] } },
};

/** Seed chrome.storage.local with a RulesCache entry. */
function seedRulesCache(rawRules: OktaGroupRule[], ageMs = 0) {
  vi.mocked(chrome.storage.local.get).mockResolvedValue({
    [RULES_CACHE_KEY]: {
      rules: [],
      rawRules,
      stats: { total: rawRules.length, active: rawRules.length, inactive: 0, conflicts: 0 },
      conflicts: [],
      timestamp: Date.now() - ageMs,
      ttl: 5 * 60 * 1000,
    },
  } as never);
  vi.mocked(chrome.storage.local.remove).mockResolvedValue(undefined as never);
}

/**
 * Write the `rules` collection's sync bookkeeping, as the background walk would.
 *
 * Keyed `${origin}::rules` because the store reads it with the composite key
 * `[origin, collection]`, which the IndexedDB fake joins with `::`.
 */
function seedRulesMeta(patch: Partial<SyncMeta>, origin = ORIGIN) {
  const table = (idbTables.get('syncMeta') ?? new Map()) as Map<string, unknown>;
  table.set(`${origin}::rules`, { ...emptySyncMeta(origin, 'rules'), ...patch });
  idbTables.set('syncMeta', table);
}

/** Write rule rows into the snapshot the panel reads, as a completed walk would. */
function seedSnapshotRules(rules: OktaGroupRule[], origin = ORIGIN) {
  const table = (idbTables.get('rules') ?? new Map()) as Map<string, unknown>;
  for (const entity of rules) {
    table.set(`${origin}::${entity.id}`, { origin, id: entity.id, entity, syncedAt: WALKED_AT });
  }
  idbTables.set('rules', table);
  // A completed walk records its own completion; the rows alone are not a
  // contract a reader may trust.
  seedRulesMeta({ complete: true, lastFullWalkAt: WALKED_AT, itemCount: rules.length }, origin);
}

/** makeApiRequest that serves group meta but rejects any rules pagination. */
function routeMetaOnly() {
  return vi.fn(async (endpoint: string): Promise<RequestResult> => {
    if (endpoint === '/api/v1/groups/00gFAKE1') {
      return {
        success: true,
        data: { id: '00gFAKE1', profile: { name: 'Target Group' }, type: 'OKTA_GROUP' },
      };
    }
    throw new Error(`Unrouted test endpoint: ${endpoint}`);
  });
}

describe('fetchRawRules snapshot consultation', () => {
  const analyzedInput = {
    id: '0prFAKE1',
    name: 'Rule One',
    groupIds: ['00gFAKE1'],
    groupNames: ['Target Group'],
  };

  it('serves raw rules from the org snapshot with no rules pagination', async () => {
    seedSnapshotRules([cachedRawRule]);
    const makeApiRequest = routeMetaOnly();
    const core = makeCore({ makeApiRequest });
    const getAllGroupMembers = vi.fn().mockResolvedValue([member]);
    const { captureRuleImpact } = createRuleImpactOperations(core, getAllGroupMembers, ORIGIN);

    const summary = await captureRuleImpact(analyzedInput);

    const rulesListings = makeApiRequest.mock.calls.filter((c) =>
      String(c[0]).startsWith('/api/v1/groups/rules'),
    );
    expect(rulesListings).toHaveLength(0);
    // The snapshot's rule drove the set math: sole managing rule → held alone.
    expect(summary.totalHeldSolely).toBe(1);
  });

  it('ignores a RulesCache entry now that the snapshot is the source of rules', async () => {
    // A warm legacy cache and a cold snapshot: the cache must not be consulted,
    // so the capture pays for the listing rather than reading a second source
    // that can disagree with the snapshot by up to its own TTL.
    seedRulesCache([cachedRawRule]);
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint.startsWith('/api/v1/groups/rules')) {
        return { success: true, data: [cachedRawRule], headers: {} };
      }
      return {
        success: true,
        data: { id: '00gFAKE1', profile: { name: 'Target Group' }, type: 'OKTA_GROUP' },
      };
    });
    const core = makeCore({ makeApiRequest });
    const getAllGroupMembers = vi.fn().mockResolvedValue([member]);
    const { captureRuleImpact } = createRuleImpactOperations(core, getAllGroupMembers, ORIGIN);

    await captureRuleImpact(analyzedInput);

    const rulesListings = makeApiRequest.mock.calls.filter((c) =>
      String(c[0]).startsWith('/api/v1/groups/rules'),
    );
    expect(rulesListings).toHaveLength(1);
  });

  it('still paginates when no origin has resolved yet', async () => {
    // The snapshot holds this org's rules, but with no origin there is no way to
    // know they are *this* org's — degrade to the fetch, never throw.
    seedSnapshotRules([cachedRawRule]);
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint.startsWith('/api/v1/groups/rules')) {
        return { success: true, data: [cachedRawRule], headers: {} };
      }
      return {
        success: true,
        data: { id: '00gFAKE1', profile: { name: 'Target Group' }, type: 'OKTA_GROUP' },
      };
    });
    const core = makeCore({ makeApiRequest });
    const getAllGroupMembers = vi.fn().mockResolvedValue([member]);
    const { captureRuleImpact } = createRuleImpactOperations(core, getAllGroupMembers, null);

    const summary = await captureRuleImpact(analyzedInput);

    const rulesListings = makeApiRequest.mock.calls.filter((c) =>
      String(c[0]).startsWith('/api/v1/groups/rules'),
    );
    expect(rulesListings).toHaveLength(1);
    expect(summary.totalHeldSolely).toBe(1);
  });

  it('reads only the connected org, paginating when the snapshot holds another org', async () => {
    // Rows and meta both land under the *other* origin, so this org's snapshot
    // is cold: nothing stored and no completed walk recorded.
    seedSnapshotRules([cachedRawRule], 'https://other.okta.com');
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint.startsWith('/api/v1/groups/rules')) {
        return { success: true, data: [cachedRawRule], headers: {} };
      }
      return {
        success: true,
        data: { id: '00gFAKE1', profile: { name: 'Target Group' }, type: 'OKTA_GROUP' },
      };
    });
    const core = makeCore({ makeApiRequest });
    const getAllGroupMembers = vi.fn().mockResolvedValue([member]);
    const { captureRuleImpact } = createRuleImpactOperations(core, getAllGroupMembers, ORIGIN);

    await captureRuleImpact(analyzedInput);

    const rulesListings = makeApiRequest.mock.calls.filter((c) =>
      String(c[0]).startsWith('/api/v1/groups/rules'),
    );
    expect(rulesListings).toHaveLength(1);
  });

  // The target-group loads run through coreApi.runOperation; a cancel reported
  // by the runner surfaces as an OperationCancelledError, so the caller's error
  // path handles it rather than a bogus empty summary.
  it('raises OperationCancelledError when the target-group load is cancelled', async () => {
    seedSnapshotRules([cachedRawRule]); // rules come from the snapshot; no rules fetch
    const cancelledOutcome = {
      results: [],
      total: 1,
      completed: 0,
      failed: 0,
      skipped: 1,
      stoppedByError: false,
      cancelled: true,
    };
    const runOperation = vi
      .fn()
      .mockResolvedValue(cancelledOutcome) as unknown as CoreApi['runOperation'];
    const core = makeCore({ makeApiRequest: routeMetaOnly(), runOperation });
    const { captureRuleImpact } = createRuleImpactOperations(core, vi.fn(), ORIGIN);

    await expect(captureRuleImpact(analyzedInput)).rejects.toBeInstanceOf(OperationCancelledError);
  });

  it('still paginates on a cold snapshot', async () => {
    // Nothing stored for this org yet — the background walk has not landed.
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint.startsWith('/api/v1/groups/rules')) {
        return { success: true, data: [cachedRawRule], headers: {} };
      }
      return {
        success: true,
        data: { id: '00gFAKE1', profile: { name: 'Target Group' }, type: 'OKTA_GROUP' },
      };
    });
    const core = makeCore({ makeApiRequest });
    const getAllGroupMembers = vi.fn().mockResolvedValue([member]);
    const { captureRuleImpact } = createRuleImpactOperations(core, getAllGroupMembers, ORIGIN);

    await captureRuleImpact(analyzedInput);

    const rulesListings = makeApiRequest.mock.calls.filter((c) =>
      String(c[0]).startsWith('/api/v1/groups/rules'),
    );
    expect(rulesListings).toHaveLength(1);
  });

  // `complete`, not row count, is the gate.

  it('does not serve a mid-walk snapshot as the org, paginating instead', async () => {
    // Rows present but the walk was interrupted mid-cursor, so they are a prefix
    // of the org. Trusting them can leave a rule Okta already deleted in the set,
    // which reads as "another active rule still covers this member". The partial
    // snapshot below holds exactly that ghost (`0prFAKE1`, same target group).
    const analyzedRule: OktaGroupRule = { ...cachedRawRule, id: '0prFAKE9', name: 'Rule Nine' };
    const staleGhostRule: OktaGroupRule = { ...cachedRawRule, id: '0prFAKE1' };
    seedSnapshotRules([analyzedRule, staleGhostRule]);
    seedRulesMeta({
      complete: false,
      cursor: '/api/v1/groups/rules?after=0prFAKE1',
      lastFullWalkAt: null,
    });
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint.startsWith('/api/v1/groups/rules')) {
        return { success: true, data: [analyzedRule], headers: {} };
      }
      return {
        success: true,
        data: { id: '00gFAKE1', profile: { name: 'Target Group' }, type: 'OKTA_GROUP' },
      };
    });
    const core = makeCore({ makeApiRequest });
    const getAllGroupMembers = vi.fn().mockResolvedValue([member]);
    const { captureRuleImpact } = createRuleImpactOperations(core, getAllGroupMembers, ORIGIN);

    const summary = await captureRuleImpact({ ...analyzedInput, id: '0prFAKE9' });

    const rulesListings = makeApiRequest.mock.calls.filter((c) =>
      String(c[0]).startsWith('/api/v1/groups/rules'),
    );
    expect(rulesListings).toHaveLength(1);
    // Served from the authoritative listing: the analyzed rule is the only one
    // covering the member, so it holds them there alone.
    expect(summary.totalHeldSolely).toBe(1);
  });

  it('serves a complete-but-empty snapshot without re-paginating', async () => {
    // An org with genuinely zero group rules: the walk finished and stored
    // nothing. A row-count gate could never be satisfied by that.
    seedRulesMeta({ complete: true, lastFullWalkAt: WALKED_AT, itemCount: 0 });
    const makeApiRequest = routeMetaOnly();
    const core = makeCore({ makeApiRequest });
    const getAllGroupMembers = vi.fn().mockResolvedValue([member]);
    const { captureRuleImpact } = createRuleImpactOperations(core, getAllGroupMembers, ORIGIN);

    const summary = await captureRuleImpact(analyzedInput);

    const rulesListings = makeApiRequest.mock.calls.filter((c) =>
      String(c[0]).startsWith('/api/v1/groups/rules'),
    );
    expect(rulesListings).toHaveLength(0);
    // No rule manages the member, so the analyzed rule holds nobody up — the
    // empty snapshot really was the answer used.
    expect(summary.totalHeldSolely).toBe(0);
  });
});

/**
 * An id is untrusted input (D-167): one holding `/` must stay a single encoded
 * segment, or it addresses a different endpoint than the operation names.
 */
describe('hostile ids reach the transport as one encoded segment (D-167)', () => {
  it('encodes a target group id on the group-meta read', async () => {
    const makeApiRequest = vi.fn(async (_endpoint: string): Promise<RequestResult> => ({
      success: true,
      data: [],
      headers: {},
    }));
    const core = makeCore({ makeApiRequest });
    const { captureRuleImpact } = createRuleImpactOperations(core, vi.fn().mockResolvedValue([]));

    await captureRuleImpact({
      id: '0prFAKE1',
      name: 'Rule One',
      groupIds: ['x/lifecycle/deactivate'],
    });

    expect(makeApiRequest.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      '/api/v1/groups/rules?limit=200',
      '/api/v1/groups/x%2Flifecycle%2Fdeactivate',
    ]);
  });
});
