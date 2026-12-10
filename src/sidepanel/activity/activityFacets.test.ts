/**
 * Unit tests for Activity facets: values, labels, counts only when fully read, and order.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems, type ActivityItem } from './activityItems';
import { deriveFacets, type Facet } from './activityFacets';
import { NO_FILTERS, type ActivityFilters } from './activityFilterModel';
import { ALEX, JORDAN, SLACK_APP, fakeEvent } from './digest/digest.fixtures';

const GROUP = { id: '00gFAKE1', type: 'UserGroup', displayName: 'Finance – AP' };
const geo = (ip: string, country: string) => ({
  ipAddress: ip,
  geographicalContext: { city: 'X', country },
});

let n = 0;
function item(raw: Record<string, unknown>): ActivityItem {
  n += 1;
  return toActivityItems(
    [
      fakeEvent({
        published: `2026-12-03T10:${String(n % 60).padStart(2, '0')}:00.000Z`,
        actor: JORDAN,
        target: [ALEX],
        outcome: { result: 'SUCCESS' },
        ...raw,
      }),
    ],
    { viewpoint: 'actor' },
  )[0];
}
const facetOf = (facets: Facet[], key: Facet['key']) =>
  facets.find((f) => f.key === key) ?? { key, values: [], matching: null };
const pairs = (f: Facet) => f.values.map((v) => [v.value, v.count]);

const items = [
  item({ eventType: 'group.user_membership.add', target: [ALEX, GROUP] }),
  item({ eventType: 'group.user_membership.add', target: [ALEX, GROUP] }),
  item({
    eventType: 'user.session.start',
    actor: ALEX,
    target: [SLACK_APP],
    client: geo('203.0.113.5', 'United States'),
  }),
  item({
    eventType: 'user.session.start',
    actor: ALEX,
    target: [SLACK_APP],
    outcome: { result: 'DENY' },
    client: geo('192.0.2.9', 'Portugal'),
  }),
  item({ eventType: 'x.y', actor: undefined, target: undefined, outcome: undefined }),
];

describe('deriveFacets', () => {
  it('returns every facet, empty for empty input', () => {
    const facets = deriveFacets([], true);
    expect(facets.map((f) => f.key)).toEqual([
      'actor',
      'user',
      'group',
      'app',
      'kind',
      'eventType',
      'outcome',
      'sourceIp',
      'country',
    ]);
    expect(facets.every((f) => f.values.length === 0)).toBe(true);
  });

  it('counts values when the window is fully read', () => {
    const facets = deriveFacets(items, true);
    expect(pairs(facetOf(facets, 'actor'))).toEqual([
      [ALEX.id, 2],
      [JORDAN.id, 2],
    ]);
    expect(pairs(facetOf(facets, 'group'))).toEqual([[GROUP.id, 2]]);
    expect(pairs(facetOf(facets, 'app'))).toEqual([[SLACK_APP.id, 2]]);
    expect(pairs(facetOf(facets, 'user'))).toEqual([[ALEX.id, 2]]);
    expect(pairs(facetOf(facets, 'eventType'))).toEqual([
      ['group.user_membership.add', 2],
      ['user.session.start', 2],
      ['x.y', 1],
    ]);
    expect(pairs(facetOf(facets, 'outcome'))).toEqual([
      ['landed', 3],
      ['refused', 1],
    ]);
    expect(pairs(facetOf(facets, 'sourceIp'))).toHaveLength(2);
    expect(pairs(facetOf(facets, 'country'))).toHaveLength(2);
  });

  it('gives no counts, never zero, when the window is not fully read', () => {
    const facets = deriveFacets(items, false);
    for (const f of facets) {
      expect(f.values.every((v) => v.count === null)).toBe(true);
    }
    expect(facetOf(facets, 'group').values.map((v) => v.value)).toEqual([GROUP.id]);
  });

  it('labels from the names read, and null when none was read', () => {
    const nameless = item({
      eventType: 'group.user_membership.add',
      target: [{ id: '00gFAKE9', type: 'UserGroup' }],
    });
    const facets = deriveFacets([...items, nameless], true);
    const groups = facetOf(facets, 'group').values;
    expect(groups.find((v) => v.value === GROUP.id)?.label).toBe('Finance – AP');
    expect(groups.find((v) => v.value === '00gFAKE9')?.label).toBeNull();
    expect(facetOf(facets, 'app').values[0].label).toBe('Slack');
  });

  it('orders by how often a value appears, then label, then value', () => {
    const facets = deriveFacets(items, false);
    // Tied on two each: the label breaks it ("Alex Rivera" before "Jordan Lee").
    expect(facetOf(facets, 'actor').values.map((v) => v.value)).toEqual([ALEX.id, JORDAN.id]);
    const tie = deriveFacets(
      [item({ eventType: 'b.b' }), item({ eventType: 'a.a' }), item({ eventType: 'b.b' })],
      false,
    );
    expect(facetOf(tie, 'eventType').values.map((v) => v.value)).toEqual(['b.b', 'a.a']);
  });

  it('counts each facet under the other filters, not its own', () => {
    const f: ActivityFilters = {
      ...NO_FILTERS,
      outcome: { include: ['refused'], exclude: [] },
      kinds: { include: ['signin'], exclude: [] },
    };
    const facets = deriveFacets(items, true, f);
    // outcome ignores its own selection but obeys the kind.
    expect(pairs(facetOf(facets, 'outcome'))).toEqual([
      ['landed', 1],
      ['refused', 1],
    ]);
    // event types obey outcome and kind: values that match nothing now are still listed, with 0.
    expect(pairs(facetOf(facets, 'eventType'))).toEqual([
      ['group.user_membership.add', 0],
      ['user.session.start', 1],
      ['x.y', 0],
    ]);
    // kind ignores its own selection but obeys outcome.
    expect(pairs(facetOf(facets, 'kind'))).toEqual([
      ['membership', 0],
      ['signin', 1],
      ['other', 0],
    ]);
  });

  it('states how many events a facet is drawn over, so a value has a share of them', () => {
    const f: ActivityFilters = { ...NO_FILTERS, kinds: { include: ['signin'], exclude: [] } };
    const facets = deriveFacets(items, true, f);
    // outcome obeys the kind: two sign-ins, one landed and one refused.
    const outcome = facetOf(facets, 'outcome') as Facet;
    expect(outcome.matching).toBe(2);
    expect(outcome.values.map((v) => (v.count ?? 0) / (outcome.matching ?? 1))).toEqual([0.5, 0.5]);
    // kind ignores its own selection: every event.
    expect((facetOf(facets, 'kind') as Facet).matching).toBe(items.length);
    expect((deriveFacets(items, false)[0] as Facet).matching).toBeNull();
  });

  it('keeps a chosen value visible even when the other filters leave it empty', () => {
    const f: ActivityFilters = {
      ...NO_FILTERS,
      eventTypes: { include: [], exclude: ['gone.type'] },
    };
    const facets = deriveFacets(items, true, f);
    const gone = facetOf(facets, 'eventType').values.find((v) => v.value === 'gone.type');
    expect(gone).toEqual({ value: 'gone.type', label: null, count: 0 });
    const unread = deriveFacets(items, false, f);
    expect(
      facetOf(unread, 'eventType').values.find((v) => v.value === 'gone.type')?.count,
    ).toBeNull();
  });

  it('never throws on items missing actor, target or client', () => {
    const bare = item({ eventType: 'x.y', actor: undefined, target: undefined, client: undefined });
    expect(() => deriveFacets([bare], true)).not.toThrow();
    const facets = deriveFacets([bare], true);
    expect(facetOf(facets, 'actor').values).toEqual([]);
    expect(facetOf(facets, 'country').values).toEqual([]);
  });
});
