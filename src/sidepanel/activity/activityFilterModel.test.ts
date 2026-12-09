/**
 * Unit tests for the Activity filter model: facets, lenses, the window, and the Kind rule.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems, type ActivityItem } from './activityItems';
import {
  NO_FILTERS,
  activeFilterCount,
  applyFilters,
  categoryOf,
  dayWindow,
  toggleValue,
  type ActivityFilters,
  type FacetSet,
} from './activityFilterModel';
import { fromStoredFilters, toStoredFilters } from './savedViewStore';
import { ALEX, JORDAN, SLACK_APP, fakeEvent } from './digest/digest.fixtures';

const facet = <T extends string = string>(include: T[] = [], exclude: T[] = []): FacetSet<T> => ({
  include,
  exclude,
});
const withFilters = (over: Partial<ActivityFilters>): ActivityFilters => ({
  ...NO_FILTERS,
  ...over,
});
const GROUP = { id: '00gFAKE1', type: 'UserGroup', displayName: 'Finance – AP' };
const GROUP2 = { id: '00gFAKE2', type: 'UserGroup', displayName: 'Sales' };
const SYSTEM = { id: '0oaFAKEsystem', type: 'SystemPrincipal', displayName: 'Okta System' };
const geo = (ip: string, country?: string) => ({
  ipAddress: ip,
  ...(country ? { geographicalContext: { city: 'Denver', country } } : {}),
});

/** One event shaped by a few knobs; the id is its eventType + counter. */
let n = 0;
function item(raw: Record<string, unknown>): ActivityItem {
  n += 1;
  const event = fakeEvent({
    published: `2026-12-03T10:${String(n % 60).padStart(2, '0')}:00.000Z`,
    actor: JORDAN,
    target: [ALEX],
    outcome: { result: 'SUCCESS' },
    ...raw,
  });
  return toActivityItems([event], { viewpoint: 'actor' })[0];
}

const ids = (items: ActivityItem[]) => items.map((i) => i.id);

describe('applyFilters: no filters', () => {
  it('returns every item, and is empty for empty input', () => {
    const all = [item({ eventType: 'group.user_membership.add' }), item({ eventType: 'x.y' })];
    expect(applyFilters(all, NO_FILTERS)).toEqual(all);
    expect(applyFilters([], withFilters({ lens: 'admin-changes' }))).toEqual([]);
  });
});

describe('applyFilters: facets', () => {
  const add = item({ eventType: 'group.user_membership.add', target: [ALEX, GROUP] });
  const remove = item({ eventType: 'group.user_membership.remove', target: [ALEX, GROUP2] });
  const signIn = item({
    eventType: 'user.session.start',
    actor: ALEX,
    target: [SLACK_APP],
    client: geo('203.0.113.5', 'United States'),
  });
  const refused = item({
    eventType: 'user.session.start',
    actor: SYSTEM,
    outcome: { result: 'DENY' },
    client: geo('192.0.2.9', 'Portugal'),
  });
  const bare = item({ eventType: 'user.session.start', actor: undefined, target: undefined });
  const all = [add, remove, signIn, refused, bare];

  it('includes and excludes an actor by id', () => {
    expect(ids(applyFilters(all, withFilters({ actorIds: facet([ALEX.id]) })))).toEqual([
      signIn.id,
    ]);
    const out = applyFilters(all, withFilters({ actorIds: facet([], [JORDAN.id]) }));
    expect(ids(out)).toEqual([signIn.id, refused.id, bare.id]);
  });

  it('filters actor classes', () => {
    expect(ids(applyFilters(all, withFilters({ actorClasses: facet(['okta-system']) })))).toEqual([
      refused.id,
    ]);
    expect(
      applyFilters(all, withFilters({ actorClasses: facet([], ['person']) })).map((i) => i.id),
    ).toEqual([refused.id, bare.id]);
  });

  it('includes and excludes targets by type', () => {
    const targets = (g: FacetSet, a: FacetSet = facet()) => ({
      user: facet(),
      group: g,
      app: a,
    });
    expect(ids(applyFilters(all, withFilters({ targets: targets(facet([GROUP.id])) })))).toEqual([
      add.id,
    ]);
    expect(
      ids(applyFilters(all, withFilters({ targets: targets(facet([], [GROUP.id])) }))),
    ).toEqual([remove.id, signIn.id, refused.id, bare.id]);
    expect(
      ids(applyFilters(all, withFilters({ targets: targets(facet(), facet([], [SLACK_APP.id])) }))),
    ).toEqual([add.id, remove.id, refused.id, bare.id]);
    // A user id on the group axis never matches.
    expect(applyFilters(all, withFilters({ targets: targets(facet([ALEX.id])) }))).toEqual([]);
  });

  it('includes and excludes kinds and event types', () => {
    expect(ids(applyFilters(all, withFilters({ kinds: facet(['membership']) })))).toEqual([
      add.id,
      remove.id,
    ]);
    expect(ids(applyFilters(all, withFilters({ kinds: facet([], ['membership']) })))).toEqual([
      signIn.id,
      refused.id,
      bare.id,
    ]);
    expect(
      ids(applyFilters(all, withFilters({ eventTypes: facet(['group.user_membership.add']) }))),
    ).toEqual([add.id]);
    expect(
      applyFilters(all, withFilters({ eventTypes: facet([], ['user.session.start']) })),
    ).toHaveLength(2);
  });

  it('counts DENY as refused and keeps absent outcomes out of any included class', () => {
    expect(ids(applyFilters(all, withFilters({ outcome: facet(['refused']) })))).toEqual([
      refused.id,
    ]);
    const noOutcome = item({ eventType: 'x.y', outcome: undefined });
    expect(applyFilters([noOutcome], withFilters({ outcome: facet(['landed']) }))).toEqual([]);
    expect(applyFilters([noOutcome], withFilters({ outcome: facet([], ['refused']) }))).toEqual([
      noOutcome,
    ]);
  });

  it('filters source IP and country; an item with none never matches an include', () => {
    expect(ids(applyFilters(all, withFilters({ sourceIps: facet(['203.0.113.5']) })))).toEqual([
      signIn.id,
    ]);
    expect(ids(applyFilters(all, withFilters({ countries: facet(['Portugal']) })))).toEqual([
      refused.id,
    ]);
    expect(applyFilters(all, withFilters({ countries: facet([], ['Portugal']) }))).toHaveLength(4);
    expect(ids(applyFilters([bare], withFilters({ sourceIps: facet(['undefined']) })))).toEqual([]);
  });

  it('ORs within a facet and ANDs across facets', () => {
    expect(
      applyFilters(all, withFilters({ kinds: facet(['membership']), eventTypes: facet(['x']) })),
    ).toEqual([]);
    const both = applyFilters(
      all,
      withFilters({
        kinds: facet(['membership', 'signin']),
        outcome: facet(['landed']),
      }),
    );
    expect(ids(both)).toEqual([add.id, remove.id, signIn.id, bare.id]);
  });

  it('lets exclude win over include on the same facet', () => {
    const f = withFilters({
      eventTypes: facet(
        ['group.user_membership.add', 'group.user_membership.remove'],
        ['group.user_membership.remove'],
      ),
    });
    expect(ids(applyFilters(all, f))).toEqual([add.id]);
  });

  it('skip drops one axis only', () => {
    const f = withFilters({
      kinds: facet(['membership']),
      outcome: facet(['refused']),
    });
    expect(applyFilters(all, f)).toEqual([]);
    expect(ids(applyFilters(all, f, 'outcome'))).toEqual([add.id, remove.id]);
    expect(ids(applyFilters(all, f, 'kind'))).toEqual([refused.id]);
  });
});

describe('applyFilters: window', () => {
  const a = item({ eventType: 'x.y', published: '2026-12-03T10:00:00.000Z' });
  const b = item({ eventType: 'x.y', published: '2026-12-03T11:00:00.000Z' });
  const garbled = item({ eventType: 'x.y', published: 'garbled' });

  it('keeps inclusive bounds and drops items with no parsed time', () => {
    const from = Date.parse('2026-12-03T10:00:00.000Z');
    const f = withFilters({ window: { from, to: from } });
    expect(ids(applyFilters([a, b, garbled], f))).toEqual([a.id]);
    expect(ids(applyFilters([a, b, garbled], f, 'window'))).toEqual([a.id, b.id, garbled.id]);
  });
});

describe('applyFilters: lenses', () => {
  const personAdd = item({ eventType: 'group.user_membership.add', target: [ALEX, GROUP] });
  const systemAdd = item({ eventType: 'group.user_membership.add', actor: SYSTEM });
  const personSignIn = item({ eventType: 'user.session.start' });
  const noisy = item({ eventType: 'policy.evaluate_sign_on' });
  const lowTier = item({ eventType: 'user.account.update_profile' });
  const refusedSignIn = item({ eventType: 'user.session.start', outcome: { result: 'FAILURE' } });
  const denySignIn = item({ eventType: 'user.session.start', outcome: { result: 'DENY' } });
  const lock = item({ eventType: 'user.account.lock' });
  const deny = item({ eventType: 'user.mfa.okta_verify.deny_push' });
  const bypass = item({ eventType: 'user.mfa.attempt_bypass' });
  const lockLimit = item({ eventType: 'user.account.lock.limit' });
  const all = [
    personAdd,
    systemAdd,
    personSignIn,
    noisy,
    lowTier,
    refusedSignIn,
    denySignIn,
    lock,
    deny,
    bypass,
    lockLimit,
  ];

  it('admin-changes: a person, an admin kind, tier 1 or 2', () => {
    const out = applyFilters(all, withFilters({ lens: 'admin-changes' }));
    expect(ids(out)).toContain(personAdd.id);
    expect(ids(out)).toContain(lowTier.id);
    expect(ids(out)).not.toContain(systemAdd.id);
    expect(ids(out)).not.toContain(personSignIn.id);
    expect(ids(out)).not.toContain(noisy.id);
    // Only the tier rule can drop a person's account change here.
    const tier3 = item({ eventType: 'user.account.update_profile', actor: SYSTEM });
    expect(applyFilters([tier3], withFilters({ lens: 'admin-changes' }))).toEqual([]);
  });

  it('sign-in-trouble: sign-in kind that is refused or a named type', () => {
    const out = applyFilters(all, withFilters({ lens: 'sign-in-trouble' }));
    const got = new Set(ids(out));
    for (const i of [refusedSignIn, denySignIn, lock, deny, bypass, lockLimit]) {
      if (i.kind === 'signin') expect(got.has(i.id)).toBe(true);
    }
    expect(got.has(personSignIn.id)).toBe(false);
    expect(got.has(personAdd.id)).toBe(false);
    expect(got.has(refusedSignIn.id)).toBe(true);
    expect(got.has(denySignIn.id)).toBe(true);
  });

  it('a lens combines with facets', () => {
    const out = applyFilters(
      all,
      withFilters({ lens: 'sign-in-trouble', outcome: facet(['refused']) }),
    );
    expect(ids(out).sort()).toEqual([refusedSignIn.id, denySignIn.id].sort());
  });
});

describe('applyFilters: search', () => {
  it('narrows by the text read, alongside facets', () => {
    const a = item({ eventType: 'group.user_membership.add', target: [ALEX, GROUP] });
    const b = item({ eventType: 'group.user_membership.add', target: [ALEX, GROUP2] });
    const f = withFilters({ search: '  FINANCE ', kinds: facet(['membership']) });
    expect(ids(applyFilters([a, b], f))).toEqual([a.id]);
    expect(ids(applyFilters([a, b], f, 'search'))).toEqual([a.id, b.id]);
  });
});

describe('categoryOf', () => {
  it('is the kind only for exactly one include and no exclude', () => {
    expect(categoryOf(NO_FILTERS)).toBeNull();
    expect(categoryOf(withFilters({ kinds: facet(['signin']) }))).toBe('signin');
    expect(categoryOf(withFilters({ kinds: facet(['signin', 'access']) }))).toBeNull();
    expect(categoryOf(withFilters({ kinds: facet(['signin'], ['access']) }))).toBeNull();
    expect(categoryOf(withFilters({ kinds: facet([], ['access']) }))).toBeNull();
    expect(categoryOf(withFilters({ kinds: facet(['signin']), lens: 'admin-changes' }))).toBe(
      'signin',
    );
  });
});

describe('activeFilterCount, dayWindow, toggleValue', () => {
  it('counts one per chosen value, lens, search and window', () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
    expect(
      activeFilterCount(
        withFilters({
          kinds: facet(['signin'], ['access']),
          lens: 'admin-changes',
          search: ' x ',
          window: { from: 1, to: 2 },
          targets: { user: facet(['a']), group: facet(), app: facet() },
        }),
      ),
    ).toBe(6);
    expect(activeFilterCount(withFilters({ search: '   ' }))).toBe(0);
  });

  it('dayWindow spans the local day and says so', () => {
    const at = new Date(2026, 11, 3, 15, 30).getTime();
    const w = dayWindow(at);
    expect(w.day).toBe(true);
    expect(new Date(w.from).getHours()).toBe(0);
    expect(w.to - w.from).toBeGreaterThanOrEqual(23 * 3_600_000);
    expect(at >= w.from && at <= w.to).toBe(true);
  });

  it('toggleValue adds, removes and moves a value between sides, sorted and unique', () => {
    let s: FacetSet = facet();
    s = toggleValue(s, 'b', 'include');
    s = toggleValue(s, 'a', 'include');
    expect(s).toEqual({ include: ['a', 'b'], exclude: [] });
    s = toggleValue(s, 'a', 'exclude');
    expect(s).toEqual({ include: ['b'], exclude: ['a'] });
    s = toggleValue(s, 'a', 'exclude');
    expect(s).toEqual({ include: ['b'], exclude: [] });
    expect(NO_FILTERS.kinds).toEqual({ include: [], exclude: [] });
  });
});

describe('saved views round trip', () => {
  it('drops search, window, IPs and countries and keeps the rest', () => {
    const f = withFilters({
      kinds: facet(['signin']),
      outcome: facet([], ['landed']),
      actorClasses: facet(['person']),
      actorIds: facet(['00uFAKEjordan']),
      targets: { user: facet(), group: facet(['00gFAKE1']), app: facet() },
      eventTypes: facet(['user.session.start']),
      sourceIps: facet(['203.0.113.5']),
      countries: facet(['Portugal']),
      lens: 'sign-in-trouble',
      search: 'alex',
      window: { from: 1, to: 2 },
    });
    const restored = fromStoredFilters(toStoredFilters(f));
    expect(restored).toEqual({
      ...f,
      sourceIps: facet(),
      countries: facet(),
      search: '',
      window: null,
    });
    // The restored value is a valid filter model.
    const back: ActivityFilters = restored;
    expect(back.lens).toBe('sign-in-trouble');
  });
});
