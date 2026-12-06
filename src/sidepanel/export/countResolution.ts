/**
 * @module sidepanel/export/countResolution
 * @description Whether a count drawn from the org snapshot may be published, and the line
 * that explains it when it may not. Pure and React-free.
 *
 * @remarks
 * - `count === 0` is ambiguous: the org has no rows, or the snapshot has not been read yet,
 *   or the IndexedDB read failed (`countCollection` returns `0` on failure). So a count is
 *   a number only when the collections behind it were walked to the end. Every other case
 *   is a state with its own copy: `reading`, `partial` (the count, marked as a floor), or
 *   `unavailable`.
 * - A positive reading survives an unfinished walk; a negative one does not.
 * - The export engine's org reports resolve every count here, so nothing downstream decides
 *   separately whether a number may be published.
 *
 * @see docs/claims.md
 */
import { pluralize, singularOf, type NounForms } from '../../shared/utils/plural';

/**
 * What is known about one figure: `reading` until the first read resolves, `ok` for a
 * completed walk, `partial` for rows with no finished walk behind them, `unavailable`
 * for no rows and no finished walk.
 */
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
   * there was no failure or it carried no status. Only 401/403 change the copy:
   * an unavailable count then says the read was refused.
   */
  status?: number | null;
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

/**
 * A collection, paired with the plural noun a count's line calls it by. The noun is
 * stated rather than lowercased from a title because it appears inside
 * sentences: *of 214 groups*, *Needs group rules, which have not been read*.
 */
export interface NamedSource {
  /** The snapshot read. */
  source: FigureSource;
  /** Plural, lowercase: `groups`, `applications`, `group rules`. */
  noun: string;
  /**
   * The singular, for the one sentence that takes a count: *of 1 application*.
   * Derived from {@link NamedSource.noun} when absent; state it only for a noun
   * derivation would mangle.
   */
  singular?: string;
}

/**
 * Classify a count from the collections behind it: **a positive reading
 * survives an unfinished walk; a negative one does not.**
 *
 * `counted` and `floors` contribute rows, so an unfinished walk degrades the
 * count to a floor. `gates` exclude rows, so an unfinished walk there produces
 * a wrong number with no honest label; any gate that is not `ok` suppresses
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

  // A refusal is named as one: "not read yet" would send the admin to refresh
  // something a refresh cannot fix.
  const blocking = [...gates, ...floors].find((source) => figureStatus(source.source) !== 'ok');
  if (blocking) {
    return isRefused(blocking.source)
      ? `Needs ${blocking.noun}, which you are not allowed to read.`
      : `Needs ${blocking.noun}, which have not been read.`;
  }
  return isRefused(counted.source)
    ? `You are not allowed to read ${counted.noun}.`
    : `${counted.noun[0].toUpperCase()}${counted.noun.slice(1)} have not been read yet.`;
}

/** Whether the last sync of a collection was refused by Okta (401/403). */
const isRefused = (source: FigureSource): boolean => source.status === 401 || source.status === 403;

/**
 * Resolve one count against the collections behind it. This is the shared core of
 * every report count the export publishes.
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

/**
 * Resolve one report's count against its collections and its own precondition.
 *
 * A report can have a precondition that is not about a collection: the
 * dormant-access report is measured from the last complete group walk, so it
 * is withheld when that anchor is missing or stale, even when every collection
 * read cleanly.
 *
 * @param counts - The collections behind the count, and the count itself.
 * @param suppressed - A failed precondition, stated as the line to show instead
 * of a number; omitted when there is none.
 * @returns The status, the value (`null` when nothing supports one), and the
 * line explaining it.
 */
export function resolveReportCount(counts: CountInput, suppressed?: string): CountResolution {
  const resolved = resolveCount(counts);
  // A failed precondition only ever *downgrades*: it turns a number into an em
  // dash and never renames a failure the collections already reported, whose
  // sentence points at the read the admin can go and fix.
  const blocked =
    suppressed !== undefined && (resolved.status === 'ok' || resolved.status === 'partial');
  return blocked ? { status: 'unavailable', value: null, note: suppressed } : resolved;
}
