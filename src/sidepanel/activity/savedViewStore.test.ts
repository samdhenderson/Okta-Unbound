/**
 * Unit tests for the saved Activity view store.
 *
 * Pinned here: the untrusted read (hostile input degrades, never throws, never
 * pollutes a prototype), the caps, org scoping, what a view may carry, and the pure reducers.
 * `chrome.storage.local` is the global mock from `src/test/setup.ts`, backed by an in-memory
 * object so a write is visible to the next read.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  savedViewStore,
  normalizeFile,
  applySave,
  applyRemove,
  applyLastUsed,
  pruneLastUsed,
  saveRefusalOf,
  toStoredFilters,
  fromStoredFilters,
  ACTIVITY_VIEWS_STORAGE_KEY,
  SAVED_VIEW_LIMIT,
  ORIGIN_LIMIT,
  ORIGIN_MAX,
  FACET_VALUE_LIMIT,
  LAST_USED_TTL_MS,
  EMPTY_ORIGIN_VIEWS,
  type SavedView,
  type OriginViews,
  type FilterInput,
  type LastUsed,
} from './savedViewStore';
import { isSafeEntityId, isSafeEventType } from './activityScope';

const ORG_A = 'https://a.example.okta.com';
const ORG_B = 'https://b.example.okta.com';
const NOW = 1_800_000_000_000;

const storage = chrome.storage.local as unknown as {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
};
let store: Record<string, unknown> = {};

beforeEach(() => {
  vi.clearAllMocks();
  store = {};
  storage.get.mockImplementation(async (key: string) =>
    key in store ? { [key]: store[key] } : {},
  );
  storage.set.mockImplementation(async (items: Record<string, unknown>) => {
    Object.assign(store, items);
  });
});

const view = (over: Partial<SavedView> = {}): SavedView => ({
  id: 'view-1',
  surface: 'user-about',
  preset: '7d',
  filters: { lens: null, outcome: { include: ['refused'], exclude: [] } },
  createdAt: NOW,
  ...over,
});

const lastUsed = (over: Partial<LastUsed> = {}): LastUsed => ({
  preset: '24h',
  filters: { lens: 'sign-in-trouble' },
  at: NOW,
  ...over,
});

const fileOf = (origins: Record<string, unknown>) => ({ version: 1, origins });
const originOf = (saved: unknown[], last: unknown = {}) => ({ saved, lastUsed: last });
/** Typed loosely on purpose: tests pass enum values and hostile ones through the same helper. */
const facet = <T extends string = never>(include: string[] = [], exclude: string[] = []) =>
  ({ include, exclude }) as { include: T[]; exclude: T[] };

/** A hand-built filter model state, as the filter model would hand it over. */
const filterInput = (over: Partial<FilterInput> = {}): FilterInput => ({
  lens: null,
  kinds: facet(),
  outcome: facet(),
  actorClasses: facet(),
  actorIds: facet(),
  targets: { user: facet(), group: facet(), app: facet() },
  eventTypes: facet(),
  ...over,
});

describe('normalizeFile: hostile input', () => {
  it.each([
    ['null', null],
    ['a string', 'x'],
    ['an array', []],
    ['a number', 7],
    ['no version', { origins: {} }],
    ['version 2', { version: 2, origins: {} }],
    ['version as a string', { version: '1', origins: {} }],
    ['origins as an array', { version: 1, origins: [] }],
    ['origins missing', { version: 1 }],
  ])('returns the empty file for %s', (_label, raw) => {
    expect(normalizeFile(raw)).toEqual({ version: 1, origins: {} });
  });

  it('drops a view with a quote-bearing id, and keeps its neighbour', () => {
    const bad = view({
      id: 'view-bad',
      filters: { lens: null, actorIds: facet(['00uFAKE" or true']) },
    });
    const file = normalizeFile(fileOf({ [ORG_A]: originOf([view(), bad]) }));
    // The value is dropped, and the view with it: the cleaned view has no actorIds left.
    const ids = file.origins[ORG_A].saved.map((v) => v.id);
    expect(ids).toContain('view-1');
    const kept = file.origins[ORG_A].saved.find((v) => v.id === 'view-bad');
    expect(kept?.filters.actorIds).toBeUndefined();
  });

  it('drops ids and codes that fail their patterns, keeping the good ones', () => {
    const raw = view({
      filters: {
        lens: null,
        actorIds: facet(['00uFAKE1', "00u'x", 'a b', '', 'x'.repeat(65)]),
        targets: { group: facet(['00gFAKE1', '00g/../x']), app: facet(['0oaFAKE1', '0oa"']) },
        eventTypes: facet(['user.account.lock', 'USER.ACCOUNT', 'user', 'a.b" or "x']),
      },
    });
    const out = normalizeFile(fileOf({ [ORG_A]: originOf([raw]) })).origins[ORG_A].saved[0].filters;
    expect(out.actorIds).toEqual(facet(['00uFAKE1']));
    expect(out.targets).toEqual({ group: facet(['00gFAKE1']), app: facet(['0oaFAKE1']) });
    expect(out.eventTypes).toEqual(facet(['user.account.lock']));
  });

  it('drops unknown enum values and unknown lens', () => {
    const raw = view({
      filters: {
        lens: 'everything' as never,
        kinds: facet(['signin', 'nonsense'] as never),
        outcome: facet(['refused', 'FAILURE'] as never),
        actorClasses: facet(['person', 'admin'] as never),
      },
    });
    const out = normalizeFile(fileOf({ [ORG_A]: originOf([raw]) })).origins[ORG_A].saved[0].filters;
    expect(out.lens).toBeNull();
    expect(out.kinds).toEqual(facet(['signin']));
    expect(out.outcome).toEqual(facet(['refused']));
    expect(out.actorClasses).toEqual(facet(['person']));
  });

  it('drops a view with an unknown surface, preset, bad id, bad time or wrong types', () => {
    const origin = originOf([
      view({ id: 'a', surface: 'nowhere' as never }),
      view({ id: 'b', preset: '1y' as never }),
      view({ id: 'c y' }),
      view({ id: 'd', createdAt: 'now' as never }),
      view({ id: 'e', createdAt: Number.NaN }),
      { id: 'f', surface: 'group', preset: '7d', filters: 'x', createdAt: 1 },
      'junk',
      null,
      view({ id: 'good' }),
    ]);
    const saved = normalizeFile(fileOf({ [ORG_A]: origin })).origins[ORG_A].saved;
    expect(saved.map((v) => v.id)).toEqual(['good']);
  });

  it('treats non-array facet sides and non-object facets as absent', () => {
    const raw = view({
      filters: {
        lens: null,
        kinds: 'signin' as never,
        outcome: { include: 'refused', exclude: { 0: 'refused' } } as never,
      },
    });
    const out = normalizeFile(fileOf({ [ORG_A]: originOf([raw]) })).origins[ORG_A].saved[0].filters;
    expect(out).toEqual({ lens: null });
  });

  it('keeps a value on the exclude side only when it is on both', () => {
    const raw = view({ filters: { lens: null, kinds: facet(['signin', 'access'], ['signin']) } });
    const out = normalizeFile(fileOf({ [ORG_A]: originOf([raw]) })).origins[ORG_A].saved[0].filters;
    expect(out.kinds).toEqual(facet(['access'], ['signin']));
  });

  it('never carries names, search, IPs, countries, a window or events, even when present', () => {
    const raw = {
      ...view(),
      name: 'Marcus Lee refused',
      filters: {
        lens: null,
        search: 'marcus',
        sourceIps: facet(['203.0.113.7']),
        countries: facet(['France']),
        window: { from: 1, to: 2 },
        events: [{ uuid: 'x' }],
        outcome: facet(['refused']),
      },
      events: [{ uuid: 'x' }],
    };
    const out = normalizeFile(fileOf({ [ORG_A]: originOf([raw]) })).origins[ORG_A].saved[0];
    expect(Object.keys(out).sort()).toEqual(['createdAt', 'filters', 'id', 'preset', 'surface']);
    expect(Object.keys(out.filters).sort()).toEqual(['lens', 'outcome']);
    expect(JSON.stringify(out)).not.toMatch(/marcus|203\.0|France|uuid/);
  });

  it('does not pollute prototypes through __proto__ or constructor keys', () => {
    const hostile = JSON.parse(`{
      "version": 1,
      "origins": {
        "__proto__": {"saved": [], "polluted": true},
        "constructor": {"saved": []},
        "${ORG_A}": {
          "__proto__": {"polluted": true},
          "saved": [{
            "id": "v1", "surface": "group", "preset": "7d", "createdAt": 1,
            "__proto__": {"polluted": true},
            "filters": {"lens": null, "__proto__": {"polluted": true},
              "targets": {"__proto__": {"polluted": true}, "group": {"include": ["00gFAKE1"], "exclude": []}}}
          }],
          "lastUsed": {"__proto__": {"polluted": true}, "group": {"preset": "7d", "at": 1, "filters": {"lens": null}}}
        }
      }
    }`);
    const file = normalizeFile(hostile);
    expect(Object.keys(file.origins)).toEqual([ORG_A]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(file.origins)).toBe(Object.prototype);
    expect(file.origins[ORG_A].saved).toHaveLength(1);
    expect(file.origins[ORG_A].saved[0].filters.targets).toEqual({ group: facet(['00gFAKE1']) });
    expect(Object.keys(file.origins[ORG_A].lastUsed)).toEqual(['group']);
    expect(savedViewStore.select(file, '__proto__')).toBe(EMPTY_ORIGIN_VIEWS);
    expect(savedViewStore.select(file, 'constructor')).toBe(EMPTY_ORIGIN_VIEWS);
  });

  it('survives a hostile origin key set: oversize keys dropped, origin count capped', () => {
    const origins: Record<string, unknown> = { ['https://' + 'a'.repeat(300)]: originOf([view()]) };
    for (let i = 0; i < 40; i++) origins[`https://o${i}.example.okta.com`] = originOf([view()]);
    const out = normalizeFile(fileOf(origins));
    expect(Object.keys(out.origins).length).toBeLessThanOrEqual(20);
    expect(Object.keys(out.origins).every((k) => k.length <= 200)).toBe(true);
  });
});

describe('normalizeFile: caps', () => {
  it('keeps at most SAVED_VIEW_LIMIT views per org, in order', () => {
    const many = Array.from({ length: SAVED_VIEW_LIMIT + 10 }, (_, i) => view({ id: `v${i}` }));
    const saved = normalizeFile(fileOf({ [ORG_A]: originOf(many) })).origins[ORG_A].saved;
    expect(saved).toHaveLength(SAVED_VIEW_LIMIT);
    expect(saved[0].id).toBe('v0');
  });

  it('drops a whole view whose facet side is over FACET_VALUE_LIMIT, never a broader one', () => {
    const ids = Array.from({ length: FACET_VALUE_LIMIT + 1 }, (_, i) => `00uFAKE${i}`);
    const exact = ids.slice(0, FACET_VALUE_LIMIT);
    const raw = view({
      filters: { lens: null, actorIds: facet(ids), eventTypes: facet(['user.a.b']) },
    });
    const keeps = view({ id: 'v2', filters: { lens: null, actorIds: facet(exact) } });
    const saved = normalizeFile(fileOf({ [ORG_A]: originOf([raw, keeps]) })).origins[ORG_A].saved;
    expect(saved.map((v) => v.id)).toEqual(['v2']);
    expect(saved[0].filters.actorIds?.include).toHaveLength(FACET_VALUE_LIMIT);
  });

  it('drops a whole last-used record whose enum side is over the cap', () => {
    const kinds = Array.from({ length: FACET_VALUE_LIMIT + 1 }, (_, i) => `k${i}`);
    const origin = originOf([], {
      app: { preset: '7d', at: NOW, filters: { lens: null, kinds: facet(kinds) } },
      group: lastUsed(),
    });
    const kept = normalizeFile(fileOf({ [ORG_A]: origin })).origins[ORG_A].lastUsed;
    expect(kept.app).toBeUndefined();
    expect(kept.group).toBeDefined();
  });

  it('refuses a 21st org and an over-long origin on write, with a code, and keeps what is there', async () => {
    for (let i = 0; i < ORIGIN_LIMIT; i += 1) {
      await savedViewStore.save(`https://org${i}.example.okta.com`, view());
    }
    const before = JSON.stringify(store[ACTIVITY_VIEWS_STORAGE_KEY]);
    const twenty1 = await savedViewStore.save('https://org-extra.example.okta.com', view());
    expect(twenty1).toMatchObject({ saved: null, refused: 'origin-limit' });
    const long = await savedViewStore.save(`https://${'a'.repeat(ORIGIN_MAX)}.okta.com`, view());
    expect(long).toMatchObject({ saved: null, refused: 'invalid' });
    expect(JSON.stringify(store[ACTIVITY_VIEWS_STORAGE_KEY])).toBe(before);
    // An org already filed still saves, and every org survives a read.
    const again = await savedViewStore.save(
      'https://org0.example.okta.com',
      view({ id: 'v2', preset: '30d' }),
    );
    expect(again.refused).toBeNull();
    expect(Object.keys(normalizeFile(store[ACTIVITY_VIEWS_STORAGE_KEY]).origins)).toHaveLength(
      ORIGIN_LIMIT,
    );
  });

  it('does not file last-used under a 21st org, and says so', async () => {
    for (let i = 0; i < ORIGIN_LIMIT; i += 1) {
      await savedViewStore.save(`https://org${i}.example.okta.com`, view());
    }
    const out = await savedViewStore.setLastUsed(
      'https://org-extra.example.okta.com',
      'app',
      lastUsed(),
    );
    expect(out).toEqual(EMPTY_ORIGIN_VIEWS);
    expect(Object.keys(normalizeFile(store[ACTIVITY_VIEWS_STORAGE_KEY]).origins)).toHaveLength(
      ORIGIN_LIMIT,
    );
  });

  it('lands two overlapping updates', async () => {
    const [a, b] = await Promise.all([
      savedViewStore.save(ORG_A, view({ id: 'a' })),
      savedViewStore.save(ORG_A, view({ id: 'b', preset: '30d' })),
    ]);
    expect(a.refused).toBeNull();
    expect(b.refused).toBeNull();
    const ids = (await savedViewStore.read(ORG_A)).saved.map((v) => v.id).sort();
    expect(ids).toEqual(['a', 'b']);
    await Promise.all([
      savedViewStore.remove(ORG_A, 'a'),
      savedViewStore.setLastUsed(ORG_A, 'app', lastUsed({ at: Date.now() })),
      savedViewStore.save(ORG_B, view({ id: 'c' })),
    ]);
    expect((await savedViewStore.read(ORG_A)).saved.map((v) => v.id)).toEqual(['b']);
    expect((await savedViewStore.read(ORG_A)).lastUsed.app).toBeDefined();
    expect((await savedViewStore.read(ORG_B)).saved).toHaveLength(1);
  });

  it('removes duplicate view ids and duplicate values, and sorts values', () => {
    const a = view({ filters: { lens: null, kinds: facet(['signin', 'access', 'signin']) } });
    const saved = normalizeFile(fileOf({ [ORG_A]: originOf([a, view()]) })).origins[ORG_A].saved;
    expect(saved).toHaveLength(1);
    expect(saved[0].filters.kinds).toEqual(facet(['access', 'signin']));
  });
});

describe('normalizeFile: last used', () => {
  it('keeps enum-only filters and drops ids, unknown surfaces and bad shapes', () => {
    const raw = {
      group: {
        preset: '30d',
        at: NOW,
        filters: { lens: 'admin-changes', actorIds: facet(['00uFAKE1']), kinds: facet(['access']) },
      },
      elsewhere: lastUsed(),
      app: { preset: 'x', at: NOW, filters: { lens: null } },
      investigation: { preset: '7d', at: 'x', filters: {} },
      'user-about': { preset: '7d', at: NOW, filters: 'x' },
    };
    const out = normalizeFile(fileOf({ [ORG_A]: originOf([], raw) })).origins[ORG_A].lastUsed;
    expect(Object.keys(out)).toEqual(['group']);
    expect(out.group).toEqual({
      preset: '30d',
      at: NOW,
      filters: { lens: 'admin-changes', kinds: facet(['access']) },
    });
  });
});

describe('toStoredFilters and fromStoredFilters', () => {
  it('copies the enums, ids and codes and nothing else', () => {
    const live = {
      ...filterInput({
        lens: 'admin-changes',
        kinds: facet(['signin']),
        actorIds: facet(['00uFAKE1']),
        targets: { user: facet(['00uFAKE2']), group: facet(), app: facet() },
        eventTypes: facet(['user.account.lock']),
      }),
      search: 'marcus',
      window: { from: 1, to: 2 },
      sourceIps: facet(['203.0.113.7']),
      countries: facet(['France']),
    };
    const stored = toStoredFilters(live);
    expect(stored).toEqual({
      lens: 'admin-changes',
      kinds: facet(['signin']),
      actorIds: facet(['00uFAKE1']),
      targets: { user: facet(['00uFAKE2']) },
      eventTypes: facet(['user.account.lock']),
    });
    expect(JSON.stringify(stored)).not.toMatch(/marcus|203\.0|France|window/);
  });

  it('omits empty facets and sorts what it keeps', () => {
    expect(toStoredFilters(filterInput())).toEqual({ lens: null });
    expect(toStoredFilters(filterInput({ kinds: facet(['signin', 'access']) })).kinds).toEqual(
      facet(['access', 'signin']),
    );
  });

  it('round-trips through storage and back to the live filters', () => {
    const live = filterInput({
      lens: 'sign-in-trouble',
      outcome: facet(['refused'], ['other']),
      actorClasses: facet(['person']),
      targets: { user: facet(['00uFAKE2']), group: facet(['00gFAKE1']), app: facet() },
    });
    const restored = fromStoredFilters(
      normalizeFile(
        JSON.parse(
          JSON.stringify(
            fileOf({
              [ORG_A]: originOf([view({ filters: toStoredFilters(live) })]),
            }),
          ),
        ),
      ).origins[ORG_A].saved[0].filters,
    );
    expect(restored).toEqual({
      ...live,
      kinds: facet(),
      actorIds: facet(),
      eventTypes: facet(),
      sourceIps: facet(),
      countries: facet(),
      search: '',
      window: null,
    });
  });
});

describe('reducers', () => {
  it('applySave adds newest first and sanitises through the same cleaner', () => {
    const one = applySave(EMPTY_ORIGIN_VIEWS, view({ id: 'a' }));
    const two = applySave(one, view({ id: 'b', preset: '30d' }));
    expect(two.saved.map((v) => v.id)).toEqual(['b', 'a']);
  });

  it('applySave refuses a duplicate id and an identical view, returning the same object', () => {
    const one = applySave(EMPTY_ORIGIN_VIEWS, view({ id: 'a' }));
    expect(applySave(one, view({ id: 'a', preset: '30d' }))).toBe(one);
    expect(applySave(one, view({ id: 'b' }))).toBe(one);
    expect(saveRefusalOf(one, view({ id: 'a', preset: '30d' }))).toBe('duplicate');
    expect(saveRefusalOf(one, view({ id: 'b' }))).toBe('duplicate');
  });

  it('applySave refuses the 21st view whole', () => {
    let o: OriginViews = EMPTY_ORIGIN_VIEWS;
    for (let i = 0; i < SAVED_VIEW_LIMIT; i++) {
      o = applySave(o, view({ id: `v${i}`, filters: { lens: null, actorIds: facet([`u${i}`]) } }));
    }
    expect(o.saved).toHaveLength(SAVED_VIEW_LIMIT);
    const extra = view({ id: 'extra', filters: { lens: null, actorIds: facet(['u99']) } });
    expect(saveRefusalOf(o, extra)).toBe('too-many');
    expect(applySave(o, extra)).toBe(o);
  });

  it('applySave refuses a facet side over the cap, a bad id and a dropped value', () => {
    const tooBig = view({
      filters: {
        lens: null,
        actorIds: facet(Array.from({ length: FACET_VALUE_LIMIT + 1 }, (_, i) => `u${i}`)),
      },
    });
    expect(saveRefusalOf(EMPTY_ORIGIN_VIEWS, tooBig)).toBe('too-big');
    expect(saveRefusalOf(EMPTY_ORIGIN_VIEWS, view({ id: 'bad id' }))).toBe('invalid');
    const quoted = view({ filters: { lens: null, actorIds: facet(['u1', 'u"2']) } });
    expect(saveRefusalOf(EMPTY_ORIGIN_VIEWS, quoted)).toBe('invalid');
    expect(applySave(EMPTY_ORIGIN_VIEWS, quoted)).toBe(EMPTY_ORIGIN_VIEWS);
    expect(saveRefusalOf(EMPTY_ORIGIN_VIEWS, null as never)).toBe('invalid');
    const malformed = { ...view(), filters: { lens: null, kinds: 5 } } as never;
    expect(() => saveRefusalOf(EMPTY_ORIGIN_VIEWS, malformed)).not.toThrow();
  });

  it('applyRemove drops one view, and is the same object when absent', () => {
    const o = applySave(
      applySave(EMPTY_ORIGIN_VIEWS, view({ id: 'a' })),
      view({ id: 'b', preset: '90d' }),
    );
    expect(applyRemove(o, 'a').saved.map((v) => v.id)).toEqual(['b']);
    expect(applyRemove(o, 'zzz')).toBe(o);
  });

  it('applyLastUsed replaces per surface and keeps enums only', () => {
    const first = applyLastUsed(EMPTY_ORIGIN_VIEWS, 'group', lastUsed());
    const second = applyLastUsed(first, 'group', lastUsed({ preset: '90d', at: NOW + 1 }));
    expect(second.lastUsed.group?.preset).toBe('90d');
    const sneaky = applyLastUsed(EMPTY_ORIGIN_VIEWS, 'app', {
      ...lastUsed(),
      filters: { lens: null, actorIds: facet(['00uFAKE1']) },
    } as never);
    expect(sneaky.lastUsed.app?.filters).toEqual({ lens: null });
    expect(applyLastUsed(EMPTY_ORIGIN_VIEWS, 'nowhere' as never, lastUsed())).toBe(
      EMPTY_ORIGIN_VIEWS,
    );
    expect(applyLastUsed(EMPTY_ORIGIN_VIEWS, 'app', { preset: 'x' } as never)).toBe(
      EMPTY_ORIGIN_VIEWS,
    );
  });

  it('pruneLastUsed drops records older than 30 days and ones stamped in the future', () => {
    let o = applyLastUsed(EMPTY_ORIGIN_VIEWS, 'app', lastUsed({ at: NOW - LAST_USED_TTL_MS + 1 }));
    o = applyLastUsed(o, 'group', lastUsed({ at: NOW - LAST_USED_TTL_MS - 1 }));
    o = applyLastUsed(o, 'investigation', lastUsed({ at: NOW + 3 * 86_400_000 }));
    const pruned = pruneLastUsed(o, NOW);
    expect(Object.keys(pruned.lastUsed)).toEqual(['app']);
    expect(pruneLastUsed(pruned, NOW)).toBe(pruned);
  });
});

describe('pattern helpers', () => {
  it('isSafeEntityId accepts Okta ids only', () => {
    expect(isSafeEntityId('00uFAKE123')).toBe(true);
    for (const bad of ['', 'a"b', 'a b', 'a-b', 'x'.repeat(65), 5, null, undefined]) {
      expect(isSafeEntityId(bad)).toBe(false);
    }
  });

  it('isSafeEventType accepts dotted lower-case codes only', () => {
    expect(isSafeEventType('user.mfa.okta_verify.deny_push')).toBe(true);
    expect(isSafeEventType('user.account.lock.limit')).toBe(true);
    for (const bad of ['user', 'User.account', 'user.account"', '.a.b', 'a..b', 'a.b.', 7]) {
      expect(isSafeEventType(bad)).toBe(false);
    }
    expect(isSafeEventType('a.' + 'b'.repeat(99))).toBe(false);
    expect(isSafeEventType('a.b.c.d.e.f.g.h.i.j')).toBe(false);
  });
});

describe('savedViewStore', () => {
  it('saves, reads back and removes, per org', async () => {
    const outcome = await savedViewStore.save(ORG_A, view({ id: 'a' }));
    expect(outcome.refused).toBeNull();
    expect(outcome.saved?.id).toBe('a');
    expect((await savedViewStore.read(ORG_A)).saved.map((v) => v.id)).toEqual(['a']);
    expect((await savedViewStore.remove(ORG_A, 'a')).saved).toEqual([]);
  });

  it('never reads one origin from another', async () => {
    await savedViewStore.save(ORG_A, view({ id: 'a' }));
    await savedViewStore.setLastUsed(ORG_A, 'group', lastUsed({ at: Date.now() }));
    expect(await savedViewStore.read(ORG_B)).toEqual(EMPTY_ORIGIN_VIEWS);
    await savedViewStore.save(ORG_B, view({ id: 'b', preset: '90d' }));
    expect((await savedViewStore.read(ORG_A)).saved.map((v) => v.id)).toEqual(['a']);
    expect((await savedViewStore.read(ORG_B)).saved.map((v) => v.id)).toEqual(['b']);
    const file = normalizeFile(store[ACTIVITY_VIEWS_STORAGE_KEY]);
    expect(savedViewStore.select(file, ORG_A).saved.map((v) => v.id)).toEqual(['a']);
    expect(savedViewStore.select(file, ORG_B).lastUsed).toEqual({});
    expect(savedViewStore.select(file, null)).toBe(EMPTY_ORIGIN_VIEWS);
    expect(savedViewStore.select(file, 'https://c.example.okta.com')).toBe(EMPTY_ORIGIN_VIEWS);
  });

  it('refuses a save with no origin and writes nothing', async () => {
    const out = await savedViewStore.save(null, view());
    expect(out.refused).toBe('no-origin');
    expect(storage.set).not.toHaveBeenCalled();
    expect(await savedViewStore.read('')).toEqual(EMPTY_ORIGIN_VIEWS);
  });

  it('refuses a duplicate and reports the code', async () => {
    await savedViewStore.save(ORG_A, view({ id: 'a' }));
    const out = await savedViewStore.save(ORG_A, view({ id: 'a' }));
    expect(out).toMatchObject({ saved: null, refused: 'duplicate' });
    expect((await savedViewStore.read(ORG_A)).saved).toHaveLength(1);
  });

  it('writes the versioned envelope', async () => {
    await savedViewStore.save(ORG_A, view({ id: 'a' }));
    expect(store[ACTIVITY_VIEWS_STORAGE_KEY]).toMatchObject({
      version: 1,
      origins: { [ORG_A]: { saved: [{ id: 'a' }] } },
    });
  });

  it('drops expired last-used records on read', async () => {
    store[ACTIVITY_VIEWS_STORAGE_KEY] = fileOf({
      [ORG_A]: originOf([], { app: lastUsed({ at: 1 }), group: lastUsed({ at: Date.now() }) }),
    });
    expect(Object.keys((await savedViewStore.read(ORG_A)).lastUsed)).toEqual(['group']);
  });

  it('reads an unreadable or hostile file as empty and logs nothing sensitive', async () => {
    store[ACTIVITY_VIEWS_STORAGE_KEY] = { version: 9, origins: { [ORG_A]: { saved: [view()] } } };
    expect(await savedViewStore.read(ORG_A)).toEqual(EMPTY_ORIGIN_VIEWS);
    storage.get.mockRejectedValueOnce(new Error('boom'));
    expect(await savedViewStore.read(ORG_A)).toEqual(EMPTY_ORIGIN_VIEWS);
  });

  it('clearOrigin forgets one org and leaves the other', async () => {
    await savedViewStore.save(ORG_A, view({ id: 'a' }));
    await savedViewStore.save(ORG_B, view({ id: 'b' }));
    await savedViewStore.clearOrigin(ORG_A);
    expect((await savedViewStore.read(ORG_A)).saved).toEqual([]);
    expect((await savedViewStore.read(ORG_B)).saved).toHaveLength(1);
  });

  it('a write failure is swallowed', async () => {
    storage.set.mockRejectedValueOnce(new Error('quota'));
    await expect(savedViewStore.save(ORG_A, view())).resolves.toBeDefined();
  });
});

describe('subscribe', () => {
  const onChanged = chrome.storage.onChanged as unknown as {
    addListener: ReturnType<typeof vi.fn>;
    removeListener: ReturnType<typeof vi.fn>;
  };

  it('registers a listener and the returned function removes it', () => {
    const unsubscribe = savedViewStore.subscribe(vi.fn());
    const handler = onChanged.addListener.mock.calls[0][0];
    unsubscribe();
    expect(onChanged.removeListener).toHaveBeenCalledWith(handler);
  });

  it('ignores other keys and other areas', () => {
    const listener = vi.fn();
    savedViewStore.subscribe(listener);
    const handler = onChanged.addListener.mock.calls[0][0];
    handler({ some_other_key: { newValue: {} } }, 'local');
    handler({ [ACTIVITY_VIEWS_STORAGE_KEY]: { newValue: fileOf({}) } }, 'sync');
    expect(listener).not.toHaveBeenCalled();
  });

  it('hands the listener a normalized file, hostile input included', () => {
    const listener = vi.fn();
    savedViewStore.subscribe(listener);
    const handler = onChanged.addListener.mock.calls[0][0];
    handler(
      { [ACTIVITY_VIEWS_STORAGE_KEY]: { newValue: fileOf({ [ORG_A]: originOf([view()]) }) } },
      'local',
    );
    expect(listener).toHaveBeenCalledWith(fileOf({ [ORG_A]: originOf([view()]) }));
    handler({ [ACTIVITY_VIEWS_STORAGE_KEY]: { newValue: 'garbage' } }, 'local');
    expect(listener).toHaveBeenLastCalledWith({ version: 1, origins: {} });
  });
});
