/**
 * @module sidepanel/components/home/orgFigures
 * @description Turns org-snapshot reads into the findings the Home tab's
 * snapshot card lists, and decides which of their numbers may be shown at all.
 *
 * `count === 0` is ambiguous: it means the org has no rows, the snapshot has not
 * been read yet, *and* the IndexedDB read failed (`countCollection` returns `0`
 * on failure). So a figure is a number only when its collection's last walk
 * finished; every other case is a state with its own copy — `reading`,
 * `partial` (the count, marked as a floor), or `unavailable`. `unavailableNote`
 * names a permissions problem only for 401/403; any other status could be
 * transient.
 *
 * React-free and pure, so the rules can be tested without rendering.
 */
import { pluralize, singularOf, type NounForms } from '../../../shared/utils/plural';
import type { IconType } from '../shared/Icon';
import type { ListViewRequest, ListViewTab } from '../../listViewRequest';

/** What is known about one figure. See the table in the module header. */
export type OrgFigureStatus = 'reading' | 'ok' | 'partial' | 'unavailable';

/** The subset of a snapshot read this module needs. */
export interface FigureSource {
  /** `true` until the first IndexedDB read for the current org resolves. */
  isReading: boolean;
  /** Whether the last walk for this collection finished. */
  complete: boolean;
  /** Epoch millis of the last completed full walk, or `null` when never. */
  lastFullWalkAt: number | null;
  /** How many rows are stored. */
  count: number;
  /** Message from the last failed sync, or `null`. */
  error?: string | null;
  /**
   * HTTP status of the last failed sync (`WalkOutcome.status`), or nullish when
   * there was no failure or it carried no status. Only 401/403 change the copy
   * `unavailableNote` shows.
   */
  status?: number | null;
}

/** One rendered figure. */
export interface OrgFigure {
  /** Stable key, for React and for tests. */
  key: string;
  /** Card title. */
  label: string;
  /** Glyph from the shared registry. */
  icon: IconType;
  /** See {@link OrgFigureStatus}. */
  status: OrgFigureStatus;
  /** The count — `null` unless the status is `ok` or `partial`. Never `0` as a stand-in for "unknown". */
  value: number | null;
  /** A line under the value, when the status needs one. */
  note?: string;
}

/**
 * Classify one collection.
 *
 * @param source - What the snapshot read reports.
 * @returns Which of the four states this figure is in.
 */
export function figureStatus(source: FigureSource): OrgFigureStatus {
  if (source.isReading) return 'reading';
  if (source.complete && source.lastFullWalkAt !== null) return 'ok';
  // Rows with no finished walk behind them are a floor, not a total. With no
  // rows either, nothing has ever been read and there is no number to caveat.
  return source.count > 0 ? 'partial' : 'unavailable';
}

/** `true` only for 401/403 — no other status is evidence of a permissions problem. */
function isPermissionDenied(status: number | null | undefined): boolean {
  return status === 401 || status === 403;
}

/** The sentence shown instead of a number, for a figure that has none. */
function unavailableNote(
  label: string,
  error: string | null | undefined,
  status?: number | null,
): string {
  if (isPermissionDenied(status)) {
    return `You are not allowed to read ${label.toLowerCase()}.`;
  }
  return error
    ? `The last read of ${label.toLowerCase()} did not finish.`
    : `${label} have not been read yet.`;
}

/**
 * Build one figure from one collection.
 *
 * @param key - Stable key.
 * @param label - Card title, also used in the failure sentence.
 * @param icon - Glyph.
 * @param source - What the snapshot read reports.
 * @param count - The figure's number, which is not always `source.count` — a
 * finding counts a subset of the collection it reads.
 * @returns The figure descriptor.
 */
export function buildFigure(
  key: string,
  label: string,
  icon: IconType,
  source: FigureSource,
  count = source.count,
): OrgFigure {
  const status = figureStatus(source);
  return {
    key,
    label,
    icon,
    status,
    value: status === 'ok' || status === 'partial' ? count : null,
    note:
      status === 'partial'
        ? 'At least — the last read did not finish.'
        : status === 'unavailable'
          ? unavailableNote(label, source.error, source.status)
          : undefined,
  };
}

/**
 * A collection, paired with the plural noun the card calls it by. The noun is
 * stated rather than lowercased from a title because it appears inside
 * sentences — *of 214 groups*, *Needs group rules, which have not been read*.
 */
export interface NamedSource {
  /** The snapshot read. */
  source: FigureSource;
  /** Plural, lowercase: `groups`, `applications`, `group rules`. */
  noun: string;
  /**
   * The singular, for the one sentence that takes a count — *of 1 application*.
   * Derived from {@link NamedSource.noun} when absent; state it only for a noun
   * derivation would mangle.
   */
  singular?: string;
}

/**
 * One finding: an actionable count, and the filtered list it opens. A finding
 * with no `value` renders as text rather than as a control.
 */
export interface OrgSubCount {
  /** Stable key, for React and for tests. */
  key: string;
  /**
   * The finding, as a sentence — *Groups with no members*, not *empty*. A
   * fragment only parses beside its number; a sentence still reads when the
   * number is an em dash.
   */
  label: string;
  /**
   * The glyph that leads the row, from the shared registry. Same 20px glyph and
   * 12px gap as `WorkingSetRow`, so the rows above the card and the findings on
   * it read as one column.
   */
  icon: IconType;
  /** See {@link subCountStatus}. */
  status: OrgFigureStatus;
  /** The count, or `null` when nothing behind it can support one. */
  value: number | null;
  /**
   * The line under the finding: what the count is out of when there is one
   * (`of 214 groups`), and why there is not when there is not.
   */
  note?: string;
  /** The filtered list this finding opens. */
  request: ListViewRequest;
}

/** One collection: its total, the tab it opens, and the findings drawn from it. */
export interface OrgBox extends OrgFigure {
  /** The tab the total opens, unfiltered. */
  tab: ListViewTab;
  /** Plural, lowercase — how the totals caption names this collection. */
  noun: string;
  /** The findings drawn from it. May be empty. */
  subCounts: OrgSubCount[];
}

/**
 * Classify a count from the collections behind it: **a positive reading
 * survives an unfinished walk; a negative one does not.**
 *
 * `counted` and `floors` contribute rows, so an unfinished walk degrades the
 * count to a floor. `gates` exclude rows, so an unfinished walk there produces
 * a wrong number with no honest label — any gate that is not `ok` suppresses
 * the count entirely.
 *
 * @param counted - The collection the rows are counted from.
 * @param gates - Collections consulted to exclude rows. Usually empty.
 * @param floors - Further collections read positively. Usually empty.
 * @returns The count's status.
 */
export function subCountStatus(
  counted: FigureSource,
  gates: FigureSource[],
  floors: FigureSource[] = [],
): OrgFigureStatus {
  const positives = [counted, ...floors].map(figureStatus);
  const negatives = gates.map(figureStatus);
  if ([...positives, ...negatives].some((status) => status === 'reading')) return 'reading';
  if (negatives.some((status) => status !== 'ok')) return 'unavailable';
  if (positives.some((status) => status === 'unavailable')) return 'unavailable';
  return positives.some((status) => status === 'partial') ? 'partial' : 'ok';
}

/** What a count resolved to, and the line that explains it. */
export interface CountResolution {
  /** See {@link subCountStatus}. */
  status: OrgFigureStatus;
  /** The number, or `null` when nothing behind it can support one. */
  value: number | null;
  /** What the number is out of when there is one, and why there is not when there is not. */
  note?: string;
}

/** The collections behind one count, and the number they produced. */
export interface CountInput {
  /** The collection the rows are counted from. */
  counted: NamedSource;
  /** Collections consulted to *exclude* rows, held to a stricter bar. Usually empty. */
  gates?: NamedSource[];
  /** Further collections read positively. Usually empty. */
  floors?: NamedSource[];
  /** The number, used only when the status supports one. */
  count: number;
}

/** Both forms of a named collection's noun, deriving the singular when unstated. */
function nounForms(named: NamedSource): NounForms {
  return { one: named.singular ?? singularOf(named.noun), other: named.noun };
}

/**
 * The line under a count: what the number is out of, or why there is none. The
 * unavailable branch names the specific collection that is missing.
 */
function countNote(
  status: OrgFigureStatus,
  counted: NamedSource,
  gates: NamedSource[],
  floors: NamedSource[],
): string | undefined {
  if (status === 'reading') return undefined;
  // The only branch whose noun follows a count, and so the only one that
  // pluralises; the others speak about the collection and stay plural.
  if (status === 'ok') return `of ${pluralize(counted.source.count, nounForms(counted))}`;
  if (status === 'partial') {
    // Name the collection that actually fell short, which with a floor in play
    // is not always the one being counted.
    const short = [counted, ...floors].find((source) => figureStatus(source.source) !== 'ok');
    return `At least — the last read of ${(short ?? counted).noun} did not finish.`;
  }

  const blocking = [...gates, ...floors].find((source) => figureStatus(source.source) !== 'ok');
  return blocking
    ? `Needs ${blocking.noun}, which have not been read.`
    : `${counted.noun[0].toUpperCase()}${counted.noun.slice(1)} have not been read yet.`;
}

/**
 * Resolve one count against the collections behind it — the shared core of a
 * finding on the org card and a report row.
 *
 * @param input - See {@link CountInput}.
 * @returns See {@link CountResolution}.
 */
export function resolveCount({
  counted,
  gates = [],
  floors = [],
  count,
}: CountInput): CountResolution {
  const status = subCountStatus(
    counted.source,
    gates.map((gate) => gate.source),
    floors.map((floor) => floor.source),
  );
  const hasValue = status === 'ok' || status === 'partial';
  return {
    status,
    value: hasValue ? count : null,
    note: countNote(status, counted, gates, floors),
  };
}

/** Everything one finding row needs to be built. */
export interface SubCountInput extends CountInput {
  /** Stable key. */
  key: string;
  /** The finding, as a sentence. */
  label: string;
  /** The glyph that leads the row. See {@link OrgSubCount.icon}. */
  icon: IconType;
  /** The filtered list this finding opens. */
  request: ListViewRequest;
}

/**
 * Build one finding row.
 *
 * @param input - See {@link SubCountInput}.
 * @returns The finding descriptor.
 */
export function buildSubCount({
  key,
  label,
  icon,
  request,
  ...counts
}: SubCountInput): OrgSubCount {
  return { key, label, icon, ...resolveCount(counts), request };
}

/**
 * Attach a tab, a noun and findings to a collection's total.
 *
 * @param figure - The total, from {@link buildFigure}.
 * @param tab - The tab the total opens.
 * @param noun - Plural, lowercase.
 * @param subCounts - The findings drawn from this collection.
 * @returns The box descriptor.
 */
export function buildBox(
  figure: OrgFigure,
  tab: ListViewTab,
  noun: string,
  subCounts: OrgSubCount[],
): OrgBox {
  return { ...figure, tab, noun, subCounts };
}

/**
 * The oldest finished walk across the collections the card shows. Oldest, not
 * newest: one stamp stands for every figure on the card.
 *
 * @param sources - The collections the card is showing.
 * @returns Epoch millis, or `null` when any of them has never finished a walk.
 */
export function oldestWalkAt(sources: FigureSource[]): number | null {
  const stamps = sources.map((source) => source.lastFullWalkAt);
  if (stamps.some((stamp) => stamp === null)) return null;
  return Math.min(...(stamps as number[]));
}
