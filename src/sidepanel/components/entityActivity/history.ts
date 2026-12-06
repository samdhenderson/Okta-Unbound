/**
 * @module sidepanel/components/entityActivity/history
 * @description What an Activity history list is made of, as facts: rows naming
 * a person, group, app or rule, the pills that sort them, and, on a list read
 * around a moment, the two columns marking each row then and today.
 *
 * @remarks
 * - Each picture builds its rows in a pure module beside it (`about/aboutHistory`,
 *   `doneBy/doneByHistory`, …); `HistoryList` and `HistoryRow` draw any of them.
 *
 * @see docs/activity.md
 */
import type { EntityType } from '../../contexts/NavigationContext';
import type { BadgeVariant } from '../shared';

/** What a row's column shows for one moment: held, not held, or changed by it. */
export type HistoryMark = 'held' | 'not-held' | 'added' | 'removed';

/** The column glyphs, for the eye; a screen reader hears the row's sentence. */
export const HISTORY_GLYPH: Readonly<Record<HistoryMark, string>> = {
  held: '●',
  'not-held': '○',
  added: '○→●',
  removed: '●→○',
};

/** The *then* column: wide enough for a weekday and a date on one line, and a time on the next. */
export const HISTORY_THEN_COLUMN = 'w-16 shrink-0 text-center leading-tight';
/** The *today* column. */
export const HISTORY_TODAY_COLUMN = 'w-12 shrink-0 text-center leading-tight';

/** A word leading a row's secondary line: *Removed here*. Never a row tone. */
export interface HistoryBadge {
  words: string;
  variant: BadgeVariant;
}

/** One row of a history list. */
export interface HistoryRowFacts {
  /** The entity's id: what the name opens, and what a tick puts in the selection. */
  id: string;
  /** Its name as the events read it; `null` when they named none (never its id in its place). */
  name: string | null;
  /**
   * What a `null` name reads as, and why, when the name comes from somewhere
   * other than the events (a rule's name, from the org snapshot). Defaults to
   * *Name not logged*.
   */
  unnamed?: { label: string; reason: string };
  /**
   * What the name opens, when not the list's own kind (a cause that is a rule
   * or a person); `null` when it opens nothing (a class of actor, Okta itself).
   */
  type?: EntityType | null;
  /** The pill it answers to. */
  bucket: string;
  /** Then and today, on a list read around a moment. */
  marks?: { then: HistoryMark; today: boolean };
  /** A word leading the secondary line. */
  badge?: HistoryBadge;
  /** The secondary line: one fact from the events read. */
  detail: string;
  /** The row's state in one sentence, for a screen reader, where glyphs carry it for the eye. */
  sentence?: string;
}

/** One filter pill: the bucket it shows and its words. */
export interface HistoryPill {
  bucket: string;
  words: string;
  /**
   * Offered whenever a row holds it, however short the list: the pills that
   * carry a moment's own change, so *Removed here* is always one press away.
   */
  always?: boolean;
}

/** The words a list's columns and their key use. */
export interface HistoryColumns {
  /** The *then* column's head, two lines: the day (`Thu, Dec 3`) and the time. */
  then: readonly [string, string];
  /** What each glyph stands for: *a member*, *not a member*, *removed here*, *added here*. */
  key: Readonly<Record<HistoryMark, string>>;
}

/**
 * A count with its noun: `1 group`, `12 groups`.
 *
 * @param n - The count.
 * @param noun - Singular and plural.
 */
export const counted = (n: number, [one, many]: readonly [string, string]): string =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;
