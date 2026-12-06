/**
 * @module sidepanel/components/entityActivity/about/aboutHistory
 * @description An About history list's rows, as facts: each group or app around
 * the selected moment, what it was then and today, and the one thing the events
 * read say about it. Pure, so the words are tested without a browser.
 *
 * @remarks
 * - A row states only what the events showed: never why the person had the group, nor
 *   whether a rule would place someone else in it.
 * - *Added by rule* is the add event's attribution, the past fact it is.
 *
 * @see docs/activity.md
 */
import type { AccessChange } from '../../../activity/digest/rewind';
import type { AroundEntry } from '../../../activity/digest/around';
import { formatDay, formatTime } from '../../../../shared/utils/dateFormat';
import { byWhom } from '../byWhom';
import {
  counted,
  type HistoryBadge,
  type HistoryColumns,
  type HistoryMark,
  type HistoryPill,
  type HistoryRowFacts,
} from '../history';

/**
 * Which pill a row answers to, and its place in the list. `removed-here` and
 * `added-here` hold the net change the moment made; `back` holds one the
 * moment changed and changed back, so it is in neither.
 */
export type HistoryBucket =
  'removed-here' | 'added-here' | 'back' | 'held' | 'removed-later' | 'added-later';

/** The words a list uses: groups are added and removed, apps assigned and unassigned. */
export interface HistoryWords {
  added: string;
  removed: string;
  held: string;
  notHeld: string;
}

/** Group words. */
export const GROUP_WORDS: HistoryWords = {
  added: 'added',
  removed: 'removed',
  held: 'a member',
  notHeld: 'not a member',
};

/** App words. */
export const APP_WORDS: HistoryWords = {
  added: 'assigned',
  removed: 'unassigned',
  held: 'assigned',
  notHeld: 'not assigned',
};

const BUCKET_ORDER: Record<HistoryBucket, number> = {
  'removed-here': 0,
  'added-here': 1,
  back: 2,
  held: 3,
  'removed-later': 4,
  'added-later': 5,
};

/**
 * A word with its first letter capitalised, to lead a line.
 *
 * @param text - The word.
 */
export const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** A change as the verb the list uses. */
const verb = (change: AccessChange, words: HistoryWords) =>
  change.change === 'added' ? words.added : words.removed;

/**
 * One row's facts.
 *
 * @param entry - The group or app around the moment.
 * @param words - The list's words.
 * @param ruleNames - Group-rule names by id.
 * @param readFrom - The oldest moment from which every change was read.
 */
export function historyRow(
  entry: AroundEntry,
  words: HistoryWords,
  ruleNames: ReadonlyMap<string, string>,
  readFrom: number,
): HistoryRowFacts & { bucket: HistoryBucket; name: string } {
  const { subject, before, after, today, here, inside, earlier, later } = entry;
  const then: HistoryMark =
    before === after ? (after ? 'held' : 'not-held') : after ? 'added' : 'removed';
  const back = !here && inside.length > 0;
  const bucket: HistoryBucket = here
    ? here.change === 'removed'
      ? 'removed-here'
      : 'added-here'
    : back
      ? 'back'
      : after && today
        ? 'held'
        : after
          ? 'removed-later'
          : 'added-later';
  const told = (change: AccessChange) =>
    `${verb(change, words)} ${formatTime(change.at)} ${byWhom(change.item.attribution, ruleNames)}`;
  const detail = here
    ? `${byWhom(here.item.attribution, ruleNames)}, ${formatTime(here.at)}`
    : back
      ? capitalised([...inside].reverse().map(told).join(', then '))
      : later
        ? `${capitalised(verb(later, words))} later: ${formatDay(later.at)} ${byWhom(later.item.attribution, ruleNames)}`
        : earlier
          ? `${capitalised(verb(earlier, words))} ${formatDay(earlier.at)} ${byWhom(earlier.item.attribution, ruleNames)}`
          : `No change read since ${formatDay(readFrom)}`;
  const nowWords = `${today ? words.held : words.notHeld} today`;
  const sentence = here
    ? `${capitalised(before ? words.held : words.notHeld)} until this change, ${verb(here, words)} here; ${nowWords}.`
    : back
      ? `${capitalised(after ? words.held : words.notHeld)} before and after this change, changed and changed back here; ${nowWords}.`
      : `${capitalised(after ? words.held : words.notHeld)} at this moment; ${nowWords}.`;
  const badge: HistoryBadge | undefined = here
    ? here.change === 'removed'
      ? { words: hereWords(words).removed, variant: 'warning' }
      : { words: hereWords(words).added, variant: 'info' }
    : back
      ? { words: BACK_HERE, variant: 'neutral' }
      : undefined;
  return {
    id: subject.id,
    name: subject.name,
    bucket,
    marks: { then, today },
    badge,
    detail,
    sentence,
  };
}

/** *Changed back here*: changed and changed back inside the moment. */
const BACK_HERE = 'Changed back here';

/** *Removed here* / *Added here*, in the list's words: one word per concept on badge and pill. */
const hereWords = (words: HistoryWords) => ({
  removed: `${capitalised(words.removed)} here`,
  added: `${capitalised(words.added)} here`,
});

/**
 * The list's pills, in its order. The two here pills are always offered while
 * a row holds them: *Removed here* is the new-hire job's one press.
 *
 * @param words - The list's words.
 */
export function aboutPills(words: HistoryWords): HistoryPill[] {
  const here = hereWords(words);
  const pills: Record<HistoryBucket, HistoryPill> = {
    'removed-here': { bucket: 'removed-here', words: here.removed, always: true },
    'added-here': { bucket: 'added-here', words: here.added, always: true },
    back: { bucket: 'back', words: BACK_HERE, always: true },
    held: { bucket: 'held', words: 'Held then' },
    'removed-later': { bucket: 'removed-later', words: `${capitalised(words.removed)} later` },
    'added-later': { bucket: 'added-later', words: `${capitalised(words.added)} later` },
  };
  return (Object.keys(BUCKET_ORDER) as HistoryBucket[]).map((bucket) => pills[bucket]);
}

/**
 * The list's columns: the moment's day and time over the *then* column, and
 * what each glyph means in the list's words.
 *
 * @param words - The list's words.
 * @param moment - The moment, epoch ms.
 */
export function aboutColumns(words: HistoryWords, moment: number): HistoryColumns {
  return {
    then: [formatDay(moment), formatTime(moment)],
    key: {
      held: words.held,
      'not-held': words.notHeld,
      removed: `${words.removed} here`,
      added: `${words.added} here`,
    } satisfies Record<HistoryMark, string>,
  };
}

/**
 * The line under the heading: what the list holds and what the moment changed,
 * `14 groups, 12 removed here`.
 *
 * @param rows - The rows.
 * @param noun - Singular and plural.
 * @param words - The list's words.
 */
export function aboutSummary(
  rows: readonly HistoryRowFacts[],
  noun: readonly [string, string],
  words: HistoryWords,
): string {
  const removed = rows.filter((row) => row.bucket === 'removed-here').length;
  const added = rows.filter((row) => row.bucket === 'added-here').length;
  return [
    counted(rows.length, noun),
    ...(removed > 0 ? [`${removed.toLocaleString()} ${words.removed} here`] : []),
    ...(added > 0 ? [`${added.toLocaleString()} ${words.added} here`] : []),
  ].join(', ');
}

/**
 * Every row, in the list's order: removed here, added here, changed back here,
 * held then, removed later, added later; by name within each.
 *
 * @param entries - The list around the moment.
 * @param words - The list's words.
 * @param ruleNames - Group-rule names by id.
 * @param readFrom - The oldest moment from which every change was read.
 */
export function historyRows(
  entries: readonly AroundEntry[],
  words: HistoryWords,
  ruleNames: ReadonlyMap<string, string>,
  readFrom: number,
): (HistoryRowFacts & { bucket: HistoryBucket; name: string })[] {
  return entries
    .map((entry) => historyRow(entry, words, ruleNames, readFrom))
    .sort(
      (a, b) => BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket] || a.name.localeCompare(b.name),
    );
}
