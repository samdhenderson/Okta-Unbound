/**
 * @module hooks/useOktaApi/appProfileOperations.test
 * @description The assignment-profile reads, driven through a fake CoreApi:
 * the preflight's short-circuit spends no `/api/v1/apps` request, the scan's
 * plan declares a 40-a-minute apps leg, cancellation stops the walk, and a
 * failed step is reported by name.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createAppProfileOperations, ASSIGNMENT_SCAN_OPERATION } from './appProfileOperations';
import {
  makeFakeCore,
  passThroughWithPlan,
  sequentialRunOperation,
} from '@/test/factories/coreApi';
import { peek, resetEntityCache, setEntry } from '../../cache/entityCache';
import { cacheKeys } from '../../cache/keys';
import { OperationCancelledError } from '@/shared/scheduler/cancellation';
import type { RequestResult } from '@/shared/scheduler/types';
import type { OktaUser } from './types';

const APP = '0oaFAKE0000000000001';
const G1 = '00gFAKE0000000000001';

const ok = (data: unknown, headers: Record<string, string> = {}): RequestResult => ({
  success: true,
  data,
  headers,
});

const oktaUser = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  status: 'ACTIVE',
  type: { id: 'otyFAKE1' },
  profile: {
    login: `${id}@example.com`,
    email: `${id}@example.com`,
    firstName: 'A',
    lastName: 'B',
    ...extra,
  },
});

/** Schema: one group-settable `role`, one mapped `dept`, one user-personal `nick`. */
const SCHEMA = {
  definitions: {
    custom: {
      properties: {
        role: { type: 'string', scope: 'NONE' },
        dept: { type: 'string', scope: 'NONE' },
        nick: { type: 'string', scope: 'SELF' },
      },
    },
  },
};
const PERSONAL_ONLY = {
  definitions: { custom: { properties: { nick: { type: 'string', scope: 'SELF' } } } },
};
const MAPPING_LIST = [
  {
    id: 'prmFAKE1',
    source: { id: 'otyFAKE1', type: 'user' },
    target: { id: APP, type: 'appuser' },
  },
  // App→Okta: never read.
  {
    id: 'prmFAKE2',
    source: { id: APP, type: 'appuser' },
    target: { id: 'otyFAKE1', type: 'user' },
  },
];
const MAPPING = {
  ...MAPPING_LIST[0],
  properties: { dept: { expression: 'user.department', pushStatus: 'PUSH' } },
};

type Routes = Record<string, RequestResult | ((url: string) => RequestResult)>;

/** A `makeApiRequest` answering by path prefix (query ignored unless routed). */
function router(routes: Routes) {
  return vi.fn(async (url: string, _options?: unknown) => {
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((prefix) => url.startsWith(prefix));
    if (!key) return { success: false, status: 404, error: 'no route' } as RequestResult;
    const route = routes[key];
    return typeof route === 'function' ? route(url) : route;
  });
}

const BASE_ROUTES: Routes = {
  [`/api/v1/meta/schemas/apps/${APP}/default`]: ok(SCHEMA),
  '/api/v1/mappings?': ok(MAPPING_LIST),
  '/api/v1/mappings/prmFAKE1': ok(MAPPING),
};

function setup(routes: Routes = BASE_ROUTES, overrides: Record<string, unknown> = {}) {
  const makeApiRequest = router(routes);
  const getAllGroupMembers = vi.fn(async (): Promise<OktaUser[]> => []);
  const getAppAssignmentCounts = vi.fn(async () => ({ users: 401, groups: 1 }));
  const core = makeFakeCore({
    makeApiRequest,
    runOperation: sequentialRunOperation(),
    withPlan: passThroughWithPlan(),
    ...overrides,
  });
  const ops = createAppProfileOperations(core, { getAllGroupMembers, getAppAssignmentCounts });
  return { core, ops, makeApiRequest, getAllGroupMembers, getAppAssignmentCounts };
}

const appsCalls = (fn: ReturnType<typeof router>) =>
  fn.mock.calls.filter(([url]) => (url as string).startsWith('/api/v1/apps'));

beforeEach(() => {
  resetEntityCache();
});

describe('prepareAssignmentScan', () => {
  it('short-circuits when every attribute is user-personal, spending zero apps requests', async () => {
    const { ops, makeApiRequest, getAppAssignmentCounts } = setup({
      ...BASE_ROUTES,
      [`/api/v1/meta/schemas/apps/${APP}/default`]: ok(PERSONAL_ONLY),
    });

    const preflight = await ops.prepareAssignmentScan(APP);

    expect(preflight.kind).toBe('nothing-comparable');
    expect(preflight.kind === 'nothing-comparable' && preflight.attributes.excluded).toEqual([
      { name: 'nick', title: null, reason: 'user-personal' },
    ]);
    expect(appsCalls(makeApiRequest)).toHaveLength(0);
    expect(getAppAssignmentCounts).not.toHaveBeenCalled();
  });

  it('includes a mapped attribute and prices the scan from the assignment counts', async () => {
    const { ops } = setup();
    const preflight = await ops.prepareAssignmentScan(APP);
    if (preflight.kind !== 'ready') throw new Error(preflight.kind);
    expect(preflight.attributes.included.map((a) => [a.name, a.mapping !== null])).toEqual([
      ['role', false],
      ['dept', true],
    ]);
    expect(preflight.cost).toEqual({
      userPages: 3,
      groupPages: 1,
      appsRequests: 4,
      pacePerMinute: 40,
    });
  });

  // Retargeted from `cache/appAssignmentsSharing.test.tsx` (ADR-0024): the app list
  // row no longer reads the counts — it opens the rung instead — so the preflight is
  // the entry's one writer, and the entry's shape is pinned against it here.
  it('stores the counts themselves under the shared key, not a wrapper', async () => {
    const { ops } = setup();
    await ops.prepareAssignmentScan(APP);
    expect(peek(cacheKeys.appAssignmentCounts(APP))).toEqual({ users: 401, groups: 1 });
  });

  it('reads the counts once, then serves the entry warm', async () => {
    const { ops, getAppAssignmentCounts } = setup();
    await ops.prepareAssignmentScan(APP);
    await ops.prepareAssignmentScan(APP);
    expect(getAppAssignmentCounts).toHaveBeenCalledTimes(1);
  });

  it('reuses assignment counts already in the cache', async () => {
    setEntry(cacheKeys.appAssignmentCounts(APP), { users: 10, groups: 2 });
    const { ops, getAppAssignmentCounts } = setup();
    const preflight = await ops.prepareAssignmentScan(APP);
    expect(getAppAssignmentCounts).not.toHaveBeenCalled();
    expect(preflight.kind === 'ready' && preflight.counts).toEqual({ users: 10, groups: 2 });
  });

  it('names the read that failed, with its status, and caches no failure', async () => {
    const { ops } = setup({
      ...BASE_ROUTES,
      [`/api/v1/meta/schemas/apps/${APP}/default`]: { success: false, status: 403 },
    });
    expect(await ops.prepareAssignmentScan(APP)).toEqual({
      kind: 'failed',
      read: 'app-user-schema',
      status: 403,
    });
    expect(peek(cacheKeys.appUserSchema(APP))).toBeNull();

    const mappingsDown = setup({
      ...BASE_ROUTES,
      '/api/v1/mappings/prmFAKE1': { success: false, status: 403 },
    });
    expect(await mappingsDown.ops.prepareAssignmentScan(APP)).toEqual({
      kind: 'failed',
      read: 'profile-mappings',
      status: 403,
    });
  });
});

describe('getOktaToAppMappings', () => {
  it('lists by targetId and reads only the Okta→App mappings', async () => {
    const { ops, makeApiRequest } = setup();
    const result = await ops.getOktaToAppMappings(APP);
    expect(result.kind).toBe('ok');
    const urls = makeApiRequest.mock.calls.map(([url]) => url);
    expect(urls).toContain(`/api/v1/mappings?targetId=${APP}&limit=200`);
    expect(urls).toContain('/api/v1/mappings/prmFAKE1');
    expect(urls).not.toContain('/api/v1/mappings/prmFAKE2');
    expect(result.kind === 'ok' && result.mappings[0].properties.get('dept')).toEqual({
      expression: 'user.department',
      pushStatus: 'PUSH',
    });
  });

  it('attributes each mapping read to the operation plan', async () => {
    const { ops, makeApiRequest } = setup();
    await ops.getOktaToAppMappings(APP);
    const read = makeApiRequest.mock.calls.find(([url]) => url === '/api/v1/mappings/prmFAKE1');
    expect(read?.[1]).toMatchObject({ planId: 'fake-plan' });
  });

  it('reports a cancel during the mapping reads as cancelled, not as a failed read', async () => {
    const runOperation = vi.fn(async () => ({
      results: [],
      total: 1,
      completed: 0,
      failed: 0,
      skipped: 1,
      stoppedByError: false,
      cancelled: true,
    }));
    const { ops } = setup(BASE_ROUTES, { runOperation });
    expect(await ops.getOktaToAppMappings(APP)).toEqual({ kind: 'cancelled' });
    expect(await ops.prepareAssignmentScan(APP)).toEqual({ kind: 'cancelled' });
  });
});

describe('scanAssignmentProfiles', () => {
  const SCAN_ROUTES: Routes = {
    ...BASE_ROUTES,
    [`/api/v1/apps/${APP}/users`]: ok([
      {
        id: '00uFAKEd1',
        scope: 'USER',
        profile: { role: 'Admin', dept: 'Eng', nick: 'kept-out' },
        _embedded: { user: oktaUser('00uFAKEd1', { department: 'Eng' }) },
      },
      {
        id: '00uFAKEg1',
        scope: 'GROUP',
        profile: { role: 'Admin', dept: 'Ops' },
        _embedded: { user: oktaUser('00uFAKEg1', { department: 'Ops' }) },
      },
      { id: '00uFAKEx1', profile: {} },
    ]),
    [`/api/v1/apps/${APP}/groups`]: ok([{ id: G1, priority: 0, profile: { role: 'Admin' } }]),
  };

  async function preflight(ops: ReturnType<typeof setup>['ops']) {
    const result = await ops.prepareAssignmentScan(APP);
    if (result.kind !== 'ready') throw new Error(result.kind);
    return result;
  }

  it('declares one plan whose apps leg is exact and paced at 40 a minute', async () => {
    const withPlan = passThroughWithPlan();
    const { ops } = setup(SCAN_ROUTES, { withPlan });
    const ready = await preflight(ops);

    await ops.scanAssignmentProfiles(APP, ready.attributes, { counts: ready.counts });

    const [name, legs] = withPlan.mock.calls[0] as unknown as [string, unknown[]];
    expect(name).toBe(ASSIGNMENT_SCAN_OPERATION);
    expect(legs).toContainEqual({
      endpoint: '/api/v1/apps',
      method: 'GET',
      estimate: { kind: 'exact', requests: 4 },
      maxPerMinute: 40,
    });
  });

  it('walks users with expand=user and groups at low priority under the plan, then each group', async () => {
    const { ops, makeApiRequest, getAllGroupMembers } = setup(SCAN_ROUTES);
    getAllGroupMembers.mockResolvedValue([
      { id: '00uFAKEg1' },
      { id: '00uFAKEnotOnApp' },
    ] as OktaUser[]);
    const ready = await preflight(ops);

    const outcome = await ops.scanAssignmentProfiles(APP, ready.attributes, {
      counts: ready.counts,
    });

    const apps = appsCalls(makeApiRequest);
    expect(apps.map(([url]) => url)).toEqual([
      `/api/v1/apps/${APP}/users?limit=200&expand=user`,
      `/api/v1/apps/${APP}/groups?limit=200`,
    ]);
    for (const [, options] of apps) {
      expect(options).toMatchObject({ priority: 'low', planId: 'fake-plan' });
    }
    expect(getAllGroupMembers).toHaveBeenCalledWith(G1, { planId: 'fake-plan' });

    if (outcome.kind !== 'complete') throw new Error(outcome.kind);
    const { data } = outcome;
    expect(data.unscopedCount).toBe(1);
    expect(data.assignments.map((a) => [a.userId, a.scope])).toEqual([
      ['00uFAKEd1', 'USER'],
      ['00uFAKEg1', 'GROUP'],
    ]);
    // Only comparable values are kept — never the user-personal one.
    expect([...data.assignments[0].values.keys()]).toEqual(['role', 'dept']);
    expect(data.assignments[0].mapping.get('dept')).toEqual({ status: 'follows-mapping' });
    // Members not assigned the app are not kept.
    expect(data.memberships.get(G1)).toEqual(['00uFAKEg1']);
    expect(peek(cacheKeys.assignmentProfileScan(APP))).toBe(data);
  });

  it('keeps expand=user on every page Okta links to', async () => {
    let page = 0;
    const { ops, makeApiRequest } = setup({
      ...SCAN_ROUTES,
      [`/api/v1/apps/${APP}/users`]: () => {
        page += 1;
        return page === 1
          ? ok(
              Array.from({ length: 200 }, (_, i) => ({ id: `00uFAKE${i}`, scope: 'USER' })),
              {
                link: `<https://example.okta.com/api/v1/apps/${APP}/users?after=00uFAKE199&limit=200>; rel="next"`,
              },
            )
          : ok([]);
      },
    });
    const ready = await preflight(ops);
    await ops.scanAssignmentProfiles(APP, ready.attributes, { counts: ready.counts });
    const userPages = makeApiRequest.mock.calls
      .map(([url]) => url as string)
      .filter((url) => url.includes('/users'));
    expect(userPages).toHaveLength(2);
    expect(userPages[1]).toContain('expand=user');
  });

  it('stops the walk on cancel, reports cancelled, and caches nothing', async () => {
    let pagesAsked = 0;
    const checkCancelled = vi.fn(() => {
      // The first page is let through; the second is cancelled before it is asked.
      if (pagesAsked >= 1) throw new OperationCancelledError();
    });
    const { ops, makeApiRequest, getAllGroupMembers } = setup(
      {
        ...SCAN_ROUTES,
        [`/api/v1/apps/${APP}/users`]: () => {
          pagesAsked += 1;
          // Three full pages promised, so an uncancelled walk would go on.
          return ok(
            Array.from({ length: 200 }, (_, i) => ({ id: `00uFAKE${i}`, scope: 'USER' })),
            pagesAsked < 3
              ? {
                  link: `<https://example.okta.com/api/v1/apps/${APP}/users?after=x${pagesAsked}&limit=200>; rel="next"`,
                }
              : {},
          );
        },
      },
      { checkCancelled },
    );
    const ready = await preflight(ops);

    const outcome = await ops.scanAssignmentProfiles(APP, ready.attributes, {
      counts: ready.counts,
    });

    expect(outcome).toEqual({ kind: 'cancelled' });
    expect(appsCalls(makeApiRequest)).toHaveLength(1);
    expect(getAllGroupMembers).not.toHaveBeenCalled();
    expect(peek(cacheKeys.assignmentProfileScan(APP))).toBeNull();
  });

  it('reports a failed step by name, with its status, and keeps no partial data', async () => {
    const { ops } = setup({
      ...SCAN_ROUTES,
      [`/api/v1/apps/${APP}/groups`]: { success: false, status: 429, error: 'rate limited' },
    });
    const ready = await preflight(ops);
    expect(
      await ops.scanAssignmentProfiles(APP, ready.attributes, { counts: ready.counts }),
    ).toEqual({
      kind: 'failed',
      step: 'group-assignments',
      status: 429,
    });
    expect(peek(cacheKeys.assignmentProfileScan(APP))).toBeNull();
  });

  it('fails the memberships step when one group walk fails', async () => {
    const { ops, getAllGroupMembers } = setup(SCAN_ROUTES);
    getAllGroupMembers.mockRejectedValue(new Error('walk failed'));
    const ready = await preflight(ops);
    const outcome = await ops.scanAssignmentProfiles(APP, ready.attributes, {
      counts: ready.counts,
    });
    expect(outcome).toMatchObject({ kind: 'failed', step: 'memberships' });
  });

  it('reports progress per page and per group, in step order', async () => {
    const { ops } = setup(SCAN_ROUTES);
    const ready = await preflight(ops);
    const onProgress = vi.fn();
    await ops.scanAssignmentProfiles(APP, ready.attributes, { counts: ready.counts, onProgress });
    expect(onProgress.mock.calls.map(([p]) => p)).toEqual([
      { step: 'user-assignments', done: 0, total: 3 },
      { step: 'user-assignments', done: 1, total: 3 },
      { step: 'group-assignments', done: 0, total: 1 },
      { step: 'group-assignments', done: 1, total: 1 },
      { step: 'memberships', done: 0, total: 1 },
      { step: 'memberships', done: 1, total: 1 },
    ]);
  });

  it('refuses to start with nothing comparable, spending nothing', async () => {
    const { ops, makeApiRequest } = setup(SCAN_ROUTES);
    const outcome = await ops.scanAssignmentProfiles(APP, { included: [], excluded: [] });
    expect(outcome.kind).toBe('failed');
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it('reads a cancel pressed during the last apps page before the member walk resets it', async () => {
    let groupsRead = false;
    const checkCancelled = vi.fn(() => {
      if (groupsRead) throw new OperationCancelledError();
    });
    // As the real one does, `runOperation` clears the shared token on entry.
    const sequential = sequentialRunOperation();
    const runOperation = vi.fn((...args: Parameters<typeof sequential>) => {
      groupsRead = false;
      return sequential(...args);
    });
    const { ops, getAllGroupMembers } = setup(
      {
        ...SCAN_ROUTES,
        [`/api/v1/apps/${APP}/groups`]: () => {
          groupsRead = true;
          return ok([{ id: G1, priority: 0, profile: {} }]);
        },
      },
      { checkCancelled, runOperation },
    );
    const ready = await preflight(ops);
    const outcome = await ops.scanAssignmentProfiles(APP, ready.attributes, {
      counts: ready.counts,
    });
    expect(outcome).toEqual({ kind: 'cancelled' });
    expect(getAllGroupMembers).not.toHaveBeenCalled();
  });
});

describe('the add preflight reads', () => {
  it('reads a group with its type, and a missing type as null — never defaulted', async () => {
    const { ops } = setup({
      [`/api/v1/groups/${G1}`]: ok({ id: G1, type: 'APP_GROUP', profile: { name: 'Field Ops' } }),
      '/api/v1/groups/00gFAKE0000000000002': ok({
        id: '00gFAKE0000000000002',
        profile: { name: 'Untyped' },
      }),
    });
    await expect(ops.getGroupForAdd(G1)).resolves.toEqual({
      kind: 'read',
      group: { id: G1, name: 'Field Ops', type: 'APP_GROUP' },
    });
    await expect(ops.getGroupForAdd('00gFAKE0000000000002')).resolves.toMatchObject({
      group: { type: null },
    });
  });

  it('reports a group that fails or does not validate as a failure', async () => {
    const { ops } = setup({ [`/api/v1/groups/${G1}`]: ok({ id: G1 }) });
    await expect(ops.getGroupForAdd(G1)).resolves.toMatchObject({ kind: 'failed' });
    await expect(ops.getGroupForAdd('00gFAKE0000000000009')).resolves.toEqual({
      kind: 'failed',
      status: 404,
    });
  });

  it('lists every app a group assigns, by id and label', async () => {
    const { ops, makeApiRequest } = setup({
      [`/api/v1/groups/${G1}/apps`]: ok([
        { id: APP, label: 'Acme CRM' },
        { id: '0oaFAKE0000000000002' },
      ]),
    });
    await expect(ops.listGroupApps(G1)).resolves.toEqual({
      kind: 'read',
      apps: [
        { id: APP, label: 'Acme CRM' },
        { id: '0oaFAKE0000000000002', label: null },
      ],
    });
    expect(makeApiRequest.mock.calls[0][0]).toBe(`/api/v1/groups/${G1}/apps?limit=200`);
  });

  it('reports an unreadable app list as a failure, not an empty one', async () => {
    const { ops } = setup({
      [`/api/v1/groups/${G1}/apps`]: {
        success: false,
        status: 403,
        error: 'denied',
      } as RequestResult,
    });
    await expect(ops.listGroupApps(G1)).resolves.toMatchObject({ kind: 'failed', status: 403 });
  });
});
