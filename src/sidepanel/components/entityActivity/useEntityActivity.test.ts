/**
 * Hook tests for the Activity read: refined first, down the refusal ladder when
 * Okta refuses a clause, what the org showed about the `requestUri` clause, no
 * read while the pane is not ready — and the opening walk: up to 3 pages, fewer
 * once the window is covered, a stop kept as a stop, a pause off screen, *Read 3
 * more pages*, and a category sent to Okta or, refused, picked out of the read.
 *
 * Driven through the real `readActivity` over a fake transport, so a refusal is
 * an HTTP 400 and a stop is the scheduler's typed `cancelled`. Retargeted from
 * the suite over the one-page `getEntityActivityPage`, assertion by assertion:
 * each "called with `{ requestUri }`" is now the filter the request carried.
 */
import { afterEach, describe, it, expect, vi, type Mock } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { makeFakeCore } from '@/test/factories/coreApi';
import { createActivityOperations } from '../../hooks/useOktaApi/activityOperations';
import { useEntityActivity, type UseEntityActivityOptions } from './useEntityActivity';
import {
  getSystemLogCapabilities,
  learnRequestUri,
  resetSystemLogCapabilities,
} from '../../activity/systemLogCapabilities';
import { activityFilter } from '../../activity/activityScope';
import { toActivityItems } from '../../activity/activityItems';
import { kindClause } from '../../activity/activityReadPlan';
import { browserSignIn, fakeEvent, passportCheck } from '../../activity/digest/digest.fixtures';

vi.mock('../../activity/activityItems', async (importActual) => {
  const actual = await importActual<typeof import('../../activity/activityItems')>();
  return { ...actual, toActivityItems: vi.fn(actual.toActivityItems) };
});

const ORG = 'https://example.okta.com';
const SCOPE = { by: 'user-signins', id: '00uFAKEalex' } as const;
const RANGE = { kind: 'preset', preset: '7d' } as const;
const NOW = () => Date.parse('2026-12-03T16:00:00.000Z');
const URI = 'debugContext.debugData.requestUri';

const ok = (data: unknown[], more = false) => ({
  success: true,
  data,
  headers: more ? { link: `<${ORG}/api/v1/logs?after=FAKE${Math.random()}>; rel="next"` } : {},
});
const unparsed = { success: false, status: 400, error: 'Invalid filter' };
const stopped = { success: false, status: 0, error: 'Operation cancelled', cancelled: true };

const filterOf = (call: unknown[]) =>
  new URL(call[0] as string, ORG).searchParams.get('filter') ?? '';

/** The hook over a fake transport; `props` may change on rerender. */
function render(makeApiRequest: Mock, props: Partial<UseEntityActivityOptions> = {}) {
  const { readActivity } = createActivityOperations(makeFakeCore({ makeApiRequest }));
  return renderHook(
    (overrides: Partial<UseEntityActivityOptions>) =>
      useEntityActivity({
        scope: SCOPE,
        range: RANGE,
        viewpoint: 'user',
        readActivity,
        ready: true,
        origin: ORG,
        now: NOW,
        ...props,
        ...overrides,
      }),
    {
      initialProps: {},
    },
  );
}

const settled = (result: { current: ReturnType<typeof useEntityActivity> }) =>
  waitFor(() => {
    const { state } = result.current;
    expect(state.kind === 'ready' ? state.reading : state.kind).toBeNull();
  });

afterEach(() => resetSystemLogCapabilities());

describe('useEntityActivity: the refusal ladder', () => {
  it('reads refined, and an answer with no background checks teaches "accepted"', async () => {
    const get = vi.fn().mockResolvedValue(ok(browserSignIn('2026-12-03T15:42:00.000Z')));
    const { result } = render(get);
    await settled(result);
    expect(get).toHaveBeenCalledTimes(1);
    expect(filterOf(get.mock.calls[0])).toContain(`${URI} ne`);
    expect(getSystemLogCapabilities(ORG).requestUri).toBe('accepted');
    expect(result.current.state).toMatchObject({ leftOut: 'background' });
  });

  it('tells a refused clause from a refused filter, and learns only from an answer', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce(unparsed)
      .mockResolvedValueOnce(ok(browserSignIn('2026-12-03T15:42:00.000Z')));
    const { result } = render(get);
    await settled(result);
    expect(get).toHaveBeenCalledTimes(2);
    expect(filterOf(get.mock.calls[1])).not.toContain(URI);
    expect(getSystemLogCapabilities(ORG).requestUri).toBe('rejected');
    expect(result.current.state).toMatchObject({ leftOut: null });
  });

  it('reads plain when the refined filter is refused without the clause too, and learns nothing', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce(unparsed)
      .mockResolvedValueOnce(unparsed)
      .mockResolvedValueOnce(ok([]));
    const { result } = render(get);
    await settled(result);
    expect(get).toHaveBeenCalledTimes(3);
    expect(filterOf(get.mock.calls[2])).toBe(activityFilter(SCOPE));
    expect(getSystemLogCapabilities(ORG).requestUri).toBe('unknown');
  });

  it('learns nothing from an empty answer or a custom authorization server', async () => {
    const custom = passportCheck('2026-12-03T15:55:00.000Z').map((event) => ({
      ...event,
      debugContext: { debugData: { requestUri: '/oauth2/ausFAKE1/v1/token' } },
    }));
    const empty = render(vi.fn().mockResolvedValue(ok([])));
    await settled(empty.result);
    expect(getSystemLogCapabilities(ORG).requestUri).toBe('unknown');
    const { result } = render(vi.fn().mockResolvedValue(ok(custom)));
    await settled(result);
    expect(getSystemLogCapabilities(ORG).requestUri).toBe('accepted');
    expect(result.current.state).toMatchObject({ leftOut: 'background' });
  });

  it('notices an org that answers 200 but ignores the clause', async () => {
    const get = vi.fn().mockResolvedValue(ok(passportCheck('2026-12-03T15:55:00.000Z')));
    const { result } = render(get);
    await settled(result);
    expect(getSystemLogCapabilities(ORG).requestUri).toBe('ignored');
    expect(result.current.state).toMatchObject({ leftOut: null });
  });

  it('stops sending the clause once the org refused it', async () => {
    learnRequestUri(ORG, 'rejected');
    const get = vi.fn().mockResolvedValue(ok([]));
    const { result } = render(get);
    await settled(result);
    expect(filterOf(get.mock.calls[0])).not.toContain(URI);
  });

  it('holds a refusal of the role as forbidden, without a second read', async () => {
    const get = vi.fn().mockResolvedValue({ success: false, status: 403, error: 'Forbidden' });
    const { result } = render(get);
    await waitFor(() => expect(result.current.state.kind).toBe('forbidden'));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'a 429',
      { success: false, status: 429, error: 'Too Many Requests' },
      { code: 'rate-limited' },
    ],
    ['no response', { success: false, status: 0, error: 'Failed to fetch' }, { code: 'transport' }],
    [
      'a 503',
      { success: false, status: 503, error: 'Unavailable' },
      { code: 'server', status: 503 },
    ],
    ['a 404', { success: false, status: 404, error: 'Not found' }, { code: 'not-found' }],
    ['a 401', { success: false, status: 401, error: 'Unauthorized' }, { code: 'session-expired' }],
  ])(
    'holds %s on the first page as a failure with its reason code',
    async (_name, reply, failure) => {
      const get = vi.fn().mockResolvedValue(reply);
      const { result } = render(get);
      await waitFor(() => expect(result.current.state.kind).toBe('failed'));
      expect(result.current.state).toEqual({ kind: 'failed', failure });
    },
  );

  it('holds a thrown read with no evidence as unreported, not a guess', async () => {
    const get = vi.fn().mockRejectedValue(new Error('boom'));
    const { result } = render(get);
    await waitFor(() => expect(result.current.state.kind).toBe('failed'));
    expect(result.current.state).toEqual({ kind: 'failed', failure: { code: 'unreported' } });
  });

  it('reads nothing while the pane is not ready', () => {
    const get = vi.fn();
    render(get, { ready: false });
    expect(get).not.toHaveBeenCalled();
  });
});

describe('useEntityActivity: the opening walk', () => {
  const signIn = (at: string) => browserSignIn(at);

  it('reads at most 3 pages, then stops with the rest unread', async () => {
    const get = vi
      .fn()
      .mockImplementation(async () => ok(signIn('2026-12-03T10:00:00.000Z'), true));
    const { result } = render(get);
    await settled(result);
    expect(get).toHaveBeenCalledTimes(3);
    expect(result.current.state).toMatchObject({ kind: 'ready', stopped: 'cap' });
    const { state } = result.current;
    expect(state.kind === 'ready' && state.next).not.toBeNull();
  });

  it('stops as soon as the window is covered', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce(ok(signIn('2026-12-03T10:00:00.000Z'), true))
      .mockResolvedValueOnce(ok(signIn('2026-12-01T10:00:00.000Z')));
    const { result } = render(get);
    await settled(result);
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current.state).toMatchObject({
      kind: 'ready',
      next: null,
      stopped: null,
      readFrom: '2026-11-26T16:00:00.000Z',
    });
  });

  it('keeps what was read when stopped from the activity bar, typed as a stop', async () => {
    const first = signIn('2026-12-03T10:00:00.000Z');
    const get = vi.fn().mockResolvedValueOnce(ok(first, true)).mockResolvedValueOnce(stopped);
    const { result } = render(get);
    await settled(result);
    const { state } = result.current;
    expect(state).toMatchObject({ kind: 'ready', stopped: 'cancelled' });
    expect(state.kind === 'ready' && state.items.length).toBeGreaterThan(0);
    expect(state.kind === 'ready' && state.readFrom).toBe(first[first.length - 1].published);
  });

  it('says so when stopped before a page landed', async () => {
    const { result } = render(vi.fn().mockResolvedValue(stopped));
    await waitFor(() => expect(result.current.state.kind).toBe('stopped'));
  });

  it('pauses off screen between pages, and goes on when back', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    const get = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockImplementation(async () => ok(signIn('2026-12-02T10:00:00.000Z'), true));
    const { result, rerender } = render(get);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    rerender({ ready: false });
    await act(async () => resolveFirst(ok(signIn('2026-12-03T10:00:00.000Z'), true)));
    expect(get).toHaveBeenCalledTimes(1);
    expect(result.current.state).toMatchObject({ kind: 'ready', reading: { pages: 1 } });

    rerender({ ready: true });
    await settled(result);
    expect(get).toHaveBeenCalledTimes(3);
    expect(result.current.state).toMatchObject({ stopped: 'cap' });
  });

  it('reads 3 more pages on request, from where the last read stopped', async () => {
    const get = vi
      .fn()
      .mockImplementation(async () => ok(signIn('2026-12-03T10:00:00.000Z'), true));
    const { result } = render(get);
    await settled(result);
    const cursor = result.current.state.kind === 'ready' ? result.current.state.next : null;
    act(() => result.current.readMore());
    await settled(result);
    expect(get).toHaveBeenCalledTimes(6);
    expect(get.mock.calls[3][0]).toBe(cursor);
  });
});

describe('useEntityActivity: the category', () => {
  const SCOPE_ABOUT = { by: 'user-about', id: '00uFAKEalex' } as const;
  const mixed = () => [
    fakeEvent({ published: '2026-12-03T10:00:00.000Z', eventType: 'user.account.lock' }),
    fakeEvent({ published: '2026-12-03T09:00:00.000Z', eventType: 'group.user_membership.add' }),
  ];

  it('reads again with the kind in the filter when the category changes', async () => {
    const get = vi.fn().mockImplementation(async () => ok(mixed()));
    const { result, rerender } = render(get, { scope: SCOPE_ABOUT });
    await settled(result);
    expect(get).toHaveBeenCalledTimes(1);

    rerender({ category: 'account' });
    await settled(result);
    expect(get).toHaveBeenCalledTimes(2);
    expect(filterOf(get.mock.calls[1])).toContain(kindClause('account') ?? 'missing');
    expect(result.current.state).toMatchObject({ category: { kind: 'account', at: 'okta' } });
  });

  it('picks the kind out of the read when Okta refuses it, and says so', async () => {
    const get = vi
      .fn()
      .mockImplementation(async (url: string) =>
        filterOf([url]).includes('user.account.') && filterOf([url]).includes(') and (')
          ? unparsed
          : ok(mixed()),
      );
    const { result } = render(get, { scope: SCOPE_ABOUT, category: 'account' });
    await settled(result);
    expect(filterOf(get.mock.calls[get.mock.calls.length - 1])).toBe(activityFilter(SCOPE_ABOUT));
    const { state } = result.current;
    expect(state).toMatchObject({ category: { kind: 'account', at: 'panel', reason: 'refused' } });
    expect(state.kind === 'ready' && state.items.map((item) => item.kind)).toEqual(['account']);
  });

  it('picks out a kind with no filter of its own, and says why', async () => {
    const get = vi.fn().mockImplementation(async () => ok(mixed()));
    const { result } = render(get, { scope: SCOPE_ABOUT, category: 'other' });
    await settled(result);
    expect(filterOf(get.mock.calls[0])).toBe(activityFilter(SCOPE_ABOUT));
    expect(result.current.state).toMatchObject({
      category: { kind: 'other', at: 'panel', reason: 'no-clause' },
      items: [],
    });
  });
});

describe('useEntityActivity: derivation work', () => {
  const derived = () =>
    vi.mocked(toActivityItems).mock.calls.reduce((n, [events]) => n + events.length, 0);
  const page = (n: number, at: string) =>
    Array.from({ length: n }, (_, i) =>
      fakeEvent({
        eventType: 'user.account.lock',
        published: at,
        transaction: { id: `txn-${at}-${i}` },
      }),
    );
  const pages = [
    page(4, '2026-12-03T12:00:00.000Z'),
    page(4, '2026-12-03T11:00:00.000Z'),
    page(4, '2026-12-03T10:00:00.000Z'),
  ];
  const threePages = () => {
    let i = 0;
    return vi.fn().mockImplementation(async () => ok(pages[i++] ?? [], i < 3));
  };
  const items = (r: { current: ReturnType<typeof useEntityActivity> }) =>
    r.current.state.kind === 'ready' ? r.current.state.items : [];

  it('derives each event once as three pages land one at a time', async () => {
    vi.mocked(toActivityItems).mockClear();
    const gates: Array<() => void> = [];
    let i = 0;
    const get = vi.fn().mockImplementation(async () => {
      const n = i++;
      if (n > 0) await new Promise<void>((resolve) => gates.push(resolve));
      return ok(pages[n] ?? [], n < 2);
    });
    const { result } = render(get);
    await waitFor(() => expect(items(result)).toHaveLength(4));
    for (const [n, want] of [8, 12].entries()) {
      await waitFor(() => expect(gates).toHaveLength(n + 1));
      act(() => gates[n]());
      await waitFor(() => expect(items(result)).toHaveLength(want));
    }
    await settled(result);
    expect(derived()).toBe(12);
  });

  it('derives nothing when an unrelated request id is recorded', async () => {
    const { result, rerender } = render(threePages(), { recordedRequestIds: new Set() });
    await settled(result);
    vi.mocked(toActivityItems).mockClear();
    rerender({ recordedRequestIds: new Set(['txn-elsewhere']) });
    expect(derived()).toBe(0);
    expect(items(result)).toHaveLength(12);
  });

  it('re-attributes only the event whose transaction id was recorded', async () => {
    const { result, rerender } = render(threePages(), { recordedRequestIds: new Set() });
    await settled(result);
    const held = items(result)[5];
    vi.mocked(toActivityItems).mockClear();
    rerender({ recordedRequestIds: new Set([held.transactionId as string]) });
    expect(derived()).toBe(1);
    const after = items(result);
    expect(after.filter((i) => i.attribution.actorClass === 'this-extension')).toHaveLength(1);
    expect(after[5].attribution.evidence.code).toBe('request-id-recorded');
  });

  it('shows an event repeated across a page boundary once, in order', async () => {
    const first = page(3, '2026-12-03T12:00:00.000Z');
    const second = [first[2], ...page(2, '2026-12-03T11:00:00.000Z')];
    let i = 0;
    const get = vi.fn().mockImplementation(async () => ok([first, second][i++] ?? [], i < 2));
    const { result } = render(get);
    await settled(result);
    const ids = items(result).map((item) => item.id);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
    expect(ids.slice(0, 3)).toEqual(first.map((e) => e.uuid));
  });
});
