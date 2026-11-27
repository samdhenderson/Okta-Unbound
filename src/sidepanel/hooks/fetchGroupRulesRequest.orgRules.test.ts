/**
 * Tests for the panel's one org-rules source, `loadOrgRules`, and the write
 * bookkeeping that keeps it honest, `noteRuleWrite`.
 *
 * Pinned with a counting transport: how many `/api/v1/groups/rules` requests a
 * read costs is the contract, so every case asserts it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  loadOrgRules,
  noteRuleWrite,
  resetRuleWriteState,
  snapshotRulesCurrent,
} from './fetchGroupRulesRequest';
import { orgSnapshotStore } from '../../shared/snapshot/orgSnapshotStore';
import { emptySyncMeta } from '../../shared/snapshot/syncMeta';
import type { SnapshotCollection, SyncMeta } from '../../shared/snapshot/types';
import type { RequestResult } from '../../shared/scheduler/types';
import { getOrFetch, resetEntityCache } from '../cache/entityCache';
import { cacheKeys, TTL_SHORT } from '../cache/keys';
import { createRuleWriteOperations } from './useOktaApi/ruleWrites';
import { makeFakeCore } from '@/test/factories/coreApi';

vi.mock('../../shared/snapshot/orgSnapshotStore', () => ({
  orgSnapshotStore: {
    getCollection: vi.fn(),
    getMeta: vi.fn(),
    patchMeta: vi.fn(),
  },
}));

const ORG_A = 'https://a.okta.com';
const ORG_B = 'https://b.okta.com';
const WALKED_AT = 1_800_000_000_000;

/** One raw group rule as Okta lists it. */
function rawRule(id: string, groupIds: string[] = ['00gFAKEtarget0000001']) {
  return {
    id,
    name: `Rule ${id}`,
    status: 'ACTIVE',
    conditions: { expression: { value: 'user.department=="Eng"' } },
    actions: { assignUserToGroups: { groupIds } },
    created: '2020-01-01T00:00:00.000Z',
    lastUpdated: '2024-01-01T00:00:00.000Z',
  };
}

/** Per-(origin, collection) snapshot state the store double serves. */
const store = new Map<string, { rows: unknown[]; meta: Partial<SyncMeta> }>();
const slot = (origin: string, collection: SnapshotCollection) => `${origin}::${collection}`;

/** Seed a collection as a completed background walk leaves it. */
function seedWalked(origin: string, collection: SnapshotCollection, rows: unknown[]): void {
  store.set(slot(origin, collection), {
    rows,
    meta: { complete: true, lastFullWalkAt: WALKED_AT, itemCount: rows.length },
  });
}

/** A transport that answers every rules page with `rows` per origin call, counting calls. */
function rulesTransport(rows: () => unknown[]) {
  return vi.fn(async (endpoint: string): Promise<RequestResult> => {
    if (!endpoint.startsWith('/api/v1/groups/rules')) {
      throw new Error(`unexpected request ${endpoint}`);
    }
    return { success: true, data: rows(), headers: {} };
  });
}

const rulesRequests = (makeApiRequest: ReturnType<typeof vi.fn>) =>
  makeApiRequest.mock.calls.filter(([endpoint]) =>
    String(endpoint).startsWith('/api/v1/groups/rules'),
  ).length;

const sendMessage = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  resetEntityCache();
  resetRuleWriteState();
  store.clear();
  (chrome.runtime as unknown as { sendMessage: unknown }).sendMessage = sendMessage;
  sendMessage.mockResolvedValue({ success: true });
  vi.mocked(orgSnapshotStore.getCollection).mockImplementation(
    async (collection: SnapshotCollection, origin: string) =>
      store.get(slot(origin, collection))?.rows ?? [],
  );
  vi.mocked(orgSnapshotStore.getMeta).mockImplementation(
    async (collection: SnapshotCollection, origin: string) => ({
      ...emptySyncMeta(origin, collection),
      ...store.get(slot(origin, collection))?.meta,
    }),
  );
  vi.mocked(orgSnapshotStore.patchMeta).mockImplementation(
    async (collection: SnapshotCollection, origin: string, patch: Partial<SyncMeta>) => {
      const held = store.get(slot(origin, collection)) ?? { rows: [], meta: {} };
      held.meta = { ...held.meta, ...patch };
      store.set(slot(origin, collection), held);
      return { ...emptySyncMeta(origin, collection), ...held.meta };
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('loadOrgRules · read order', () => {
  it('serves a completed snapshot with zero rules requests', async () => {
    seedWalked(ORG_A, 'rules', [rawRule('0prFAKE1')]);
    seedWalked(ORG_A, 'groups', [{ id: '00gFAKEtarget0000001', profile: { name: 'Engineering' } }]);
    const makeApiRequest = rulesTransport(() => []);

    const read = await loadOrgRules(makeApiRequest, ORG_A);

    expect(rulesRequests(makeApiRequest)).toBe(0);
    expect(read.source).toBe('snapshot');
    expect(read.obtainedAt).toBe(WALKED_AT);
    expect(read.rules.map((r) => r.id)).toEqual(['0prFAKE1']);
    // Formatted against the same origin's group index.
    expect(read.rules[0].groupNames).toEqual(['Engineering']);
    expect(read.stats).toEqual({ total: 1, active: 1, inactive: 0, conflicts: 0 });
  });

  it('serves a completed walk of an org with no rules as no rules, not as a fetch', async () => {
    seedWalked(ORG_A, 'rules', []);
    const makeApiRequest = rulesTransport(() => [rawRule('0prSHOULDNOTAPPEAR')]);

    const read = await loadOrgRules(makeApiRequest, ORG_A);

    expect(read.rules).toEqual([]);
    expect(rulesRequests(makeApiRequest)).toBe(0);
  });

  it('walks once when the snapshot has not finished, and shares the walk', async () => {
    store.set(slot(ORG_A, 'rules'), { rows: [rawRule('0prPARTIAL')], meta: { complete: false } });
    const makeApiRequest = rulesTransport(() => [rawRule('0prFAKE1'), rawRule('0prFAKE2')]);

    const [first, second] = await Promise.all([
      loadOrgRules(makeApiRequest, ORG_A),
      loadOrgRules(makeApiRequest, ORG_A),
    ]);

    expect(rulesRequests(makeApiRequest)).toBe(1);
    expect(first.source).toBe('walk');
    expect(first.rules.map((r) => r.id)).toEqual(['0prFAKE1', '0prFAKE2']);
    expect(second.rules).toEqual(first.rules);
  });

  it('moves to the snapshot once its walk completes, with no further request', async () => {
    const makeApiRequest = rulesTransport(() => [rawRule('0prFROMWALK')]);
    await loadOrgRules(makeApiRequest, ORG_A);
    seedWalked(ORG_A, 'rules', [rawRule('0prFROMSNAPSHOT')]);

    const read = await loadOrgRules(makeApiRequest, ORG_A);

    expect(read.source).toBe('snapshot');
    expect(read.rules.map((r) => r.id)).toEqual(['0prFROMSNAPSHOT']);
    expect(rulesRequests(makeApiRequest)).toBe(1);
  });

  it('re-reads the snapshot when the background has rewritten it', async () => {
    seedWalked(ORG_A, 'rules', [rawRule('0prOLD')]);
    const makeApiRequest = rulesTransport(() => []);
    await loadOrgRules(makeApiRequest, ORG_A);
    store.set(slot(ORG_A, 'rules'), {
      rows: [rawRule('0prNEW')],
      meta: { complete: true, lastFullWalkAt: WALKED_AT + 60_000, itemCount: 1 },
    });

    const read = await loadOrgRules(makeApiRequest, ORG_A);

    expect(read.rules.map((r) => r.id)).toEqual(['0prNEW']);
    expect(rulesRequests(makeApiRequest)).toBe(0);
  });

  it('never holds a failed walk: the next read asks again', async () => {
    const makeApiRequest = vi
      .fn<(endpoint: string) => Promise<RequestResult>>()
      .mockResolvedValueOnce({ success: false, error: 'Rate limited', status: 429 })
      .mockResolvedValueOnce({ success: true, data: [rawRule('0prFAKE1')], headers: {} });

    // Retargeted (security review): the thrown error keeps the status, never Okta's text.
    await expect(loadOrgRules(makeApiRequest, ORG_A)).rejects.toMatchObject({ status: 429 });
    const read = await loadOrgRules(makeApiRequest, ORG_A);

    expect(read.rules.map((r) => r.id)).toEqual(['0prFAKE1']);
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
  });

  it('holds a walk for the short TTL, then walks again', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(WALKED_AT);
    const makeApiRequest = rulesTransport(() => [rawRule('0prFAKE1')]);

    await loadOrgRules(makeApiRequest, ORG_A);
    now.mockReturnValue(WALKED_AT + TTL_SHORT - 1);
    await loadOrgRules(makeApiRequest, ORG_A);
    expect(rulesRequests(makeApiRequest)).toBe(1);

    now.mockReturnValue(WALKED_AT + TTL_SHORT + 1);
    await loadOrgRules(makeApiRequest, ORG_A);
    expect(rulesRequests(makeApiRequest)).toBe(2);
  });

  it('re-reads on force', async () => {
    const makeApiRequest = rulesTransport(() => [rawRule('0prFAKE1')]);

    await loadOrgRules(makeApiRequest, ORG_A);
    await loadOrgRules(makeApiRequest, ORG_A, { force: true });

    expect(rulesRequests(makeApiRequest)).toBe(2);
  });
});

describe('loadOrgRules · two orgs', () => {
  it('never serves one org’s walk to another', async () => {
    const makeApiRequest = vi
      .fn<(endpoint: string) => Promise<RequestResult>>()
      .mockResolvedValueOnce({ success: true, data: [rawRule('0prORGA')], headers: {} })
      .mockResolvedValueOnce({ success: true, data: [rawRule('0prORGB')], headers: {} });

    const a = await loadOrgRules(makeApiRequest, ORG_A);
    const b = await loadOrgRules(makeApiRequest, ORG_B);
    const aAgain = await loadOrgRules(makeApiRequest, ORG_A);

    expect(a.rules.map((r) => r.id)).toEqual(['0prORGA']);
    expect(b.rules.map((r) => r.id)).toEqual(['0prORGB']);
    expect(aAgain.rules.map((r) => r.id)).toEqual(['0prORGA']);
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
  });

  it('never serves one org’s snapshot to another', async () => {
    seedWalked(ORG_A, 'rules', [rawRule('0prORGA')]);
    const makeApiRequest = rulesTransport(() => [rawRule('0prORGB')]);

    const b = await loadOrgRules(makeApiRequest, ORG_B);

    expect(b.rules.map((r) => r.id)).toEqual(['0prORGB']);
    expect(rulesRequests(makeApiRequest)).toBe(1);
  });

  it('shares nothing when the org is not known', async () => {
    const makeApiRequest = rulesTransport(() => [rawRule('0prFAKE1')]);

    await loadOrgRules(makeApiRequest, null);
    await loadOrgRules(makeApiRequest, null);

    expect(rulesRequests(makeApiRequest)).toBe(2);
  });
});

describe('noteRuleWrite', () => {
  it('makes the next read reflect the write, though the snapshot predates it', async () => {
    seedWalked(ORG_A, 'rules', [rawRule('0prBEFORE')]);
    const makeApiRequest = rulesTransport(() => [rawRule('0prBEFORE'), rawRule('0prCREATED')]);
    expect((await loadOrgRules(makeApiRequest, ORG_A)).rules.map((r) => r.id)).toEqual([
      '0prBEFORE',
    ]);
    vi.spyOn(Date, 'now').mockReturnValue(WALKED_AT + 1_000);

    await noteRuleWrite({ origin: ORG_A, tabId: 7 });
    const read = await loadOrgRules(makeApiRequest, ORG_A);

    expect(read.source).toBe('walk');
    expect(read.rules.map((r) => r.id)).toEqual(['0prBEFORE', '0prCREATED']);
    expect(rulesRequests(makeApiRequest)).toBe(1);
  });

  it('marks the org’s rules collection incomplete and asks for a non-forced sync', async () => {
    seedWalked(ORG_A, 'rules', [rawRule('0prBEFORE')]);

    await noteRuleWrite({ origin: ORG_A, tabId: 7 });

    expect(orgSnapshotStore.patchMeta).toHaveBeenCalledWith('rules', ORG_A, { complete: false });
    await vi.waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith({
        action: 'syncSnapshot',
        origin: ORG_A,
        tabId: 7,
        force: false,
      }),
    );
  });

  it('drops a held walk for every org even when the write’s org is unknown', async () => {
    const makeApiRequest = rulesTransport(() => [rawRule('0prFAKE1')]);
    await loadOrgRules(makeApiRequest, ORG_A);
    await loadOrgRules(makeApiRequest, ORG_B);

    await noteRuleWrite();
    await loadOrgRules(makeApiRequest, ORG_A);
    await loadOrgRules(makeApiRequest, ORG_B);

    expect(rulesRequests(makeApiRequest)).toBe(4);
    expect(orgSnapshotStore.patchMeta).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('refuses a walk that was already in flight when the write landed', async () => {
    let release: (value: RequestResult) => void = () => {};
    const makeApiRequest = vi
      .fn<(endpoint: string) => Promise<RequestResult>>()
      .mockImplementationOnce(
        () =>
          new Promise<RequestResult>((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValue({ success: true, data: [rawRule('0prAFTER')], headers: {} });

    const inFlight = loadOrgRules(makeApiRequest, ORG_A);
    await vi.waitFor(() => expect(makeApiRequest).toHaveBeenCalledTimes(1));
    await noteRuleWrite();
    release({ success: true, data: [rawRule('0prBEFORE')], headers: {} });
    await inFlight;

    const read = await loadOrgRules(makeApiRequest, ORG_A);

    expect(read.rules.map((r) => r.id)).toEqual(['0prAFTER']);
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
  });

  it('trusts the snapshot again once a walk starts after the write', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(WALKED_AT + 1_000);
    await noteRuleWrite();
    expect(snapshotRulesCurrent({ complete: true, lastFullWalkAt: WALKED_AT })).toBe(false);
    expect(snapshotRulesCurrent({ complete: true, lastFullWalkAt: WALKED_AT + 2_000 })).toBe(true);
    expect(snapshotRulesCurrent({ complete: false, lastFullWalkAt: WALKED_AT + 2_000 })).toBe(
      false,
    );
  });

  it('is what a rule write calls: after an activate, the next read reflects it', async () => {
    seedWalked(ORG_A, 'rules', [{ ...rawRule('0prFAKE1'), status: 'INACTIVE' }]);
    const makeApiRequest = vi.fn(async (endpoint: string): Promise<RequestResult> => {
      if (endpoint.endsWith('/lifecycle/activate')) return { success: true };
      return { success: true, data: [rawRule('0prFAKE1')], headers: {} };
    });
    const before = await loadOrgRules(makeApiRequest, ORG_A);
    expect(before.rules[0].status).toBe('INACTIVE');
    vi.spyOn(Date, 'now').mockReturnValue(WALKED_AT + 1_000);

    const writes = createRuleWriteOperations(makeFakeCore({ makeApiRequest }), ORG_A);
    expect(await writes.activateGroupRule('0prFAKE1')).toEqual({ kind: 'done' });
    const after = await loadOrgRules(makeApiRequest, ORG_A);

    expect(after.rules[0].status).toBe('ACTIVE');
    expect(after.stats.active).toBe(1);
  });

  it('drops the membership rule inventory, so the next membership load re-reads the rules', async () => {
    let rows = [rawRule('0prBEFORE')];
    const makeApiRequest = rulesTransport(() => rows);
    // How `useUserMemberships` holds the inventory: under its own family, filled
    // from the org-rules source.
    const membershipLoad = () =>
      getOrFetch(cacheKeys.ruleInventory(ORG_A), async () =>
        (await loadOrgRules(makeApiRequest, ORG_A)).rules.map((r) => r.id),
      );
    expect(await membershipLoad()).toEqual(['0prBEFORE']);

    rows = [rawRule('0prBEFORE'), rawRule('0prCREATED')];
    await noteRuleWrite({ origin: ORG_A, tabId: 7 });

    expect(await membershipLoad()).toEqual(['0prBEFORE', '0prCREATED']);
    expect(rulesRequests(makeApiRequest)).toBe(2);
  });

  it('still invalidates when the sync request cannot be sent', async () => {
    sendMessage.mockRejectedValue(new Error('No receiver'));
    const makeApiRequest = rulesTransport(() => [rawRule('0prFAKE1')]);
    await loadOrgRules(makeApiRequest, ORG_A);

    await expect(noteRuleWrite({ origin: ORG_A, tabId: 7 })).resolves.toBeUndefined();
    await loadOrgRules(makeApiRequest, ORG_A);

    expect(rulesRequests(makeApiRequest)).toBe(2);
  });
});
