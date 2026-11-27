/**
 * Tests for the read-only group discovery/search operations. The transport
 * (`CoreApi`) is fully mocked, and every paginating loop is fed a terminating
 * sequence (a page with a `rel="next"` link, then one without).
 */
import { OktaRequestError } from '../../../shared/scheduler/requestResult';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createGroupDiscoveryOperations } from './groupDiscovery';
import type { CoreApi } from './core';
import { loadOrgRules, resetRuleWriteState } from '../fetchGroupRulesRequest';
import { makeFakeCore } from '@/test/factories/coreApi';
import { orgSnapshotStore } from '../../../shared/snapshot/orgSnapshotStore';
import { resetEntityCache } from '../../cache/entityCache';
import { emptySyncMeta } from '../../../shared/snapshot/syncMeta';
import type { SnapshotCollection } from '../../../shared/snapshot/types';

// The org snapshot is both the rules source when its walk is complete and the
// id->name source the walk formats against. Mocked at the store rather than at
// `loadCachedGroupIndex` so the real index-building code — including the
// `complete` gate that suppresses `missingGroupIds` — is the code under test.
vi.mock('../../../shared/snapshot/orgSnapshotStore', () => ({
  orgSnapshotStore: {
    getCollection: vi.fn().mockResolvedValue([]),
    getMeta: vi.fn().mockResolvedValue({ complete: false }),
  },
}));

/** The connected org every rules read is scoped by. */
const ORIGIN = 'https://example.okta.com';

/** Per-collection snapshot state the store double serves. */
const snapshot = new Map<SnapshotCollection, { rows: unknown[]; complete: boolean }>();

/** Seed the snapshot's `rules` collection as a completed background walk leaves it. */
function seedSnapshotRules(rows: unknown[]): void {
  snapshot.set('rules', { rows, complete: true });
}

/** Seed the snapshot's `groups` collection. */
function seedGroups(rows: unknown[], complete: boolean): void {
  snapshot.set('groups', { rows, complete });
}

/** Build a fake CoreApi whose transport is fully mocked. */
const makeCore = (overrides: Partial<CoreApi> = {}): CoreApi =>
  makeFakeCore({
    makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: {} }),
    ...overrides,
  });

/**
 * One `/api/v1/groups/rules` row in the minimal shape `oktaGroupRuleSchema`
 * accepts: `id`, `name` and a `GroupRuleStatus` are all required, and the walk
 * drops a row missing any of them before it reaches any consumer.
 *
 * @param overrides - Extra fields the case exercises (`status`, `conditions`, …).
 */
const rule = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  name: `rule ${id}`,
  status: 'ACTIVE',
  ...overrides,
});

/** A `rel="next"` Link header pointing at a fake, origin-relative next page. */
const NEXT_LINK =
  '<https://fake.okta.example.com/api/v1/groups?after=CURSOR2&limit=200&expand=stats>; rel="next"';

beforeEach(() => {
  vi.clearAllMocks();
  resetEntityCache();
  resetRuleWriteState();
  snapshot.clear();
  vi.mocked(orgSnapshotStore.getCollection).mockImplementation(
    async (collection: SnapshotCollection) => snapshot.get(collection)?.rows ?? [],
  );
  vi.mocked(orgSnapshotStore.getMeta).mockImplementation(
    async (collection: SnapshotCollection, origin: string) => {
      const held = snapshot.get(collection);
      return {
        ...emptySyncMeta(origin, collection),
        complete: held?.complete ?? false,
        lastFullWalkAt: held?.complete ? 1_800_000_000_000 : null,
        itemCount: held?.rows.length ?? null,
      };
    },
  );
});

describe('getAllGroups', () => {
  it('follows Link pagination and concatenates every page, reporting progress', async () => {
    const makeApiRequest = vi
      .fn()
      // Page 1: two groups + a next link.
      .mockResolvedValueOnce({
        success: true,
        data: [{ id: 'g1' }, { id: 'g2' }],
        headers: { link: NEXT_LINK },
      })
      // Page 2: one group + NO next link -> loop terminates.
      .mockResolvedValueOnce({ success: true, data: [{ id: 'g3' }], headers: {} });
    const core = makeCore({ makeApiRequest });
    const onProgress = vi.fn();

    const groups = await createGroupDiscoveryOperations(core).getAllGroups(onProgress);

    expect(groups.map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
    // First page uses the seed URL; second uses the parsed relative next URL.
    expect(makeApiRequest).toHaveBeenNthCalledWith(1, '/api/v1/groups?limit=200&expand=stats', {
      reason: 'List all groups',
    });
    expect(makeApiRequest).toHaveBeenNthCalledWith(
      2,
      '/api/v1/groups?after=CURSOR2&limit=200&expand=stats',
      { reason: 'List all groups' },
    );
    expect(onProgress).toHaveBeenNthCalledWith(1, 2, 2);
    expect(onProgress).toHaveBeenNthCalledWith(2, 3, 3);
  });

  it('returns a single page when there is no next link, and works without onProgress', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: [{ id: 'only' }] }),
    });

    const groups = await createGroupDiscoveryOperations(core).getAllGroups();

    expect(groups.map((g) => g.id)).toEqual(['only']);
  });

  it('treats a missing data array as an empty page', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true }),
    });

    const groups = await createGroupDiscoveryOperations(core).getAllGroups();

    expect(groups).toEqual([]);
  });

  it('throws with the server error message when a page fails', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false, error: 'boom' }),
    });

    await expect(createGroupDiscoveryOperations(core).getAllGroups()).rejects.toThrow('boom');
  });

  it('throws a default message when a failed page carries no error', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false }),
    });

    await expect(createGroupDiscoveryOperations(core).getAllGroups()).rejects.toThrow(
      'Failed to fetch groups',
    );
  });
});

describe('getGroupMemberCount', () => {
  it('returns the first-page count when there are more pages', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({
      success: true,
      data: new Array(200).fill({ id: 'u' }),
      headers: { link: '<https://fake.okta.example.com/next>; rel="next"' },
    });
    const core = makeCore({ makeApiRequest });

    const count = await createGroupDiscoveryOperations(core).getGroupMemberCount('g1');

    expect(count).toBe(200);
    expect(makeApiRequest).toHaveBeenCalledWith('/api/v1/groups/g1/users?limit=200', {
      reason: 'Get group member count',
    });
  });

  it('returns the first-page count when there is only one page (capital-L header)', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'a' }, { id: 'b' }],
        headers: { Link: '<https://fake.okta.example.com/self>; rel="self"' },
      }),
    });

    const count = await createGroupDiscoveryOperations(core).getGroupMemberCount('g1');

    expect(count).toBe(2);
  });

  it('returns 0 when the request is unsuccessful', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false }),
    });

    expect(await createGroupDiscoveryOperations(core).getGroupMemberCount('g1')).toBe(0);
  });

  it('returns 0 when the transport throws', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockRejectedValue(new Error('network down')),
    });

    expect(await createGroupDiscoveryOperations(core).getGroupMemberCount('g1')).toBe(0);
  });
});

describe('getGroupRulesForGroup', () => {
  it('serves a completed snapshot without fetching', async () => {
    seedSnapshotRules([rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } })]);
    const core = makeCore();

    const rules = await createGroupDiscoveryOperations(core, ORIGIN).getGroupRulesForGroup('g1');

    expect(rules.map((r) => r.id)).toEqual(['r1']);
    expect(core.makeApiRequest).not.toHaveBeenCalled();
  });

  it('serves an empty completed snapshot as no rules, without fetching', async () => {
    seedSnapshotRules([]);
    const core = makeCore();

    const rules = await createGroupDiscoveryOperations(core, ORIGIN).getGroupRulesForGroup('g1');

    expect(rules).toEqual([]);
    expect(core.makeApiRequest).not.toHaveBeenCalled();
  });

  it('fetches when the snapshot cannot answer and returns only rules targeting the group', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({
        success: true,
        data: [
          rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1', 'g9'] } } }),
          rule('r2', { actions: { assignUserToGroups: { groupIds: ['g2'] } } }),
          rule('r3'), // no actions at all -> filtered out
        ],
      }),
    });

    const rules = await createGroupDiscoveryOperations(core).getGroupRulesForGroup('g1');

    expect(rules.map((r) => (r as { id: string }).id)).toEqual(['r1']);
    expect(core.makeApiRequest).toHaveBeenCalledWith('/api/v1/groups/rules?limit=200', {
      reason: 'Load group rules',
    });
  });

  it('populates userAttributes on the walk path', async () => {
    // `userAttributes` is synthesised client-side by `formatRuleForDisplay`.
    // Without it `membershipAnalysis.inferBestMatchRule` collapses into a
    // positional guess.
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            id: 'r1',
            name: 'Engineering feeder',
            status: 'ACTIVE',
            conditions: {
              expression: {
                value: 'user.department == "Engineering" && user.title == "Engineer"',
                type: 'urn:okta:expression:1.0',
              },
            },
            actions: { assignUserToGroups: { groupIds: ['g1'] } },
          },
        ],
      }),
    });

    const rules = await createGroupDiscoveryOperations(core).getGroupRulesForGroup('g1');

    expect(rules).toHaveLength(1);
    expect(rules[0].userAttributes).toEqual(['department', 'title']);
  });

  it('holds the org-wide rules with the snapshot group names, not bare ids', async () => {
    // A payload held without `groupNames`/`allGroupNamesMap`/`missingGroupIds`
    // serves the Rules tab raw ids for the whole five-minute TTL.
    seedGroups(
      [
        { id: '00gFAKEtarget0000001', profile: { name: 'Engineering' } },
        { id: '00gFAKEcondition0001', profile: { name: 'Contractors' } },
      ],
      true,
    );

    const makeApiRequest = vi.fn().mockResolvedValue({
      success: true,
      data: [
        rule('r1', {
          conditions: {
            expression: {
              value: 'isMemberOfGroup("00gFAKEcondition0001")',
              type: 'urn:okta:expression:1.0',
            },
          },
          actions: {
            assignUserToGroups: { groupIds: ['00gFAKEtarget0000001', '00gFAKEgone000000001'] },
          },
        }),
      ],
    });
    const ops = createGroupDiscoveryOperations(makeCore({ makeApiRequest }), ORIGIN);

    const rules = await ops.ensureGroupRulesLoaded();

    expect(rules).not.toBeNull();
    expect(rules?.[0].groupNames).toEqual(['Engineering', '00gFAKEgone000000001']);
    // The condition's group is named too, which is what a rendered condition
    // reads from.
    expect(rules?.[0].allGroupNamesMap).toEqual({
      '00gFAKEtarget0000001': 'Engineering',
      '00gFAKEcondition0001': 'Contractors',
    });
    // The walk finished, so the question could be asked: one target has no group
    // behind it.
    expect(rules?.[0].missingGroupIds).toEqual(['00gFAKEgone000000001']);
    // And the same enriched rows are what is held: a second reader gets them
    // without a second walk.
    expect(await ops.ensureGroupRulesLoaded()).toEqual(rules);
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('returns the same shape from the snapshot and walk paths', async () => {
    const raw = {
      id: 'r1',
      name: 'Engineering feeder',
      status: 'ACTIVE' as const,
      type: 'group_rule',
      created: '2020-01-01T00:00:00.000Z',
      lastUpdated: '2024-01-01T00:00:00.000Z',
      conditions: {
        expression: {
          value: 'user.department == "Engineering"',
          type: 'urn:okta:expression:1.0',
        },
      },
      actions: { assignUserToGroups: { groupIds: ['g1'] } },
    };

    // Snapshot cannot answer: walked, formatted, filtered.
    const walkCore = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: [raw] }),
    });
    const walkRules = await createGroupDiscoveryOperations(walkCore).getGroupRulesForGroup('g1');

    // Snapshot answers: the same row, read from the store.
    seedSnapshotRules([raw]);
    const snapshotCore = makeCore();
    const snapshotRules = await createGroupDiscoveryOperations(
      snapshotCore,
      ORIGIN,
    ).getGroupRulesForGroup('g1');
    expect(snapshotCore.makeApiRequest).not.toHaveBeenCalled();

    expect(walkRules).toHaveLength(1);
    expect(snapshotRules).toHaveLength(1);
    expect(Object.keys(walkRules[0]).sort()).toEqual(Object.keys(snapshotRules[0]).sort());
    expect(walkRules[0]).toEqual(snapshotRules[0]);
  });

  it('selects exactly the formatted rules targeting the requested group', async () => {
    const withGroups = (id: string, groupIds: string[]) => ({
      id,
      name: `rule ${id}`,
      status: 'ACTIVE',
      conditions: { expression: { value: `user.department == "${id}"` } },
      actions: { assignUserToGroups: { groupIds } },
    });
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({
        success: true,
        data: [
          withGroups('r1', ['g1', 'g9']),
          withGroups('r2', ['g2']),
          withGroups('r3', ['g9', 'g1']),
          { id: 'r4', name: 'no actions', status: 'ACTIVE' },
        ],
      }),
    });

    const rules = await createGroupDiscoveryOperations(core).getGroupRulesForGroup('g1');

    expect(rules.map((r) => r.id)).toEqual(['r1', 'r3']);
    // Filtering happens on the FORMATTED shape, whose target ids live on
    // `groupIds` rather than `actions.assignUserToGroups.groupIds`.
    expect(rules.every((r) => r.groupIds.includes('g1'))).toBe(true);
  });

  it('treats missing data as no rules on a walk', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true }),
    });

    expect(await createGroupDiscoveryOperations(core).getGroupRulesForGroup('g1')).toEqual([]);
  });

  // Inverted (Recovery PR): a failed read is not "no rule feeds this group";
  // it throws with the failing status so the rung can say why.
  it('throws with the status when the rules fetch is unsuccessful', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false, status: 503 }),
    });

    const read = createGroupDiscoveryOperations(core).getGroupRulesForGroup('g1');
    await expect(read).rejects.toBeInstanceOf(OktaRequestError);
    await expect(read).rejects.toMatchObject({ status: 503 });
  });

  it('rethrows when the transport throws', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockRejectedValue(new Error('offline')),
    });

    // Retargeted (security review): the thrown error keeps the status, never Okta's text.
    // The walk reports the transport failure with no status.
    await expect(
      createGroupDiscoveryOperations(core).getGroupRulesForGroup('g1'),
    ).rejects.toMatchObject({ status: undefined });
  });
});

describe('getGroupRulesForGroup pagination + one shared walk', () => {
  const RULES_NEXT_LINK =
    '<https://fake.okta.example.com/api/v1/groups/rules?after=CURSOR2&limit=200>; rel="next"';

  it('accumulates rules across multiple pages on a walk', async () => {
    const makeApiRequest = vi
      .fn()
      // Page 1: one matching + one non-matching rule, with a next link.
      .mockResolvedValueOnce({
        success: true,
        data: [
          rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } }),
          rule('r2', { actions: { assignUserToGroups: { groupIds: ['g2'] } } }),
        ],
        headers: { link: RULES_NEXT_LINK },
      })
      // Page 2: another matching rule, NO next link -> loop terminates.
      .mockResolvedValueOnce({
        success: true,
        data: [
          rule('r3', {
            status: 'INACTIVE',
            actions: { assignUserToGroups: { groupIds: ['g1'] } },
          }),
        ],
        headers: {},
      });
    const core = makeCore({ makeApiRequest });

    const rules = await createGroupDiscoveryOperations(core).getGroupRulesForGroup('g1');

    // Matching rules from BOTH pages are returned (no >200-rule truncation).
    expect(rules.map((r) => (r as { id: string }).id)).toEqual(['r1', 'r3']);
    expect(makeApiRequest).toHaveBeenNthCalledWith(1, '/api/v1/groups/rules?limit=200', {
      reason: 'Load group rules',
    });
    expect(makeApiRequest).toHaveBeenNthCalledWith(
      2,
      '/api/v1/groups/rules?after=CURSOR2&limit=200',
      { reason: 'Load group rules' },
    );
  });

  it('holds the full walked list with aggregate stats, so any group is served next', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({
      success: true,
      data: [
        rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } }),
        rule('r2', { status: 'INACTIVE', actions: { assignUserToGroups: { groupIds: ['g2'] } } }),
      ],
    });

    await createGroupDiscoveryOperations(
      makeCore({ makeApiRequest }),
      ORIGIN,
    ).getGroupRulesForGroup('g1');
    const held = await loadOrgRules(makeApiRequest, ORIGIN);

    // ALL rules are held (not just this group's) so any group can be served next.
    expect(held.rules.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(held.rawRules.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(held.stats).toEqual({ total: 2, active: 1, inactive: 1, conflicts: 0 });
    expect(held.conflicts).toEqual([]);
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('serves a second call from the held walk without a second fetch', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({
      success: true,
      data: [rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } })],
    });
    const ops = createGroupDiscoveryOperations(makeCore({ makeApiRequest }), ORIGIN);

    const first = await ops.getGroupRulesForGroup('g1');
    expect(first.map((r) => (r as { id: string }).id)).toEqual(['r1']);
    expect(makeApiRequest).toHaveBeenCalledTimes(1);

    const second = await ops.getGroupRulesForGroup('g1');
    expect(second.map((r) => (r as { id: string }).id)).toEqual(['r1']);
    // No additional fetch: the second call was served from the held walk.
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('issues exactly one rules walk for two concurrent lookups on a cold org', async () => {
    // A group open asks twice at once — the rules for its rung and the member
    // analysis. Both must ride one listing.
    let release: (value: unknown) => void = () => {};
    const makeApiRequest = vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const ops = createGroupDiscoveryOperations(makeCore({ makeApiRequest } as never), ORIGIN);

    const first = ops.getGroupRulesForGroup('g1');
    const second = ops.getGroupRulesForGroup('g2');
    await vi.waitFor(() => expect(makeApiRequest).toHaveBeenCalledTimes(1));
    release({
      success: true,
      data: [
        rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } }),
        rule('r2', { actions: { assignUserToGroups: { groupIds: ['g2'] } } }),
      ],
    });

    expect((await first).map((r) => r.id)).toEqual(['r1']);
    expect((await second).map((r) => r.id)).toEqual(['r2']);
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('resolves the org from the request tab when the caller passes none', async () => {
    // `useGroupSource` builds its operations without an origin; the tab its
    // requests go through names the org, so its two reads still share one walk.
    const tabsGet = vi.fn(async () => ({ url: `${ORIGIN}/admin/group/00gFAKE` }));
    (chrome.tabs as unknown as { get: unknown }).get = tabsGet;
    try {
      const makeApiRequest = vi.fn().mockResolvedValue({
        success: true,
        data: [rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } })],
      });
      const ops = createGroupDiscoveryOperations(makeCore({ makeApiRequest }));

      await Promise.all([ops.getGroupRulesForGroup('g1'), ops.getGroupRulesForGroup('g1')]);

      expect(tabsGet).toHaveBeenCalledWith(1);
      expect(makeApiRequest).toHaveBeenCalledTimes(1);
    } finally {
      delete (chrome.tabs as unknown as { get?: unknown }).get;
    }
  });
});

/**
 * The org-wide rules walk validates every page against `oktaGroupRuleSchema`: a
 * row that fails is dropped, the rest of the page survives, and the drop is
 * warned about with counts only.
 */
describe('org rules walk boundary validation (D-065)', () => {
  /**
   * A rule whose `actions.assignUserToGroups.groupIds` is not an array of
   * strings — an end-user-controllable field. It still lists the requested
   * group, so it is selected by `getGroupRulesForGroup('g1')`.
   */
  const malformedGroupIds = {
    id: 'rBAD',
    name: 'Malformed targets',
    status: 'ACTIVE',
    actions: { assignUserToGroups: { groupIds: ['g1', { $ne: 1 }] } },
  };

  it('drops a rule with malformed groupIds while keeping the valid rule beside it', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({
        success: true,
        data: [
          malformedGroupIds,
          rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } }),
        ],
      }),
    });

    const rules = await createGroupDiscoveryOperations(core).getGroupRulesForGroup('g1');

    // The consumer sees only the valid rule.
    expect(rules.map((r) => r.id)).toEqual(['r1']);
  });

  it('never holds the malformed rule, and counts it out of the stats', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({
      success: true,
      data: [
        malformedGroupIds,
        rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } }),
      ],
    });

    await createGroupDiscoveryOperations(
      makeCore({ makeApiRequest }),
      ORIGIN,
    ).getGroupRulesForGroup('g1');
    const held = await loadOrgRules(makeApiRequest, ORIGIN);

    expect(makeApiRequest).toHaveBeenCalledTimes(1);
    expect(held.rules.map((r) => r.id)).toEqual(['r1']);
    expect(held.rawRules.map((r) => r.id)).toEqual(['r1']);
    // The dropped row is not counted as a rule the org has.
    expect(held.stats).toEqual({ total: 1, active: 1, inactive: 0, conflicts: 0 });
  });

  // `INVALID` is the third value of Okta's `GroupRuleStatus` — the state a rule
  // takes when it stops being evaluable, and exactly the row a broken-rule
  // surface exists to show.
  it('holds an INVALID rule rather than dropping it (D-085)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const makeApiRequest = vi.fn().mockResolvedValue({
        success: true,
        data: [
          rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } }),
          rule('rBROKEN', {
            status: 'INVALID',
            actions: { assignUserToGroups: { groupIds: ['gGONE'] } },
          }),
        ],
      });

      await createGroupDiscoveryOperations(
        makeCore({ makeApiRequest }),
        ORIGIN,
      ).ensureGroupRulesLoaded();
      const { rules: formattedRules, rawRules, stats } = await loadOrgRules(makeApiRequest, ORIGIN);

      expect(rawRules.map((r) => r.id)).toEqual(['r1', 'rBROKEN']);
      // The status survives the formatter too, so the row can mark it.
      expect(formattedRules.map((r) => [r.id, r.status])).toEqual([
        ['r1', 'ACTIVE'],
        ['rBROKEN', 'INVALID'],
      ]);
      // Counted in the total, but claimed by neither ACTIVE nor INACTIVE: a
      // broken rule is not a paused one.
      expect(stats).toEqual({ total: 2, active: 1, inactive: 0, conflicts: 0 });
      // Nothing was dropped, so the walk has nothing to warn about.
      expect(
        warn.mock.calls.find(
          ([, message]) => message === 'Dropped malformed items from Okta list response',
        ),
      ).toBeUndefined();
    } finally {
      warn.mockRestore();
    }
  });

  it('drops a rule whose status is outside Okta’s GroupRuleStatus vocabulary', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({
      success: true,
      data: [
        { id: 'rWEIRD', name: 'Unknown status', status: 'PENDING' },
        rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } }),
      ],
    });

    await createGroupDiscoveryOperations(
      makeCore({ makeApiRequest }),
      ORIGIN,
    ).ensureGroupRulesLoaded();
    const { rawRules } = await loadOrgRules(makeApiRequest, ORIGIN);

    expect(rawRules.map((r) => r.id)).toEqual(['r1']);
  });

  it('reports the drop with counts only — never the row, its expression, or its ids', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const core = makeCore({
        makeApiRequest: vi.fn().mockResolvedValue({
          success: true,
          data: [
            malformedGroupIds,
            rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } }),
          ],
        }),
      });

      await createGroupDiscoveryOperations(core).getGroupRulesForGroup('g1');

      const walkWarning = warn.mock.calls.find(
        ([, message]) => message === 'Dropped malformed items from Okta list response',
      );
      expect(walkWarning).toBeDefined();
      // Structural equality is the point: the payload is exactly the counts, so
      // no rule id, expression or target group id can ride along.
      expect(walkWarning?.[2]).toEqual({
        context: 'GET /api/v1/groups/rules',
        dropped: 1,
        total: 2,
      });
    } finally {
      warn.mockRestore();
    }
  });

  it('stays silent when every row validates', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const core = makeCore({
        makeApiRequest: vi.fn().mockResolvedValue({
          success: true,
          data: [rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } })],
        }),
      });

      await createGroupDiscoveryOperations(core).getGroupRulesForGroup('g1');

      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe('ensureGroupRulesLoaded', () => {
  const RULES_NEXT_LINK =
    '<https://fake.okta.example.com/api/v1/groups/rules?after=CURSOR2&limit=200>; rel="next"';

  it('serves a completed snapshot without issuing any request', async () => {
    seedSnapshotRules([rule('r1')]);
    const makeApiRequest = vi.fn();
    const core = makeCore({ makeApiRequest });

    const rules = await createGroupDiscoveryOperations(core, ORIGIN).ensureGroupRulesLoaded();

    expect(rules?.map((r) => r.id)).toEqual(['r1']);
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it('when the snapshot cannot answer, fetches the org-wide listing ONCE and holds it', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce({
        success: true,
        data: [rule('r1', { actions: { assignUserToGroups: { groupIds: ['g1'] } } })],
        headers: { link: RULES_NEXT_LINK },
      })
      .mockResolvedValueOnce({
        success: true,
        data: [
          rule('r2', { status: 'INACTIVE', actions: { assignUserToGroups: { groupIds: ['g2'] } } }),
        ],
        headers: {},
      });
    const core = makeCore({ makeApiRequest });

    const rules = await createGroupDiscoveryOperations(core, ORIGIN).ensureGroupRulesLoaded();

    expect(rules?.map((r) => r.id)).toEqual(['r1', 'r2']);
    // One org-wide listing (paged), never one request per group.
    expect(makeApiRequest).toHaveBeenNthCalledWith(1, '/api/v1/groups/rules?limit=200', {
      reason: 'Load group rules',
    });
    expect(makeApiRequest).toHaveBeenNthCalledWith(
      2,
      '/api/v1/groups/rules?after=CURSOR2&limit=200',
      { reason: 'Load group rules' },
    );
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
    const { stats } = await loadOrgRules(makeApiRequest, ORIGIN);
    expect(stats).toEqual({ total: 2, active: 1, inactive: 1, conflicts: 0 });
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
  });

  it('returns null (never throws) when the listing fails, so the group load can continue', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue({ success: false, error: 'boom' });
    const core = makeCore({ makeApiRequest });

    await expect(
      createGroupDiscoveryOperations(core, ORIGIN).ensureGroupRulesLoaded(),
    ).resolves.toBeNull();
    // Nothing was held: the next read asks again rather than serving the failure.
    await expect(
      createGroupDiscoveryOperations(core, ORIGIN).ensureGroupRulesLoaded(),
    ).resolves.toBeNull();
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
  });
});

describe('searchGroups', () => {
  it('short-circuits to [] for empty or too-short queries without fetching', async () => {
    const core = makeCore();
    const ops = createGroupDiscoveryOperations(core);

    expect(await ops.searchGroups('')).toEqual([]);
    expect(await ops.searchGroups('a')).toEqual([]);
    expect(core.makeApiRequest).not.toHaveBeenCalled();
  });

  it('maps hits and applies fallbacks for missing profile fields', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({
        success: true,
        data: [
          { id: 'g1', type: 'APP_GROUP', profile: { name: 'Admins', description: 'desc' } },
          { id: 'g2', profile: {} }, // name falls back to id, type to OKTA_GROUP
        ],
      }),
    });

    const results = await createGroupDiscoveryOperations(core).searchGroups('adm');

    expect(results).toEqual([
      { id: 'g1', name: 'Admins', description: 'desc', type: 'APP_GROUP' },
      { id: 'g2', name: 'g2', description: '', type: 'OKTA_GROUP' },
    ]);
    expect(core.makeApiRequest).toHaveBeenCalledWith('/api/v1/groups?q=adm&limit=20', {
      reason: 'Search groups by name',
    });
  });

  it('encodes the query in the request URL', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: [] }),
    });

    await createGroupDiscoveryOperations(core).searchGroups('a b&c');

    expect(core.makeApiRequest).toHaveBeenCalledWith('/api/v1/groups?q=a%20b%26c&limit=20', {
      reason: 'Search groups by name',
    });
  });

  it('returns [] when the response is unsuccessful', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false }),
    });

    expect(await createGroupDiscoveryOperations(core).searchGroups('adm')).toEqual([]);
  });

  it('returns [] when the transport throws', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockRejectedValue(new Error('down')),
    });

    expect(await createGroupDiscoveryOperations(core).searchGroups('adm')).toEqual([]);
  });
});

describe('getGroupById', () => {
  it('returns a mapped record on success', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'g1', type: 'OKTA_GROUP', profile: { name: 'Eng', description: 'team' } },
      }),
    });

    const group = await createGroupDiscoveryOperations(core).getGroupById('g1');

    expect(group).toEqual({ id: 'g1', name: 'Eng', description: 'team', type: 'OKTA_GROUP' });
    expect(core.makeApiRequest).toHaveBeenCalledWith('/api/v1/groups/g1', {
      reason: 'Fetch group by ID',
    });
  });

  it('applies fallbacks when profile fields and type are missing', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: true, data: { id: 'g2' } }),
    });

    expect(await createGroupDiscoveryOperations(core).getGroupById('g2')).toEqual({
      id: 'g2',
      name: 'g2',
      description: '',
      type: 'OKTA_GROUP',
    });
  });

  it('returns null when the response is unsuccessful', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockResolvedValue({ success: false }),
    });

    expect(await createGroupDiscoveryOperations(core).getGroupById('g1')).toBeNull();
  });

  it('returns null when the transport throws', async () => {
    const core = makeCore({
      makeApiRequest: vi.fn().mockRejectedValue(new Error('boom')),
    });

    expect(await createGroupDiscoveryOperations(core).getGroupById('g1')).toBeNull();
  });
});

/**
 * An id is untrusted input (D-167): one holding `/` must stay a single encoded
 * segment, or it addresses a different endpoint than the operation names.
 */
describe('hostile ids reach the transport as one encoded segment (D-167)', () => {
  it('encodes the group id on the member-count and by-id reads', async () => {
    const hostile = 'x/lifecycle/deactivate';
    const makeApiRequest = vi.fn().mockResolvedValue({ success: true, data: [], headers: {} });
    const ops = createGroupDiscoveryOperations(makeFakeCore({ makeApiRequest }));

    await ops.getGroupMemberCount(hostile);
    await ops.getGroupById(hostile);

    expect(makeApiRequest.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      '/api/v1/groups/x%2Flifecycle%2Fdeactivate/users?limit=200',
      '/api/v1/groups/x%2Flifecycle%2Fdeactivate',
    ]);
  });
});
