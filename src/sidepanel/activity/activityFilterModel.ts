/**
 * @module sidepanel/activity/activityFilterModel
 * @description The filters an Activity pane applies to the events it has read: facets with
 * include and exclude sets, two lenses, a text search and a brushed window. Pure and
 * client-side; only {@link categoryOf} names something Okta is asked.
 *
 * @remarks
 * - AND across facets, OR within one, exclude wins. An item with no value on a facet fails
 *   an include there and passes an exclude: absent is not a match, and not a hit.
 * - Every item gets one failure mask, so a facet can count its own values under every other
 *   filter in the same pass ({@link axisFailures}).
 *
 * @see docs/activity.md
 */
import type { ActivityItem } from './activityItems';
import type { ActivityKind } from './activitySentences';
import type { ActorClass } from './actorAttribution';
import type { OutcomeClass } from './outcome';
import { entityLabel } from './digest/eventFacts';
import { matchesSearch } from './activitySearch';

/** One facet's choice: sorted, unique values to keep and to drop. */
export interface FacetSet<T extends string = string> {
  readonly include: readonly T[];
  readonly exclude: readonly T[];
}

/** The entity types a target facet names. */
export type TargetType = 'user' | 'group' | 'app';

/** The two named lenses. */
export type ActivityLens = 'admin-changes' | 'sign-in-trouble';

/** A time window, epoch millis, inclusive. `day` marks one local day, so its chip names it. */
export interface TimeWindowFilter {
  from: number;
  to: number;
  day?: boolean;
}

/** The filters in force. */
export interface ActivityFilters {
  kinds: FacetSet<ActivityKind>;
  outcome: FacetSet<OutcomeClass>;
  actorClasses: FacetSet<ActorClass>;
  actorIds: FacetSet;
  targets: Readonly<Record<TargetType, FacetSet>>;
  eventTypes: FacetSet;
  sourceIps: FacetSet;
  countries: FacetSet;
  lens: ActivityLens | null;
  /** Client-side only: never sent to Okta as `q`, never stored. */
  search: string;
  /** The brush, a histogram range, or "Only this day". */
  window: TimeWindowFilter | null;
}

const EMPTY: FacetSet<never> = Object.freeze({
  include: Object.freeze([]) as readonly never[],
  exclude: Object.freeze([]) as readonly never[],
});

/** No filter at all. */
export const NO_FILTERS: ActivityFilters = Object.freeze({
  kinds: EMPTY,
  outcome: EMPTY,
  actorClasses: EMPTY,
  actorIds: EMPTY,
  targets: Object.freeze({ user: EMPTY, group: EMPTY, app: EMPTY }),
  eventTypes: EMPTY,
  sourceIps: EMPTY,
  countries: EMPTY,
  lens: null,
  search: '',
  window: null,
});

/** The facets a panel can list values for. */
export type FacetKey =
  'actor' | 'user' | 'group' | 'app' | 'kind' | 'eventType' | 'outcome' | 'sourceIp' | 'country';

/** A value an item has on a facet, with the name the event gave it (`null` when none). */
export interface FacetEntry {
  value: string;
  label: string | null;
}

/**
 * The kind Okta is asked for: exactly one included kind and none excluded. Any other kind
 * choice narrows on the client, so a change to this value is a change that reads again.
 *
 * @param f - The filters.
 */
export function categoryOf(f: ActivityFilters): ActivityKind | null {
  return f.kinds.include.length === 1 && f.kinds.exclude.length === 0 ? f.kinds.include[0] : null;
}

const TARGET_TYPE_CODE: Record<TargetType, string> = {
  user: 'User',
  group: 'UserGroup',
  app: 'AppInstance',
};

const entry = (value: string | null | undefined, label: string | null): FacetEntry[] =>
  value ? [{ value, label }] : [];

/**
 * The values an item has on a facet. Empty when the event carries none.
 *
 * @param item - One item.
 * @param key - The facet.
 */
export function facetEntriesOf(item: ActivityItem, key: FacetKey): FacetEntry[] {
  switch (key) {
    case 'actor':
      return entry(item.attribution.actor.id, item.attribution.actor.name);
    case 'user':
    case 'group':
    case 'app': {
      const code = TARGET_TYPE_CODE[key];
      const out: FacetEntry[] = [];
      for (const t of item.event.target ?? []) {
        if (t.type === code && t.id) out.push({ value: t.id, label: entityLabel(t) });
      }
      return out;
    }
    case 'kind':
      return [{ value: item.kind, label: null }];
    case 'eventType':
      return entry(item.eventType, null);
    case 'outcome':
      return entry(item.outcomeClass, null);
    case 'sourceIp':
      return entry(item.event.client?.ipAddress, null);
    case 'country':
      return entry(item.event.client?.geographicalContext?.country, null);
  }
}

// One bit per axis. The facet axes are the first nine; the rest are always applied.
const FACET_KEYS: readonly FacetKey[] = [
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
/** The failure bit of a facet, search or window axis. */
export const AXIS_BIT: Readonly<Record<FacetKey | 'search' | 'window', number>> = {
  actor: 1,
  user: 2,
  group: 4,
  app: 8,
  kind: 16,
  eventType: 32,
  outcome: 64,
  sourceIp: 128,
  country: 256,
  search: 512,
  window: 1024,
};
const CLASS_BIT = 2048;
const LENS_BIT = 4096;

function facetOf(f: ActivityFilters, key: FacetKey): FacetSet {
  switch (key) {
    case 'actor':
      return f.actorIds;
    case 'user':
    case 'group':
    case 'app':
      return f.targets[key];
    case 'kind':
      return f.kinds;
    case 'eventType':
      return f.eventTypes;
    case 'outcome':
      return f.outcome;
    case 'sourceIp':
      return f.sourceIps;
    case 'country':
      return f.countries;
  }
}

const isEmpty = (s: FacetSet): boolean => s.include.length === 0 && s.exclude.length === 0;

function passes(s: FacetSet, values: readonly string[]): boolean {
  if (s.exclude.length > 0 && values.some((v) => s.exclude.includes(v))) return false;
  return s.include.length === 0 || values.some((v) => s.include.includes(v));
}

/** Kinds an admin lens reads. */
const ADMIN_KINDS: ReadonlySet<ActivityKind> = new Set([
  'membership',
  'access',
  'lifecycle',
  'account',
  'factors',
  'settings',
  'rules',
  'policies',
]);

/** Sign-in types that are trouble even when they landed. */
const TROUBLE_TYPES: ReadonlySet<string> = new Set([
  'user.account.lock',
  'user.account.lock.limit',
  'user.mfa.okta_verify.deny_push',
  'user.mfa.attempt_bypass',
]);

function lensPasses(lens: ActivityLens, item: ActivityItem): boolean {
  if (lens === 'admin-changes') {
    return item.attribution.actorClass === 'person' && ADMIN_KINDS.has(item.kind) && item.tier <= 2;
  }
  return (
    item.kind === 'signin' && (item.outcomeClass === 'refused' || TROUBLE_TYPES.has(item.eventType))
  );
}

/**
 * Which axes an item fails, as a bit mask (0 passes everything). Facets count their own
 * values by ignoring their own bit.
 *
 * @param item - One item.
 * @param f - The filters.
 */
export function axisFailures(item: ActivityItem, f: ActivityFilters): number {
  let mask = 0;
  for (const key of FACET_KEYS) {
    const set = facetOf(f, key);
    if (isEmpty(set)) continue;
    if (
      !passes(
        set,
        facetEntriesOf(item, key).map((e) => e.value),
      )
    )
      mask |= AXIS_BIT[key];
  }
  if (!isEmpty(f.actorClasses) && !passes(f.actorClasses, [item.attribution.actorClass])) {
    mask |= CLASS_BIT;
  }
  if (f.lens && !lensPasses(f.lens, item)) mask |= LENS_BIT;
  if (f.search.trim() !== '' && !matchesSearch(item, f.search)) mask |= AXIS_BIT.search;
  if (f.window && !(item.at !== null && item.at >= f.window.from && item.at <= f.window.to)) {
    mask |= AXIS_BIT.window;
  }
  return mask;
}

/**
 * The items that pass every filter in force.
 *
 * @param items - Items, newest first.
 * @param f - The filters.
 * @param skip - One axis to leave out, so a facet can count its own values.
 */
export function applyFilters(
  items: readonly ActivityItem[],
  f: ActivityFilters,
  skip?: FacetKey | 'search' | 'window',
): ActivityItem[] {
  const ignore = skip ? AXIS_BIT[skip] : 0;
  return items.filter((item) => (axisFailures(item, f) & ~ignore) === 0);
}

/**
 * How many filters are in force: one per chosen value, plus the lens, a non-blank search and
 * the window. The filter toggle's count.
 *
 * @param f - The filters.
 */
export function activeFilterCount(f: ActivityFilters): number {
  let count = 0;
  for (const key of FACET_KEYS) {
    const set = facetOf(f, key);
    count += set.include.length + set.exclude.length;
  }
  count += f.actorClasses.include.length + f.actorClasses.exclude.length;
  if (f.lens) count += 1;
  if (f.search.trim() !== '') count += 1;
  if (f.window) count += 1;
  return count;
}

/**
 * The window for the local day holding a moment.
 *
 * @param at - Any moment in the day, epoch ms.
 */
export function dayWindow(at: number): TimeWindowFilter {
  const start = new Date(at);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { from: start.getTime(), to: end.getTime() - 1, day: true };
}

/**
 * Press a value on one side of a facet: add it there (leaving the other side), or remove it
 * when it is already there. The result is sorted and unique.
 *
 * @param s - The facet.
 * @param v - The value.
 * @param side - Which side was pressed.
 */
export function toggleValue<T extends string>(
  s: FacetSet<T>,
  v: T,
  side: 'include' | 'exclude',
): FacetSet<T> {
  const other = side === 'include' ? 'exclude' : 'include';
  const has = s[side].includes(v);
  const next = has ? s[side].filter((x) => x !== v) : [...new Set([...s[side], v])].sort();
  return {
    [side]: next,
    [other]: s[other].filter((x) => x !== v),
  } as unknown as FacetSet<T>;
}
