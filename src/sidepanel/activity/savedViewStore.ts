/**
 * @module sidepanel/activity/savedViewStore
 * @description Saved Activity views: a filter set and a range the reader chose to keep, and the
 * last one they used on each surface. Persisted in `chrome.storage.local`; owned by
 * `docs/activity.md` and decided in ADR 0036.
 *
 * @remarks
 * - One key, one versioned `{ version, origins }` envelope, filed under the org origin, with an
 *   untrusted-input `normalizeFile`, pure reducers and fire-and-forget writes that log a code
 *   and never throw. It follows {@link module:shared/storage/workingSetStore}. It lives here
 *   because its shapes name `ActivityKind` and `ActorClass`, and `src/shared/` must not import
 *   `src/sidepanel/`.
 * - A view stores enums, a range preset and entity ids and event type codes that pass
 *   `activityScope`'s patterns. It never stores a name, search text, an IP address, a country,
 *   a time window or an event. A view's name is built from its filters at render time.
 * - The last-used record carries no ids: an id would name another page's entities. It expires
 *   after {@link LAST_USED_TTL_MS}. A deliberate save has no expiry; the caps bound it.
 * - Caps are enforced in the writer and re-applied in `normalizeFile`. A save that would break a
 *   cap, a pattern or a duplicate is refused whole, never trimmed; so is a save under a 21st org
 *   or an origin over {@link ORIGIN_MAX}. On read, a view or last-used record with a facet side
 *   over the cap is dropped whole, never narrowed to a broader one.
 * - Writes run one at a time on a module queue, so overlapping updates both land. Another panel
 *   instance can still race this one: `chrome.storage` has no transaction.
 * - `select(file, origin)` is the only read path, so one org's views never reach another's.
 *
 * @see docs/adr/0036-activity-saved-views-store-enums-and-ids.md
 * @see docs/security.md
 */
import { createLogger } from '../../shared/utils/logger';
import { ACTIVITY_PRESETS, type ActivityRangePreset } from './activityWindow';
import { ACTIVITY_KINDS, type ActivityKind } from './activitySentences';
import type { ActorClass } from './actorAttribution';
import type { OutcomeClass } from './outcome';
import type { ActivityLens, TargetType } from './activityFilterModel';
import { isSafeEntityId, isSafeEventType } from './activityScope';

const log = createLogger('SavedViewStore');

/** `chrome.storage.local` key under which every saved view is persisted. */
export const ACTIVITY_VIEWS_STORAGE_KEY = 'okta_unbound_activity_views';

/** Saved views kept per org. */
export const SAVED_VIEW_LIMIT = 20;

/** Values kept per facet side (include or exclude). */
export const FACET_VALUE_LIMIT = 25;

/** How long a last-used record is kept, in milliseconds. */
export const LAST_USED_TTL_MS = 30 * 86_400_000;

/** Orgs kept in the file. A backstop: a person administers a handful. */
export const ORIGIN_LIMIT = 20;

/** The longest org origin accepted as a key. */
export const ORIGIN_MAX = 200;

/** Keys that must never become a property of a plain object built from storage. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** A saved view's local id: a UUID, or anything of letters, digits and dashes. */
const VIEW_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/** The pages a view belongs to. */
export type ViewSurface =
  'app' | 'user-about' | 'user-signins' | 'user-doneby' | 'group' | 'investigation';

const SURFACES: readonly ViewSurface[] = [
  'app',
  'user-about',
  'user-signins',
  'user-doneby',
  'group',
  'investigation',
];

const LENSES: readonly ActivityLens[] = ['admin-changes', 'sign-in-trouble'];
const OUTCOMES: readonly OutcomeClass[] = ['refused', 'landed', 'other'];
const TARGET_TYPES: readonly TargetType[] = ['user', 'group', 'app'];

/** Typed as a record so a new actor class fails the build here until it is listed. */
const ACTOR_CLASS_SET: Record<ActorClass, true> = {
  'this-extension': true,
  workflows: true,
  'api-token': true,
  'group-rule': true,
  'okta-system': true,
  self: true,
  person: true,
  unclassified: true,
};
const ACTOR_CLASSES = Object.keys(ACTOR_CLASS_SET) as ActorClass[];

/** One facet as stored: sorted, unique, at most {@link FACET_VALUE_LIMIT} per side. */
export interface StoredFacet<T extends string = string> {
  include: T[];
  exclude: T[];
}

/** Enums, entity ids and event type codes. Never search text, names, IPs, countries, the window or events. */
export interface StoredFilters {
  lens: ActivityLens | null;
  kinds?: StoredFacet<ActivityKind>;
  outcome?: StoredFacet<OutcomeClass>;
  actorClasses?: StoredFacet<ActorClass>;
  /** Each value passes `isSafeEntityId`. */
  actorIds?: StoredFacet;
  /** Each value passes `isSafeEntityId`. */
  targets?: Partial<Record<TargetType, StoredFacet>>;
  /** Each value passes `isSafeEventType`. */
  eventTypes?: StoredFacet;
}

/** A view the reader saved on purpose. */
export interface SavedView {
  /** Local id; not an Okta id. */
  id: string;
  surface: ViewSurface;
  preset: ActivityRangePreset;
  filters: StoredFilters;
  createdAt: number;
}

/** The last view used on a surface. No ids: they would name another page's entities. */
export interface LastUsed {
  preset: ActivityRangePreset;
  filters: Pick<StoredFilters, 'lens' | 'kinds' | 'outcome' | 'actorClasses'>;
  at: number;
}

/** One org's views. */
export interface OriginViews {
  /** Newest first. */
  saved: SavedView[];
  lastUsed: Partial<Record<ViewSurface, LastUsed>>;
}

/** The persisted file. */
export interface ActivityViewsFile {
  version: 1;
  origins: Record<string, OriginViews>;
}

/** What an org has when nothing is saved or a read fails. */
export const EMPTY_ORIGIN_VIEWS: OriginViews = { saved: [], lastUsed: {} };

/** The filter fields a saved view can come from. The filter model's `ActivityFilters` satisfies it. */
export interface FilterInput {
  lens: ActivityLens | null;
  kinds: FacetLike<ActivityKind>;
  outcome: FacetLike<OutcomeClass>;
  actorClasses: FacetLike<ActorClass>;
  actorIds: FacetLike<string>;
  targets: Readonly<Record<TargetType, FacetLike<string>>>;
  eventTypes: FacetLike<string>;
}

interface FacetLike<T extends string> {
  readonly include: readonly T[];
  readonly exclude: readonly T[];
}

/** What {@link fromStoredFilters} returns: every field of the filter model, the unstored ones empty. */
export interface RestoredFilters {
  kinds: FacetLike<ActivityKind>;
  outcome: FacetLike<OutcomeClass>;
  actorClasses: FacetLike<ActorClass>;
  actorIds: FacetLike<string>;
  targets: Record<TargetType, FacetLike<string>>;
  eventTypes: FacetLike<string>;
  sourceIps: FacetLike<string>;
  countries: FacetLike<string>;
  lens: ActivityLens | null;
  search: '';
  window: null;
}

const noFacet = (): { include: string[]; exclude: string[] } => ({ include: [], exclude: [] });

function sortedUnique<T extends string>(values: readonly T[]): T[] {
  return [...new Set(values)].sort();
}

/** A facet as stored, or `undefined` when both sides are empty. Does not validate. */
function projectFacet<T extends string>(f: FacetLike<T>): StoredFacet<T> | undefined {
  if (f.include.length === 0 && f.exclude.length === 0) return undefined;
  return { include: sortedUnique(f.include), exclude: sortedUnique(f.exclude) };
}

/**
 * The storable part of a filter set: the enums, ids and codes. Search text, the window, source
 * IPs and countries are not copied. Values are not checked here; {@link applySave} refuses a
 * view that carries one that would not survive {@link normalizeFile}.
 *
 * @param f - The live filters.
 */
export function toStoredFilters(f: FilterInput): StoredFilters {
  const out: StoredFilters = { lens: f.lens };
  const kinds = projectFacet(f.kinds);
  if (kinds) out.kinds = kinds;
  const outcome = projectFacet(f.outcome);
  if (outcome) out.outcome = outcome;
  const actorClasses = projectFacet(f.actorClasses);
  if (actorClasses) out.actorClasses = actorClasses;
  const actorIds = projectFacet(f.actorIds);
  if (actorIds) out.actorIds = actorIds;
  const targets: Partial<Record<TargetType, StoredFacet>> = {};
  for (const type of TARGET_TYPES) {
    const facet = projectFacet(f.targets[type]);
    if (facet) targets[type] = facet;
  }
  if (Object.keys(targets).length > 0) out.targets = targets;
  const eventTypes = projectFacet(f.eventTypes);
  if (eventTypes) out.eventTypes = eventTypes;
  return out;
}

/**
 * The live filters a stored set stands for. Search is empty, the window is null, and source IPs
 * and countries are empty: none was stored.
 *
 * @param s - Stored filters, as {@link normalizeFile} returns them.
 */
export function fromStoredFilters(s: StoredFilters): RestoredFilters {
  const facet = <T extends string>(f: StoredFacet<T> | undefined): FacetLike<T> => ({
    include: f ? [...f.include] : [],
    exclude: f ? [...f.exclude] : [],
  });
  return {
    kinds: facet(s.kinds),
    outcome: facet(s.outcome),
    actorClasses: facet(s.actorClasses),
    actorIds: facet(s.actorIds),
    targets: {
      user: facet(s.targets?.user),
      group: facet(s.targets?.group),
      app: facet(s.targets?.app),
    },
    eventTypes: facet(s.eventTypes),
    sourceIps: noFacet(),
    countries: noFacet(),
    lens: s.lens,
    search: '',
    window: null,
  };
}

// ---------------------------------------------------------------------------------------------
// Validation: everything below treats its input as untrusted.
// ---------------------------------------------------------------------------------------------

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isMember = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === 'string' && (list as readonly string[]).includes(v);

const hasOwn = (o: object, key: string): boolean => Object.prototype.hasOwnProperty.call(o, key);

/** Read an own property, so an inherited one (`__proto__`, `constructor`) is never seen. */
function own(o: Record<string, unknown>, key: string): unknown {
  return hasOwn(o, key) ? o[key] : undefined;
}

/** How many entries a raw facet side holds, for the cap check (0 when it is not an array). */
const rawLength = (v: unknown): number => (Array.isArray(v) ? v.length : 0);

/** Marks a facet side over the cap: the view it belongs to means something else without it. */
const OVER_CAP = Symbol('over-cap');

/** Keep the values that pass `ok`, unique and sorted. A side over the cap is {@link OVER_CAP}. */
function cleanSide<T extends string>(
  raw: unknown,
  ok: (v: unknown) => v is T,
): T[] | typeof OVER_CAP {
  if (!Array.isArray(raw)) return [];
  return raw.length > FACET_VALUE_LIMIT ? OVER_CAP : sortedUnique(raw.filter(ok));
}

/** A cleaned facet, `undefined` when empty, or {@link OVER_CAP} when a side was over the cap. */
function cleanFacet<T extends string>(
  raw: unknown,
  ok: (v: unknown) => v is T,
): StoredFacet<T> | undefined | typeof OVER_CAP {
  if (!isRecord(raw)) return undefined;
  const exclude = cleanSide(own(raw, 'exclude'), ok);
  const rawInclude = cleanSide(own(raw, 'include'), ok);
  if (exclude === OVER_CAP || rawInclude === OVER_CAP) return OVER_CAP;
  // Exclude wins in the filter model, so a value on both sides is kept on the exclude side only.
  const include = rawInclude.filter((v) => !exclude.includes(v));
  return include.length === 0 && exclude.length === 0 ? undefined : { include, exclude };
}

const isKind = (v: unknown): v is ActivityKind => isMember(ACTIVITY_KINDS, v);
const isOutcome = (v: unknown): v is OutcomeClass => isMember(OUTCOMES, v);
const isActorClass = (v: unknown): v is ActorClass => isMember(ACTOR_CLASSES, v);
const isTargetId = (v: unknown): v is string => isSafeEntityId(v);
const isEventType = (v: unknown): v is string => isSafeEventType(v);

function cleanLens(raw: unknown): ActivityLens | null {
  return isMember(LENSES, raw) ? raw : null;
}

/**
 * The enum-only part, shared by saved views and last-used records. `null` when a side is over
 * the cap: the record is dropped whole, since without that side it would show more.
 */
function cleanEnumFilters(raw: Record<string, unknown>): LastUsed['filters'] | null {
  const out: LastUsed['filters'] = { lens: cleanLens(own(raw, 'lens')) };
  const kinds = cleanFacet(own(raw, 'kinds'), isKind);
  const outcome = cleanFacet(own(raw, 'outcome'), isOutcome);
  const actorClasses = cleanFacet(own(raw, 'actorClasses'), isActorClass);
  if (kinds === OVER_CAP || outcome === OVER_CAP || actorClasses === OVER_CAP) return null;
  if (kinds) out.kinds = kinds;
  if (outcome) out.outcome = outcome;
  if (actorClasses) out.actorClasses = actorClasses;
  return out;
}

function cleanFilters(raw: unknown): StoredFilters | null {
  if (!isRecord(raw)) return null;
  const enums = cleanEnumFilters(raw);
  if (!enums) return null;
  const out: StoredFilters = enums;
  const actorIds = cleanFacet(own(raw, 'actorIds'), isTargetId);
  if (actorIds === OVER_CAP) return null;
  if (actorIds) out.actorIds = actorIds;
  const rawTargets = own(raw, 'targets');
  if (isRecord(rawTargets)) {
    const targets: Partial<Record<TargetType, StoredFacet>> = {};
    for (const type of TARGET_TYPES) {
      const facet = cleanFacet(own(rawTargets, type), isTargetId);
      if (facet === OVER_CAP) return null;
      if (facet) targets[type] = facet;
    }
    if (Object.keys(targets).length > 0) out.targets = targets;
  }
  const eventTypes = cleanFacet(own(raw, 'eventTypes'), isEventType);
  if (eventTypes === OVER_CAP) return null;
  if (eventTypes) out.eventTypes = eventTypes;
  return out;
}

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function cleanView(raw: unknown): SavedView | null {
  if (!isRecord(raw)) return null;
  const id = own(raw, 'id');
  const surface = own(raw, 'surface');
  const preset = own(raw, 'preset');
  const createdAt = own(raw, 'createdAt');
  if (typeof id !== 'string' || !VIEW_ID_PATTERN.test(id)) return null;
  if (!isMember(SURFACES, surface) || !isMember(ACTIVITY_PRESETS, preset)) return null;
  if (!isTime(createdAt)) return null;
  const filters = cleanFilters(own(raw, 'filters'));
  if (!filters) return null;
  return { id, surface, preset, filters, createdAt };
}

function cleanLastUsed(raw: unknown): LastUsed | null {
  if (!isRecord(raw)) return null;
  const preset = own(raw, 'preset');
  const at = own(raw, 'at');
  const filters = own(raw, 'filters');
  if (!isMember(ACTIVITY_PRESETS, preset) || !isTime(at) || !isRecord(filters)) return null;
  const clean = cleanEnumFilters(filters);
  return clean ? { preset, filters: clean, at } : null;
}

/** The identity of what a view shows, so the same filters are not saved twice. */
function contentKey(v: Pick<SavedView, 'surface' | 'preset' | 'filters'>): string {
  return JSON.stringify([v.surface, v.preset, v.filters]);
}

function cleanOrigin(raw: unknown): OriginViews {
  const empty: OriginViews = { saved: [], lastUsed: {} };
  if (!isRecord(raw)) return empty;
  const saved: SavedView[] = [];
  const ids = new Set<string>();
  const rawSaved = own(raw, 'saved');
  if (Array.isArray(rawSaved)) {
    for (const entry of rawSaved) {
      const view = cleanView(entry);
      if (!view || ids.has(view.id)) continue;
      ids.add(view.id);
      saved.push(view);
      if (saved.length === SAVED_VIEW_LIMIT) break;
    }
  }
  const lastUsed: OriginViews['lastUsed'] = {};
  const rawLast = own(raw, 'lastUsed');
  if (isRecord(rawLast)) {
    for (const surface of SURFACES) {
      const entry = cleanLastUsed(own(rawLast, surface));
      if (entry) lastUsed[surface] = entry;
    }
  }
  return { saved, lastUsed };
}

/**
 * Coerce whatever is on disk into a usable file.
 *
 * Storage is untrusted, like an Okta response: a half-written blob, a hand-edited one or a
 * future schema degrades to "nothing saved". A wrong version, a wrong type or a missing
 * envelope returns the empty file. Inside a good file, each view that fails a check is dropped
 * on its own, and every cap is applied again.
 *
 * @param raw - The value read from `chrome.storage.local`.
 * @returns A well-formed file; empty when `raw` cannot be trusted.
 */
export function normalizeFile(raw: unknown): ActivityViewsFile {
  const empty: ActivityViewsFile = { version: 1, origins: {} };
  if (!isRecord(raw) || own(raw, 'version') !== 1) return empty;
  const rawOrigins = own(raw, 'origins');
  if (!isRecord(rawOrigins)) return empty;
  const origins: Record<string, OriginViews> = {};
  for (const origin of Object.keys(rawOrigins)) {
    if (Object.keys(origins).length >= ORIGIN_LIMIT) break;
    if (origin.length === 0 || origin.length > ORIGIN_MAX || FORBIDDEN_KEYS.has(origin)) continue;
    origins[origin] = cleanOrigin(rawOrigins[origin]);
  }
  return { version: 1, origins };
}

// ---------------------------------------------------------------------------------------------
// Reducers
// ---------------------------------------------------------------------------------------------

/** Why a save was refused. A code, never a sentence. */
export type SaveRefusal =
  /** An id, enum or code fails its pattern, or a view is malformed. */
  | 'invalid'
  /** The same id, or the same surface, range and filters, is already saved. */
  | 'duplicate'
  /** The org already holds {@link SAVED_VIEW_LIMIT} views. */
  | 'too-many'
  /** A facet side holds more than {@link FACET_VALUE_LIMIT} values. */
  | 'too-big'
  /** No org is connected to file the view under. */
  | 'no-origin'
  /** The file already holds {@link ORIGIN_LIMIT} orgs and this is a new one. */
  | 'origin-limit';

/** The size of every facet side in a filter set, read defensively: the input may be untrusted. */
const facetSizes = (f: unknown): number[] => {
  if (!isRecord(f)) return [];
  const facets: unknown[] = ['kinds', 'outcome', 'actorClasses', 'actorIds', 'eventTypes'].map(
    (k) => own(f, k),
  );
  const targets = own(f, 'targets');
  if (isRecord(targets)) for (const type of TARGET_TYPES) facets.push(own(targets, type));
  return facets.flatMap((facet) =>
    isRecord(facet) ? [rawLength(own(facet, 'include')), rawLength(own(facet, 'exclude'))] : [],
  );
};

/** How many values a filter set holds in total. */
const valueCount = (f: unknown): number => facetSizes(f).reduce((a, b) => a + b, 0);

/**
 * Why a view cannot be saved into an org's views, or `null` when it can.
 *
 * @param o - The org's views.
 * @param candidate - The view, untrusted.
 */
export function saveRefusalOf(o: OriginViews, candidate: SavedView): SaveRefusal | null {
  if (!isRecord(candidate)) return 'invalid';
  if (facetSizes(own(candidate, 'filters')).some((n) => n > FACET_VALUE_LIMIT)) return 'too-big';
  const view = cleanView(candidate);
  // A value the cleaner drops means the saved view would mean something else: refuse it whole.
  if (!view || valueCount(view.filters) !== valueCount(candidate.filters)) return 'invalid';
  if (o.saved.some((v) => v.id === view.id || contentKey(v) === contentKey(view))) {
    return 'duplicate';
  }
  if (o.saved.length >= SAVED_VIEW_LIMIT) return 'too-many';
  return null;
}

/**
 * Add a view, newest first. A duplicate, an over-cap save or an invalid view is refused whole:
 * the same object comes back.
 *
 * @param o - The org's views.
 * @param v - The view to add.
 */
export function applySave(o: OriginViews, v: SavedView): OriginViews {
  if (saveRefusalOf(o, v) !== null) return o;
  const view = cleanView(v) as SavedView;
  return { ...o, saved: [view, ...o.saved] };
}

/**
 * Forget one view.
 *
 * @param o - The org's views.
 * @param id - Which view.
 * @returns The same object when `id` is not saved, so a no-op does not repaint.
 */
export function applyRemove(o: OriginViews, id: string): OriginViews {
  const saved = o.saved.filter((v) => v.id !== id);
  return saved.length === o.saved.length ? o : { ...o, saved };
}

/**
 * Record the view last used on a surface, replacing the one before. Only enums are kept; ids
 * and anything else on `l` are dropped.
 *
 * @param o - The org's views.
 * @param s - The surface.
 * @param l - What was used.
 */
export function applyLastUsed(o: OriginViews, s: ViewSurface, l: LastUsed): OriginViews {
  if (!isMember(SURFACES, s)) return o;
  const clean = cleanLastUsed(l);
  if (!clean) return o;
  return { ...o, lastUsed: { ...o.lastUsed, [s]: clean } };
}

/**
 * Drop last-used records older than {@link LAST_USED_TTL_MS}, and any stamped more than a day
 * ahead of `now`, which no clock of ours wrote.
 *
 * @param o - The org's views.
 * @param now - Epoch millis.
 * @returns The same object when nothing expired.
 */
export function pruneLastUsed(o: OriginViews, now: number): OriginViews {
  const kept: OriginViews['lastUsed'] = {};
  let dropped = false;
  for (const surface of SURFACES) {
    const entry = o.lastUsed[surface];
    if (!entry) continue;
    if (now - entry.at > LAST_USED_TTL_MS || entry.at - now > 86_400_000) dropped = true;
    else kept[surface] = entry;
  }
  return dropped ? { ...o, lastUsed: kept } : o;
}

function pruneFile(file: ActivityViewsFile, now: number): ActivityViewsFile {
  const origins: Record<string, OriginViews> = {};
  for (const origin of Object.keys(file.origins)) {
    origins[origin] = pruneLastUsed(file.origins[origin], now);
  }
  return { version: 1, origins };
}

// ---------------------------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------------------------

/** Why the file cannot hold this org: an origin {@link normalizeFile} would drop on the next read. */
function originRefusal(file: ActivityViewsFile, origin: string): 'invalid' | 'origin-limit' | null {
  if (origin.length > ORIGIN_MAX) return 'invalid';
  if (hasOwn(file.origins, origin)) return null;
  return Object.keys(file.origins).length >= ORIGIN_LIMIT ? 'origin-limit' : null;
}

/** Writes queue here: a read-modify-write that overlapped another would lose one of them. */
let queue: Promise<unknown> = Promise.resolve();

function serially<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

/** The result of attempting to save. */
export interface SaveOutcome {
  /** The org's views after the attempt; unchanged when refused. */
  views: OriginViews;
  saved: SavedView | null;
  refused: SaveRefusal | null;
}

/** `chrome.storage.local`-backed saved views. Prefer the {@link savedViewStore} singleton. */
class SavedViewStore {
  private async readFile(): Promise<ActivityViewsFile> {
    try {
      const stored = await chrome.storage.local.get(ACTIVITY_VIEWS_STORAGE_KEY);
      return pruneFile(normalizeFile(stored?.[ACTIVITY_VIEWS_STORAGE_KEY]), Date.now());
    } catch {
      log.error('Failed to read saved views', { code: 'activity_views_read_failed' });
      return { version: 1, origins: {} };
    }
  }

  private async writeFile(file: ActivityViewsFile): Promise<void> {
    try {
      await chrome.storage.local.set({ [ACTIVITY_VIEWS_STORAGE_KEY]: file });
    } catch {
      log.error('Failed to write saved views', { code: 'activity_views_write_failed' });
    }
  }

  /**
   * Apply `mutate` to one org's views and persist. Updates run one at a time, so two that
   * overlap both land. An org the file cannot hold ({@link originRefusal}) is refused on write,
   * with a code, rather than written and dropped by the next read.
   */
  private update<T>(
    origin: string | null | undefined,
    mutate: (o: OriginViews) => { views: OriginViews; result: T },
    fallback: T,
    refused: (code: 'invalid' | 'origin-limit') => T = () => fallback,
  ): Promise<T> {
    if (!origin || FORBIDDEN_KEYS.has(origin)) return Promise.resolve(fallback);
    return serially(async () => {
      const file = await this.readFile();
      const code = originRefusal(file, origin);
      if (code) {
        log.warn('Refused to file views under this org', {
          code: `activity_views_${code.replace('-', '_')}`,
        });
        return refused(code);
      }
      const { views, result } = mutate(this.select(file, origin));
      await this.writeFile({ ...file, origins: { ...file.origins, [origin]: views } });
      return result;
    });
  }

  /**
   * Read one org's views.
   *
   * @param origin - Okta org origin; a blank one reads nothing.
   */
  async read(origin: string | null | undefined): Promise<OriginViews> {
    return this.select(await this.readFile(), origin);
  }

  /**
   * Save a view.
   *
   * @param origin - Okta org origin.
   * @param view - The view; refused whole if it breaks a cap, a pattern or duplicates one.
   */
  async save(origin: string | null | undefined, view: SavedView): Promise<SaveOutcome> {
    const noOrigin: SaveOutcome = { views: EMPTY_ORIGIN_VIEWS, saved: null, refused: 'no-origin' };
    return this.update(
      origin,
      (o) => {
        const refused = saveRefusalOf(o, view);
        if (refused) {
          log.warn('Refused to save a view', {
            code: `activity_view_${refused.replace('-', '_')}`,
          });
          return { views: o, result: { views: o, saved: null, refused } };
        }
        const next = applySave(o, view);
        return { views: next, result: { views: next, saved: next.saved[0], refused: null } };
      },
      noOrigin,
      (code) => ({ views: EMPTY_ORIGIN_VIEWS, saved: null, refused: code }),
    );
  }

  /**
   * Forget one view.
   *
   * @param origin - Okta org origin.
   * @param id - Which view.
   */
  async remove(origin: string | null | undefined, id: string): Promise<OriginViews> {
    return this.update(
      origin,
      (o) => {
        const next = applyRemove(o, id);
        return { views: next, result: next };
      },
      EMPTY_ORIGIN_VIEWS,
    );
  }

  /**
   * Remember the view last used on a surface.
   *
   * @param origin - Okta org origin.
   * @param surface - The surface.
   * @param lastUsed - What was used.
   */
  async setLastUsed(
    origin: string | null | undefined,
    surface: ViewSurface,
    lastUsed: LastUsed,
  ): Promise<OriginViews> {
    return this.update(
      origin,
      (o) => {
        const next = applyLastUsed(o, surface, lastUsed);
        return { views: next, result: next };
      },
      EMPTY_ORIGIN_VIEWS,
    );
  }

  /**
   * Drop everything saved for one org.
   *
   * @param origin - Okta org origin to forget.
   */
  clearOrigin(origin: string): Promise<void> {
    return serially(async () => {
      const file = await this.readFile();
      if (!hasOwn(file.origins, origin)) return;
      const origins = { ...file.origins };
      delete origins[origin];
      await this.writeFile({ ...file, origins });
      log.info('Cleared saved views for one origin', { code: 'activity_views_cleared' });
    });
  }

  /**
   * Subscribe to writes from any surface, including another panel instance.
   *
   * @param listener - Called with the normalized file whenever the key changes.
   * @returns An unsubscribe function.
   */
  subscribe(listener: (file: ActivityViewsFile) => void): () => void {
    const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local' || !(ACTIVITY_VIEWS_STORAGE_KEY in changes)) return;
      listener(pruneFile(normalizeFile(changes[ACTIVITY_VIEWS_STORAGE_KEY]?.newValue), Date.now()));
    };
    chrome.storage.onChanged.addListener(handler);
    return () => chrome.storage.onChanged.removeListener(handler);
  }

  /**
   * One org's views out of a file. The only read path: no other code indexes `file.origins`.
   *
   * @param file - The file from {@link SavedViewStore.subscribe} or storage.
   * @param origin - Okta org origin.
   * @returns That org's views; empty for a blank or unknown origin.
   */
  select(file: ActivityViewsFile, origin: string | null | undefined): OriginViews {
    if (!origin || !hasOwn(file.origins, origin)) return EMPTY_ORIGIN_VIEWS;
    return file.origins[origin];
  }
}

/** Shared singleton. */
export const savedViewStore = new SavedViewStore();
