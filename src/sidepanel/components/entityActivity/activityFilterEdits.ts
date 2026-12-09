/**
 * @module sidepanel/components/entityActivity/activityFilterEdits
 * @description The edits a reader makes to Activity filters, as pure functions: press a facet
 * value, remove a chip, apply a built-in view; and the words a chip or a saved view's name prints.
 *
 * @remarks
 * - A chip prints the word of the facet the reader pressed. An id no event named prints
 *   truncated and in mono, with the full id in `title`: never "Unknown".
 * - A saved view's name is built here at render time from its stored filters and range. Nothing
 *   typed is stored.
 *
 * @see docs/activity.md
 */
import {
  NO_FILTERS,
  toggleValue,
  type ActivityFilters,
  type ActivityLens,
  type FacetKey,
  type FacetSet,
} from '../../activity/activityFilterModel';
import type { Facet } from '../../activity/activityFacets';
import { ACTIVITY_KIND_LABELS, type ActivityKind } from '../../activity/activitySentences';
import type { ActivityRangePreset } from '../../activity/activityWindow';
import type { ActorClass } from '../../activity/actorAttribution';
import { OUTCOME_WORD, type OutcomeClass } from '../../activity/outcome';
import {
  FACET_VALUE_LIMIT,
  SAVED_VIEW_LIMIT,
  fromStoredFilters,
  toStoredFilters,
  type SaveRefusal,
  type StoredFilters,
} from '../../activity/savedViewStore';
import { formatDay, formatMoment } from '../../../shared/utils/dateFormat';

/** Every facet the panel can list, in panel order. */
export const FACET_ORDER: readonly FacetKey[] = [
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

/** The word for each facet: what a chip and a panel header print. */
export const FACET_WORD: Record<FacetKey, string> = {
  actor: 'Actor',
  user: 'Person',
  group: 'Group',
  app: 'App',
  kind: 'Kind',
  eventType: 'Event type',
  outcome: 'Outcome',
  sourceIp: 'Source IP',
  country: 'Country',
};

/** Facets whose values are codes, printed in mono. */
export const MONO_FACETS: ReadonlySet<FacetKey> = new Set<FacetKey>(['eventType', 'sourceIp']);

/** The word for each actor class. */
export const ACTOR_CLASS_WORD: Record<ActorClass, string> = {
  person: 'Person',
  self: 'Self',
  'okta-system': 'Okta',
  'group-rule': 'Rule',
  workflows: 'Workflows',
  'api-token': 'API token',
  'this-extension': 'Unbound',
  unclassified: 'Not logged',
};

const PRESET_SHORT: Record<ActivityRangePreset, string> = {
  '24h': '24 hours',
  '7d': '7 days',
  '30d': '30 days',
  '90d': '90 days',
};

/** Why a save was refused, in the fewest words. Keyed by the store's code, never guessed. */
export const SAVE_REFUSAL_WORD: Record<SaveRefusal, string> = {
  duplicate: 'Already saved',
  'too-many': `Limit is ${SAVED_VIEW_LIMIT} views`,
  'too-big': `Limit is ${FACET_VALUE_LIMIT} values`,
  invalid: 'Can’t be saved',
  'no-origin': 'Not connected',
};

/** The built-in views. `rereads`: applying one sets a kind, which is a new read. */
export type BuiltInViewId = 'refused' | ActivityLens;

export const BUILT_IN_VIEWS: readonly {
  id: BuiltInViewId;
  label: string;
  rereads: boolean;
}[] = [
  { id: 'refused', label: 'Refused', rereads: false },
  { id: 'admin-changes', label: 'Admin changes', rereads: false },
  { id: 'sign-in-trouble', label: 'Sign-in trouble', rereads: true },
];

/** What each built-in view sets. Key order matches `toStoredFilters`. */
export const BUILT_IN_FILTERS: Record<BuiltInViewId, StoredFilters> = {
  refused: { lens: null, outcome: { include: ['refused'], exclude: [] } },
  'admin-changes': { lens: 'admin-changes' },
  'sign-in-trouble': { lens: 'sign-in-trouble', kinds: { include: ['signin'], exclude: [] } },
};

/** The one kind a lens itself implies: its chip stands for it, and the kind chip is not drawn. */
const LENS_KIND: Partial<Record<ActivityLens, ActivityKind>> = {
  'sign-in-trouble': BUILT_IN_FILTERS['sign-in-trouble'].kinds?.include[0] as ActivityKind,
};

const LENS_WORD: Record<ActivityLens, string> = {
  'admin-changes': 'Admin changes',
  'sign-in-trouble': 'Sign-in trouble',
};

// ---------------------------------------------------------------------------------------------
// Facet edits
// ---------------------------------------------------------------------------------------------

/** The include and exclude sets a facet reads and writes. */
export function facetSetOf(f: ActivityFilters, key: FacetKey): FacetSet {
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

/** The filters with one facet's sets replaced. */
export function withFacetSet(f: ActivityFilters, key: FacetKey, set: FacetSet): ActivityFilters {
  switch (key) {
    case 'actor':
      return { ...f, actorIds: set };
    case 'user':
    case 'group':
    case 'app':
      return { ...f, targets: { ...f.targets, [key]: set } };
    case 'kind':
      return { ...f, kinds: set as FacetSet<ActivityKind> };
    case 'eventType':
      return { ...f, eventTypes: set };
    case 'outcome':
      return { ...f, outcome: set as FacetSet<OutcomeClass> };
    case 'sourceIp':
      return { ...f, sourceIps: set };
    case 'country':
      return { ...f, countries: set };
  }
}

/** Press a value on one side: add it there, or take it off when it is already there. */
export function toggleFacet(
  f: ActivityFilters,
  key: FacetKey,
  value: string,
  side: 'include' | 'exclude',
): ActivityFilters {
  return withFacetSet(f, key, toggleValue(facetSetOf(f, key), value, side));
}

/**
 * Keep only this value (include), or drop it from the list (exclude). Unlike
 * {@link toggleFacet}, pressing it twice does the same thing twice.
 */
export function onlyFacet(
  f: ActivityFilters,
  key: FacetKey,
  value: string,
  side: 'include' | 'exclude',
): ActivityFilters {
  const s = facetSetOf(f, key);
  const next: FacetSet =
    side === 'include'
      ? { include: [value], exclude: s.exclude.filter((v) => v !== value) }
      : {
          include: s.include.filter((v) => v !== value),
          exclude: [...new Set([...s.exclude, value])].sort(),
        };
  return withFacetSet(f, key, next);
}

// ---------------------------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------------------------

/** The name for a facet value, or `null` when no event named it. */
export type LabelOf = (key: FacetKey, value: string) => string | null;

/** Names that need no event: a kind, an outcome, and the codes that are their own name. */
export function staticLabelOf(key: FacetKey, value: string): string | null {
  switch (key) {
    case 'kind':
      return ACTIVITY_KIND_LABELS[value as ActivityKind] ?? value;
    case 'outcome':
      return value === 'refused' || value === 'landed'
        ? OUTCOME_WORD[value]
        : value.charAt(0).toUpperCase() + value.slice(1);
    case 'eventType':
    case 'sourceIp':
    case 'country':
      return value;
    default:
      return null;
  }
}

/** A {@link LabelOf} over the names the derived facets carry. */
export function makeLabelOf(facets: readonly Facet[]): LabelOf {
  const names = new Map<string, string | null>();
  for (const facet of facets) {
    for (const v of facet.values) names.set(`${facet.key}\u0000${v.value}`, v.label);
  }
  return (key, value) => staticLabelOf(key, value) ?? names.get(`${key}\u0000${value}`) ?? null;
}

/** An id shortened to ten characters and an ellipsis. */
export function shortId(id: string): string {
  return id.length > 11 ? `${id.slice(0, 10)}…` : id;
}

/** How a value prints: its name, or a truncated mono id when none was read. */
export function valueText(
  key: FacetKey,
  value: string,
  labelOf: LabelOf,
): { text: string; mono: boolean } {
  const label = labelOf(key, value);
  return label === null
    ? { text: shortId(value), mono: true }
    : { text: label, mono: MONO_FACETS.has(key) };
}

// ---------------------------------------------------------------------------------------------
// Chips
// ---------------------------------------------------------------------------------------------

/** What a chip removes. */
export type FilterChipRef =
  | { type: 'value'; key: FacetKey; side: 'include' | 'exclude'; value: string }
  | { type: 'class'; side: 'include' | 'exclude'; value: ActorClass }
  | { type: 'lens' }
  | { type: 'window' };

/** One filter in force, as a chip prints it. */
export interface FilterChip {
  id: string;
  /** `Actor`, `Not`, `Day`…; `null` for a chip that is only its text. */
  prefix: string | null;
  text: string;
  mono: boolean;
  /** The full id or value. */
  title: string;
  ref: FilterChipRef;
}

/**
 * Every filter in force as a chip, in panel order. Search is not a chip: its field shows it.
 *
 * @param f - The filters.
 * @param labelOf - Names for facet values.
 */
export function chipsOf(f: ActivityFilters, labelOf: LabelOf): FilterChip[] {
  const chips: FilterChip[] = [];
  if (f.lens) {
    chips.push({
      id: `lens:${f.lens}`,
      prefix: null,
      text: LENS_WORD[f.lens],
      mono: false,
      title: LENS_WORD[f.lens],
      ref: { type: 'lens' },
    });
  }
  for (const key of FACET_ORDER) {
    const set = facetSetOf(f, key);
    for (const side of ['include', 'exclude'] as const) {
      for (const value of set[side]) {
        // The lens's own kind is part of the lens: it still applies, but says nothing twice.
        if (key === 'kind' && side === 'include' && f.lens && LENS_KIND[f.lens] === value) continue;
        chips.push({
          id: `${side}:${key}:${value}`,
          prefix: side === 'exclude' ? 'Not' : FACET_WORD[key],
          ...valueText(key, value, labelOf),
          title: value,
          ref: { type: 'value', key, side, value },
        });
      }
    }
  }
  for (const side of ['include', 'exclude'] as const) {
    for (const value of f.actorClasses[side]) {
      chips.push({
        id: `${side}:class:${value}`,
        prefix: side === 'exclude' ? 'Not' : 'Actor',
        text: ACTOR_CLASS_WORD[value],
        mono: false,
        title: ACTOR_CLASS_WORD[value],
        ref: { type: 'class', side, value },
      });
    }
  }
  if (f.window) {
    const day = f.window.day === true;
    chips.push({
      id: 'window',
      prefix: day ? 'Day' : 'Window',
      text: day
        ? formatDay(f.window.from)
        : `${formatMoment(f.window.from)} – ${formatMoment(f.window.to)}`,
      mono: false,
      title: day ? 'Only this day' : 'Window',
      ref: { type: 'window' },
    });
  }
  return chips;
}

/** The filters with one chip's filter taken off. */
export function removeChip(f: ActivityFilters, ref: FilterChipRef): ActivityFilters {
  switch (ref.type) {
    case 'lens': {
      // Taking the lens off takes its own kind with it, as the pill does.
      const implied = f.lens ? LENS_KIND[f.lens] : undefined;
      return {
        ...f,
        lens: null,
        kinds: implied
          ? { ...f.kinds, include: f.kinds.include.filter((kind) => kind !== implied) }
          : f.kinds,
      };
    }
    case 'window':
      return { ...f, window: null };
    case 'class':
      return {
        ...f,
        actorClasses: {
          ...f.actorClasses,
          [ref.side]: f.actorClasses[ref.side].filter((v) => v !== ref.value),
        },
      };
    case 'value': {
      const s = facetSetOf(f, ref.key);
      return withFacetSet(f, ref.key, {
        ...s,
        [ref.side]: s[ref.side].filter((v) => v !== ref.value),
      });
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------------------------

/** One run of a saved view's name; ids print in mono. */
export interface ViewNamePart {
  text: string;
  mono: boolean;
}

/**
 * A view's name, built from what it stores: `Marcus Lee · Refused · 7 days`.
 *
 * @param view - The stored filters and range.
 * @param labelOf - Names for facet values.
 */
export function viewNameOf(
  view: { filters: StoredFilters; preset: ActivityRangePreset },
  labelOf: LabelOf,
): ViewNamePart[] {
  const parts = chipsOf({ ...NO_FILTERS, ...fromStoredFilters(view.filters) }, labelOf).map(
    (c) => ({
      text: c.prefix === 'Not' ? `Not ${c.text}` : c.text,
      mono: c.mono,
    }),
  );
  parts.push({ text: PRESET_SHORT[view.preset], mono: false });
  return parts;
}

/** A view's name as one string, for `title` and accessible names. */
export const viewNameText = (parts: readonly ViewNamePart[]): string =>
  parts.map((p) => p.text).join(' · ');

/** The filters a stored set stands for: search empty, no window. */
export function filtersOfStored(s: StoredFilters): ActivityFilters {
  return { ...NO_FILTERS, ...fromStoredFilters(s) };
}

const storedKey = (s: StoredFilters): string => JSON.stringify(toStoredFilters(filtersOfStored(s)));

/** Whether anything in `f` can be stored: a lens or a facet value. */
export function hasStorable(f: ActivityFilters): boolean {
  const stored = toStoredFilters(f);
  return stored.lens !== null || Object.keys(stored).length > 1;
}

/** Whether `f` is exactly what `s` stores. IPs and countries are never stored, so they break it. */
export function sameStored(f: ActivityFilters, s: StoredFilters): boolean {
  const unstored =
    f.sourceIps.include.length + f.sourceIps.exclude.length + f.countries.include.length;
  if (unstored + f.countries.exclude.length > 0) return false;
  return JSON.stringify(toStoredFilters(f)) === storedKey(s);
}
