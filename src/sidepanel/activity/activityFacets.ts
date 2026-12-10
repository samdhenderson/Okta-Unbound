/**
 * @module sidepanel/activity/activityFacets
 * @description The values each Activity facet offers, from the events read. A value's count is
 * stated only when the window is fully read; before that there is no count, never a zero.
 *
 * @remarks
 * - One pass: each item's failure mask says which filters it fails, and a facet counts the
 *   items that fail nothing but its own axis.
 * - Values are ordered by how often they appear in what was read (a page is enough to order,
 *   not to count), then by label, then by value.
 *
 * @see docs/activity.md
 */
import type { ActivityItem } from './activityItems';
import {
  AXIS_BIT,
  NO_FILTERS,
  axisFailures,
  facetEntriesOf,
  type ActivityFilters,
  type FacetKey,
} from './activityFilterModel';

/** One value of a facet. */
export interface FacetValue {
  value: string;
  /** The name an event gave it; `null` when none did (the panel shows the id in mono). */
  label: string | null;
  /** How many events have it under the other filters; `null` unless the window is fully read. */
  count: number | null;
}

/** One facet and its values. */
export interface Facet {
  key: FacetKey;
  values: readonly FacetValue[];
  /**
   * The events the counts are drawn over: those matching every filter but this facet's own.
   * A value's share is its count over this. `null` unless the window is fully read.
   */
  matching: number | null;
}

const KEYS: readonly FacetKey[] = [
  'actor',
  'user',
  'group',
  'app',
  'kind',
  'eventType',
  'outcome',
  'sourceIp',
  'country',
];

function chosen(f: ActivityFilters, key: FacetKey): readonly string[] {
  const set =
    key === 'actor'
      ? f.actorIds
      : key === 'user' || key === 'group' || key === 'app'
        ? f.targets[key]
        : key === 'kind'
          ? f.kinds
          : key === 'eventType'
            ? f.eventTypes
            : key === 'outcome'
              ? f.outcome
              : key === 'sourceIp'
                ? f.sourceIps
                : f.countries;
  return [...set.include, ...set.exclude];
}

interface Tally {
  label: string | null;
  seen: number;
  matching: number;
}

/**
 * Every facet's values.
 *
 * @param items - What was read, newest first.
 * @param fullyRead - Whether the whole window was read; counts are `null` otherwise.
 * @param f - The filters in force: each facet counts under all of them but its own. A value
 *   the reader chose stays listed even when nothing matches it.
 */
export function deriveFacets(
  items: readonly ActivityItem[],
  fullyRead: boolean,
  f: ActivityFilters = NO_FILTERS,
): Facet[] {
  const tallies = new Map<FacetKey, Map<string, Tally>>(KEYS.map((k) => [k, new Map()]));
  const under = new Map<FacetKey, number>(KEYS.map((k) => [k, 0]));
  const mapOf = (key: FacetKey): Map<string, Tally> => tallies.get(key) ?? new Map();
  for (const item of items) {
    const mask = axisFailures(item, f);
    for (const key of KEYS) {
      const own = AXIS_BIT[key];
      const counts = (mask & ~own) === 0;
      if (counts) under.set(key, (under.get(key) ?? 0) + 1);
      const map = mapOf(key);
      const seenHere = new Set<string>();
      for (const { value, label } of facetEntriesOf(item, key)) {
        if (seenHere.has(value)) continue;
        seenHere.add(value);
        const t = map.get(value) ?? { label: null, seen: 0, matching: 0 };
        t.label ??= label;
        t.seen += 1;
        if (counts) t.matching += 1;
        map.set(value, t);
      }
    }
  }
  return KEYS.map((key) => {
    const map = mapOf(key);
    for (const value of chosen(f, key)) {
      if (!map.has(value)) map.set(value, { label: null, seen: 0, matching: 0 });
    }
    const values = [...map.entries()]
      .sort(([va, a], [vb, b]) => {
        if (b.seen !== a.seen) return b.seen - a.seen;
        const la = a.label ?? '';
        const lb = b.label ?? '';
        const byLabel = la.localeCompare(lb, undefined, { sensitivity: 'base' });
        if (byLabel !== 0) return byLabel;
        return va < vb ? -1 : va > vb ? 1 : 0;
      })
      .map(([value, t]) => ({ value, label: t.label, count: fullyRead ? t.matching : null }));
    return { key, values, matching: fullyRead ? (under.get(key) ?? 0) : null };
  });
}
