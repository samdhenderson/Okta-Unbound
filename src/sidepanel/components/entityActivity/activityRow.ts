/**
 * @module sidepanel/components/entityActivity/activityRow
 * @description What a list row says about an event, decided from typed fields: its rank, the
 * sentence it shows, where it came from and its time. Pure.
 *
 * @see docs/activity.md
 */
import { formatMonthDay, formatTime } from '../../../shared/utils/dateFormat';
import { localDayKey, type ActivityItem } from '../../activity/activityItems';
import type { Sentence } from '../../activity/activitySentences';
import { didNotLand } from '../../activity/outcome';

/** How loudly a row speaks: Refused first, then Notable, then the rest, then routine. */
export type RowRank = 'refused' | 'notable' | 'standard' | 'routine';

/** The word a row's rank gives a screen reader first, so rank never rests on paint alone. */
export const RANK_PREFIX: Record<RowRank, string> = {
  refused: 'Refused. ',
  notable: 'Notable. ',
  standard: '',
  routine: '',
};

/**
 * Rank an event.
 *
 * @param item - The event.
 */
export function rowRank(item: ActivityItem): RowRank {
  if (item.outcomeClass === 'refused') return 'refused';
  if (item.tier === 1 && !didNotLand(item.outcomeClass)) return 'notable';
  return item.tier === 3 ? 'routine' : 'standard';
}

/**
 * The sentence a row shows: what was attempted when the event was refused and a template says
 * so, else what happened.
 *
 * @param item - The event.
 */
export function rowSentence(item: ActivityItem): Sentence {
  return item.outcomeClass === 'refused' && item.attempt ? item.attempt : item.sentence;
}

/** Where an event came from, as line two prints it. */
export interface RowSource {
  text: string;
  /** The log had no city or address. */
  absent: boolean;
}

/**
 * The city, else the address; nothing for a background job, which has no client.
 *
 * @param item - The event.
 */
export function rowSource(item: ActivityItem): RowSource | null {
  if (item.event.transaction?.type === 'JOB') return null;
  const city = item.event.client?.geographicalContext?.city;
  if (city) return { text: city, absent: false };
  const ip = item.event.client?.ipAddress;
  if (ip) return { text: ip, absent: false };
  return { text: 'Not logged', absent: true };
}

/** The raw event type, only when no template stated the event and the sentence is not it. */
export function rowRawType(item: ActivityItem, sentenceText: string): string | null {
  return item.raw && sentenceText !== item.eventType ? item.eventType : null;
}

/** A row's time column: `09:02`, or `09:02–09:05` with `from Dec 2` when it crosses midnight. */
export interface RowTime {
  text: string;
  from: string | null;
}

/**
 * Time of one event or of a fold's span.
 *
 * @param items - The events, newest first.
 */
export function rowTime(items: readonly ActivityItem[]): RowTime {
  const newest = items[0].published;
  const oldest = items[items.length - 1].published;
  const a = formatTime(newest);
  const b = formatTime(oldest);
  const crosses = localDayKey(newest) !== localDayKey(oldest);
  return {
    text: a === b ? a : `${b}–${a}`,
    from: crosses ? `from ${formatMonthDay(oldest)}` : null,
  };
}
