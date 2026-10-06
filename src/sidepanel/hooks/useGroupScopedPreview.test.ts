/*
 * useGroupScopedPreview: picking a group reads its member count; the walk runs
 * only when pressed and only while active, inside one runOperation leg; it
 * stops for cancel, its ceiling, a hidden tab and unmount; a small group is held
 * whole and a large one projected to what the condition reads; a finished walk
 * is re-used, not re-read; and the members stay in hook state — never in
 * entityCache, IndexedDB, chrome.storage, or a log line. An org change drops
 * them. Fakes only (`00uFAKE…`, `00gFAKE…`, `user@example.com`).
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeCore, sequentialRunOperation } from '../../test/factories/coreApi';
import type { RequestResult } from '../../shared/scheduler/types';
import type { CoreApi } from './useOktaApi/core';
import { parseRuleExpression } from '../../shared/ruleEvaluator';
import { OperationCancelledError } from '../../shared/scheduler/cancellation';

const logCalls = vi.hoisted(() => [] as unknown[][]);
vi.mock('../../shared/utils/logger', () => {
  const record =
    () =>
    (...args: unknown[]) => {
      logCalls.push(args);
    };
  return {
    createLogger: () => ({ debug: record(), info: record(), warn: record(), error: record() }),
  };
});
vi.mock('../cache/entityCache', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return Object.fromEntries(
    Object.entries(actual).map(([key, value]) => [
      key,
      typeof value === 'function' ? vi.fn(value as (...args: unknown[]) => unknown) : value,
    ]),
  );
});
vi.mock('idb', () => ({ openDB: vi.fn(), deleteDB: vi.fn() }));

const entityCache = await import('../cache/entityCache');
const idb = await import('idb');
const { useGroupScopedPreview, FULL_PROFILE_CEILING, GROUP_SCOPE_QUOTE, MAX_SCOPED_MEMBERS } =
  await import('./useGroupScopedPreview');

const ORIGIN = 'https://example.okta.com';
const PAGE = 200;
const GROUP_ID = '00gFAKE0000000000003';
const OTHER_ID = '00gFAKE0000000000004';
const GROUP_NAME = 'Fake Sales';
const SALES = { id: GROUP_ID, name: 'typed name' };

function rawUser(n: number) {
  const id = `00uFAKE${String(n).padStart(13, '0')}`;
  return {
    id,
    status: 'ACTIVE',
    lastLogin: '2026-09-01T00:00:00.000Z',
    credentials: { provider: { type: 'OKTA', name: 'OKTA' } },
    profile: {
      login: `user${n}@example.com`,
      email: `user${n}@example.com`,
      firstName: `First${n}`,
      lastName: `Last${n}`,
      department: n % 2 === 0 ? 'Engineering' : 'Sales',
      costCenter: `CC${n}`,
    },
    _links: { self: { href: `${ORIGIN}/api/v1/users/${id}` } },
  };
}

/** The group read, with `usersCount` when given. */
function groupResponse(id: string, usersCount: number | null): RequestResult {
  return {
    success: true,
    data: {
      id,
      type: 'OKTA_GROUP',
      profile: { name: GROUP_NAME },
      ...(usersCount === null ? {} : { _embedded: { stats: { usersCount } } }),
    },
    headers: {},
  } as RequestResult;
}

/** Page `index` of a group of `total` members, with a next link while more remain. */
function page(groupId: string, index: number, total: number): RequestResult {
  const from = index * PAGE;
  const data = Array.from({ length: Math.min(PAGE, total - from) }, (_, i) => rawUser(from + i));
  const more = from + PAGE < total;
  return {
    success: true,
    data,
    headers: more
      ? {
          link: `<${ORIGIN}/api/v1/groups/${groupId}/users?after=p${index + 1}&limit=200>; rel="next"`,
        }
      : {},
  } as RequestResult;
}

/**
 * A makeApiRequest serving a group of `total` members whose stats report
 * `reported` (defaults to `total`; `null` omits stats). `gateAt` holds that page
 * until `release()`.
 */
function groupOf(total: number, reported: number | null = total, gateAt?: number) {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const request = vi.fn(async (url: string) => {
    const groupId = /groups\/([^/?]+)/.exec(url)?.[1] ?? GROUP_ID;
    if (url.includes('expand=stats')) return groupResponse(groupId, reported);
    const index = Number(/after=p(\d+)/.exec(url)?.[1] ?? 0);
    if (index === gateAt) await gate;
    return page(groupId, index, total);
  });
  return { request, release: () => release() };
}

const memberPages = (request: ReturnType<typeof vi.fn>) =>
  request.mock.calls.filter(([url]) => (url as string).includes('/users'));

function setup(makeApiRequest: ReturnType<typeof vi.fn>, initial = { isActive: true }) {
  const runOperation = sequentialRunOperation();
  const api = makeFakeCore({
    makeApiRequest: makeApiRequest as unknown as CoreApi['makeApiRequest'],
    runOperation,
  });
  const view = renderHook(
    ({ isActive, oktaOrigin }) => useGroupScopedPreview({ api, isActive, oktaOrigin }),
    { initialProps: { isActive: initial.isActive, oktaOrigin: ORIGIN as string | null } },
  );
  return { ...view, api, runOperation };
}

const ast = (source: string) => {
  const parsed = parseRuleExpression(source);
  if (!parsed.ok) throw new Error('fixture must parse');
  return parsed.ast;
};
const ENG = ast('user.department == "Engineering"');

const CONSOLE_METHODS = ['log', 'info', 'warn', 'error', 'debug'] as const;
let consoleSpies: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  logCalls.length = 0;
  vi.clearAllMocks();
  consoleSpies = CONSOLE_METHODS.map((method) =>
    vi.spyOn(console, method).mockImplementation(() => {}),
  );
});

afterEach(() => {
  // Nothing the walk read may reach a store or a log line.
  for (const fn of [entityCache.setEntry, entityCache.getOrFetch])
    expect(fn).not.toHaveBeenCalled();
  expect(idb.openDB).not.toHaveBeenCalled();
  expect(chrome.storage.local.set).not.toHaveBeenCalled();
  expect(chrome.storage.sync.set).not.toHaveBeenCalled();
  const logged = JSON.stringify([logCalls, consoleSpies.map((spy) => spy.mock.calls)]);
  expect(logged).not.toMatch(/00uFAKE|example\.com|First\d|Last\d|Engineering|Fake Sales|CC\d/);
  for (const spy of consoleSpies) spy.mockRestore();
});

/** Pick SALES and walk it for `condition`. */
async function pickAndWalk(result: { current: ReturnType<typeof useGroupScopedPreview> }) {
  await act(() => result.current.pick(SALES));
  await act(() => result.current.walk(ENG));
}

describe('useGroupScopedPreview', () => {
  it('reads nothing until a group is picked', () => {
    const { request } = groupOf(3);
    const { result } = setup(request);
    expect(result.current.state).toEqual({ phase: 'unpicked' });
    expect(request).not.toHaveBeenCalled();
  });

  it("states the group's member count, its name from Okta, and the walk's quote on pick", async () => {
    const { request } = groupOf(450);
    const { result } = setup(request);
    await act(() => result.current.pick(SALES));
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe(`/api/v1/groups/${GROUP_ID}?expand=stats`);
    expect(result.current.state).toEqual({
      phase: 'sized',
      group: { id: GROUP_ID, name: GROUP_NAME },
      memberCount: 450,
      mode: 'full',
      quote: GROUP_SCOPE_QUOTE,
    });
    expect(GROUP_SCOPE_QUOTE.walks).toEqual([{ count: 1, kind: 'membership' }]);
  });

  it('projects when Okta reports no member count', async () => {
    const { request } = groupOf(3, null);
    const { result } = setup(request);
    await act(() => result.current.pick(SALES));
    expect(result.current.state).toMatchObject({
      phase: 'sized',
      memberCount: null,
      mode: 'projected',
    });
  });

  it('refuses a group above the sanity cap before any walk', async () => {
    const { request } = groupOf(0, MAX_SCOPED_MEMBERS + 1);
    const { result } = setup(request);
    await act(() => result.current.pick(SALES));
    expect(result.current.state).toMatchObject({ phase: 'too-large' });
    expect(memberPages(request)).toHaveLength(0);
  });

  it('refuses an id that is not a group id without a request', async () => {
    const { request } = groupOf(3);
    const { result } = setup(request);
    await act(() => result.current.pick({ id: '00uFAKE0000000000001', name: 'x' }));
    expect(result.current.state).toMatchObject({ phase: 'size-failed' });
    expect(request).not.toHaveBeenCalled();
  });

  it('walks every page in one runOperation leg and holds whole profiles for a small group', async () => {
    const { request } = groupOf(450);
    const { result, runOperation } = setup(request);
    await pickAndWalk(result);

    expect(runOperation).toHaveBeenCalledTimes(1);
    expect(runOperation.mock.calls[0][1]).toHaveLength(1);
    const pages = memberPages(request).map(([url]) => url as string);
    expect(pages).toHaveLength(3);
    expect(pages[0]).toBe(`/api/v1/groups/${GROUP_ID}/users?limit=200`);
    expect(pages[1]).toContain('after=p1');
    const { state } = result.current;
    if (state.phase !== 'held') throw new Error('not held');
    expect(state.held).toMatchObject({ stop: 'finished', mode: 'full', kept: null });
    expect(state.held.users).toHaveLength(450);
    const [first] = state.held.users;
    // Whole profile, readable top-level fields; never credentials or links.
    expect(first.profile.costCenter).toBe('CC0');
    expect(first.lastLogin).toBe('2026-09-01T00:00:00.000Z');
    expect(first).not.toHaveProperty('credentials');
    expect(first).not.toHaveProperty('_links');
  });

  it('decides any edit from whole profiles, and serves the group as a whole roster', async () => {
    const { request } = groupOf(4);
    const { result } = setup(request);
    expect(result.current.evaluate(ENG)).toBeNull();
    await pickAndWalk(result);

    const byCostCenter = result.current.evaluate(ast('user.costCenter == "CC1"'));
    if (byCostCenter?.kind !== 'rows') throw new Error('not rows');
    expect(byCostCenter.rows.map((row) => row.result.outcome)).toEqual([
      'no-match',
      'match',
      'no-match',
      'no-match',
    ]);
    expect(result.current.rosters.get(GROUP_ID)?.size).toBe(4);
    // The scope group's own membership clause is answered from its roster.
    const member = result.current.evaluate(ast(`isMemberOfGroup("${GROUP_ID}")`));
    if (member?.kind !== 'rows') throw new Error('not rows');
    expect(member.rows.every((row) => row.result.outcome === 'match')).toBe(true);
    // A group with no held roster is never guessed.
    const other = result.current.evaluate(ast(`isMemberOfGroup("${OTHER_ID}")`));
    if (other?.kind !== 'rows') throw new Error('not rows');
    expect(other.rows.every((row) => row.result.outcome === 'unevaluable')).toBe(true);
  });

  it('decides a roster member of another named group as a match in a mixed group-or-attribute condition (I-064)', async () => {
    const { request } = groupOf(4);
    // OTHER_ID's roster is member 1 alone (Sales: the attribute side says no).
    const serve = vi.fn(async (url: string) => {
      if (url.startsWith(`/api/v1/groups/${OTHER_ID}/users`)) {
        return { success: true, data: [rawUser(1)], headers: {} } as RequestResult;
      }
      return request(url);
    });
    const { result, runOperation } = setup(serve);
    const mixed = ast(`isMemberOfGroup("${OTHER_ID}") OR user.department == "Engineering"`);
    await act(() => result.current.pick(SALES));
    await act(() => result.current.walk(mixed));

    // One operation names the roster read beside the scope walk.
    expect(runOperation).toHaveBeenCalledTimes(1);
    expect(runOperation.mock.calls[0][1]).toHaveLength(2);
    expect(
      serve.mock.calls.filter(([url]) => url.startsWith(`/api/v1/groups/${OTHER_ID}/users`)),
    ).toHaveLength(1);
    const evaluation = result.current.evaluate(mixed);
    if (evaluation?.kind !== 'rows') throw new Error('not rows');
    expect(evaluation.rows.map((row) => row.result.outcome)).toEqual([
      'match',
      'match',
      'match',
      'no-match',
    ]);
    // Only a whole roster is kept, and it answers for its group.
    expect(result.current.rosters.get(OTHER_ID)?.size).toBe(1);
    // The quote names the extra read, and a held roster is not read twice.
    expect(result.current.quoteFor(mixed).walks).toEqual([{ count: 1, kind: 'membership' }]);
    expect(result.current.quoteFor(ast(`isMemberOfGroup("${GROUP_ID}")`)).walks).toEqual([
      { count: 1, kind: 'membership' },
    ]);
  });

  it('holds no roster for another group whose read failed, and leaves its clauses unevaluable (I-064)', async () => {
    const { request } = groupOf(4);
    const serve = vi.fn(async (url: string) => {
      if (url.startsWith(`/api/v1/groups/${OTHER_ID}/users`)) {
        return { success: false, error: 'boom' } as unknown as RequestResult;
      }
      return request(url);
    });
    const { result } = setup(serve);
    const mixed = ast(`isMemberOfGroup("${OTHER_ID}") OR user.department == "Engineering"`);
    await act(() => result.current.pick(SALES));
    await act(() => result.current.walk(mixed));

    expect(result.current.state.phase).toBe('held');
    expect(result.current.rosters.has(OTHER_ID)).toBe(false);
    const evaluation = result.current.evaluate(mixed);
    if (evaluation?.kind !== 'rows') throw new Error('not rows');
    expect(evaluation.rows.some((row) => row.result.outcome === 'unevaluable')).toBe(true);
  });

  it('quotes one membership walk more for each other literal group id not yet held (I-064)', async () => {
    const { request } = groupOf(4);
    const { result } = setup(request);
    await act(() => result.current.pick(SALES));
    const mixed = ast(`isMemberOfGroup("${OTHER_ID}") OR user.department == "Engineering"`);
    expect(result.current.quoteFor(mixed).walks).toEqual([{ count: 2, kind: 'membership' }]);
    expect(result.current.quoteFor(ENG).walks).toEqual([{ count: 1, kind: 'membership' }]);
  });

  it('projects a large group to what the condition reads, and asks for a re-read on an edit that reads more', async () => {
    const { request } = groupOf(3, FULL_PROFILE_CEILING + 1);
    const { result } = setup(request);
    await pickAndWalk(result);

    const { state } = result.current;
    if (state.phase !== 'held') throw new Error('not held');
    expect(state.held.mode).toBe('projected');
    expect(state.held.users[0].profile).not.toHaveProperty('costCenter');
    expect(result.current.evaluate(ENG)?.kind).toBe('rows');
    expect(result.current.evaluate(ast('user.costCenter == "CC1"'))).toMatchObject({
      kind: 'stale-attributes',
      missing: ['costCenter'],
    });

    // The re-read keeps the union, so both conditions are decided afterwards.
    await act(() => result.current.walk(ast('user.costCenter == "CC1"')));
    expect(result.current.evaluate(ENG)?.kind).toBe('rows');
    expect(result.current.evaluate(ast('user.costCenter == "CC1"'))?.kind).toBe('rows');
  });

  it('re-uses a finished walk when the same group is picked again', async () => {
    const { request } = groupOf(3);
    const { result } = setup(request);
    await pickAndWalk(result);
    const calls = request.mock.calls.length;

    act(() => result.current.clear());
    expect(result.current.state).toEqual({ phase: 'unpicked' });
    await act(() => result.current.pick(SALES));

    expect(request).toHaveBeenCalledTimes(calls);
    expect(result.current.state.phase).toBe('held');
  });

  it('reports members read so far while walking', async () => {
    const { request, release } = groupOf(300, 300, 1);
    const { result } = setup(request);
    await act(() => result.current.pick(SALES));
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.walk(ENG);
    });
    await waitFor(() =>
      expect(result.current.state).toMatchObject({ phase: 'walking', read: 200, memberCount: 300 }),
    );
    expect(result.current.evaluate(ENG)).toBeNull();
    release();
    await act(() => done);
    expect(result.current.state.phase).toBe('held');
  });

  it('stops before the next page when cancelled, keeping what was read', async () => {
    const { request, release } = groupOf(1000, 1000, 1);
    const { result } = setup(request);
    await act(() => result.current.pick(SALES));
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.walk(ENG);
    });
    await waitFor(() => expect(memberPages(request)).toHaveLength(2));
    act(() => result.current.cancel());
    release();
    await act(() => done);

    expect(memberPages(request)).toHaveLength(2);
    expect(result.current.state).toMatchObject({ phase: 'held', held: { stop: 'cancelled' } });
    // A stopped walk is no whole roster.
    expect(result.current.rosters.has(GROUP_ID)).toBe(false);
  });

  it("ends cancelled when the activity bar's Cancel trips the shared token", async () => {
    const { request } = groupOf(1000);
    const { result, api } = setup(request);
    await act(() => result.current.pick(SALES));
    let calls = 0;
    vi.mocked(api.checkCancelled).mockImplementation(() => {
      calls += 1;
      if (calls > 1) throw new OperationCancelledError();
    });
    await act(() => result.current.walk(ENG));

    expect(memberPages(request)).toHaveLength(1);
    expect(result.current.state).toMatchObject({ held: { stop: 'cancelled' } });
  });

  it('stops at the full-profile ceiling when the group grew past its count', async () => {
    const { request } = groupOf(FULL_PROFILE_CEILING + 2 * PAGE, FULL_PROFILE_CEILING);
    const { result } = setup(request);
    await pickAndWalk(result);

    expect(memberPages(request)).toHaveLength(FULL_PROFILE_CEILING / PAGE);
    const { state } = result.current;
    if (state.phase !== 'held') throw new Error('not held');
    expect(state.held.stop).toBe('capped');
    expect(state.held.users).toHaveLength(FULL_PROFILE_CEILING);
  });

  it('is not capped when the group is exactly the ceiling', async () => {
    const { request } = groupOf(FULL_PROFILE_CEILING);
    const { result } = setup(request);
    await pickAndWalk(result);
    expect(result.current.state).toMatchObject({ held: { stop: 'finished', mode: 'full' } });
  });

  it('ends failed when a page fails', async () => {
    const request = vi.fn(async (url: string) => {
      if (url.includes('expand=stats')) return groupResponse(GROUP_ID, 1000);
      return url.includes('after=p1')
        ? ({ success: false, status: 500, error: 'boom' } as RequestResult)
        : page(GROUP_ID, 0, 1000);
    });
    const { result } = setup(request);
    await pickAndWalk(result);
    expect(result.current.state).toMatchObject({ held: { stop: 'failed' } });
  });

  it('ends rows-dropped when a row fails validation', async () => {
    const request = vi.fn(async (url: string) =>
      url.includes('expand=stats')
        ? groupResponse(GROUP_ID, 2)
        : ({
            success: true,
            data: [rawUser(1), { id: '00uFAKE_BROKEN' }],
            headers: {},
          } as RequestResult),
    );
    const { result } = setup(request);
    await pickAndWalk(result);
    const { state } = result.current;
    if (state.phase !== 'held') throw new Error('not held');
    expect(state.held.stop).toBe('rows-dropped');
    expect(state.held.users).toHaveLength(1);
  });

  it('never reads while inactive', async () => {
    const { request } = groupOf(3);
    const { result, runOperation } = setup(request, { isActive: false });
    await act(() => result.current.pick(SALES));
    await act(() => result.current.walk(ENG));
    expect(runOperation).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ phase: 'unpicked' });
  });

  it('stops a running walk when the tab goes inactive', async () => {
    const { request, release } = groupOf(1000, 1000, 1);
    const { result, rerender } = setup(request);
    await act(() => result.current.pick(SALES));
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.walk(ENG);
    });
    await waitFor(() => expect(memberPages(request)).toHaveLength(2));
    rerender({ isActive: false, oktaOrigin: ORIGIN });
    release();
    await act(() => done);

    expect(memberPages(request)).toHaveLength(2);
    expect(result.current.state).toMatchObject({ held: { stop: 'cancelled' } });
  });

  it('drops every held group on an org change, so flipping back reads unpicked', async () => {
    const { request } = groupOf(3);
    const { result, rerender } = setup(request);
    await pickAndWalk(result);

    rerender({ isActive: true, oktaOrigin: 'https://other.okta.com' });
    expect(result.current.state).toEqual({ phase: 'unpicked' });
    expect(result.current.rosters.size).toBe(0);
    rerender({ isActive: true, oktaOrigin: ORIGIN });
    expect(result.current.state).toEqual({ phase: 'unpicked' });
    expect(result.current.evaluate(ENG)).toBeNull();
  });

  it('picks and walks afresh under the new org after an org change', async () => {
    const { request } = groupOf(3);
    const { result, rerender } = setup(request);
    await pickAndWalk(result);
    rerender({ isActive: true, oktaOrigin: 'https://other.okta.com' });

    await pickAndWalk(result);

    const { state } = result.current;
    if (state.phase !== 'held') throw new Error('not held');
    expect(state.held.users).toHaveLength(3);
    expect(memberPages(request)).toHaveLength(2);
  });

  it('writes nothing for a walk the org change cancelled', async () => {
    const { request, release } = groupOf(1000, 1000, 1);
    const { result, rerender } = setup(request);
    await act(() => result.current.pick(SALES));
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.walk(ENG);
    });
    await waitFor(() => expect(memberPages(request)).toHaveLength(2));
    rerender({ isActive: true, oktaOrigin: 'https://other.okta.com' });
    release();
    await act(() => done);

    expect(memberPages(request)).toHaveLength(2);
    rerender({ isActive: true, oktaOrigin: ORIGIN });
    expect(result.current.state).toEqual({ phase: 'unpicked' });
    expect(result.current.rosters.size).toBe(0);
  });

  it('stops issuing requests after unmount, and a remount starts empty', async () => {
    const { request, release } = groupOf(1000, 1000, 1);
    const first = setup(request);
    await act(() => first.result.current.pick(SALES));
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = first.result.current.walk(ENG);
    });
    await waitFor(() => expect(memberPages(request)).toHaveLength(2));
    first.unmount();
    release();
    await done;
    expect(memberPages(request)).toHaveLength(2);

    const second = setup(groupOf(3).request);
    expect(second.result.current.state).toEqual({ phase: 'unpicked' });
  });
});
