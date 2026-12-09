/**
 * @module sidepanel/components/entityActivity/histogramText
 * @description The words Timeline A prints and speaks: a range, its readout line, the span
 * label of an empty window and the table caption. Pure; a count that was not read is absent.
 *
 * @see docs/claims.md
 */
import { formatMonthDay, formatTime } from '../../../shared/utils/dateFormat';
import { perText, type Histogram, type RangeReadout } from '../../activity/activityHistogram';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const weekday = (at: number) => new Date(at).toLocaleDateString(undefined, { weekday: 'short' });
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/**
 * A range as `Tue 02:00 PM–03:00 PM`, or as dates when buckets are a day or longer.
 *
 * @param from - Epoch ms.
 * @param to - Epoch ms, exclusive.
 * @param step - The bucket size, ms.
 */
export function rangeLabel(from: number, to: number, step: number): string {
  if (step >= DAY_MS) {
    const last = to - 1;
    return sameDay(from, last)
      ? `${weekday(from)} ${formatMonthDay(from)}`
      : `${formatMonthDay(from)}–${formatMonthDay(last)}`;
  }
  const head = `${weekday(from)} ${formatTime(from)}`;
  return sameDay(from, to - 1)
    ? `${head}–${formatTime(to)}`
    : `${head}–${weekday(to - 1)} ${formatTime(to)}`;
}

/** A span's length as `30 days` or `24 hours`. */
export function spanLabel(ms: number): string {
  const days = Math.round(ms / DAY_MS);
  if (ms >= 2 * DAY_MS) return `${days} days`;
  const hours = Math.round(ms / HOUR_MS);
  if (hours >= 2) return `${hours} hours`;
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return minutes >= 60 ? '1 hour' : `${minutes} min`;
}

/** The short form of {@link spanLabel} for the zoom crumb: `30 d`, `24 h`, `15 min`. */
export function spanCrumb(ms: number): string {
  if (ms >= 2 * DAY_MS) return `${Math.round(ms / DAY_MS)} d`;
  if (ms >= 2 * HOUR_MS) return `${Math.round(ms / HOUR_MS)} h`;
  return spanLabel(ms).replace(' hour', ' h');
}

/** The y label: `40 per hour`, or `per hour` while no complete bucket holds an event. */
export function yLabel(h: Histogram): string {
  const per = perText(h.size);
  return h.max === null ? per : `${h.max.toLocaleString()} ${per}`;
}

/**
 * The readout of a range. On screen: `Tue 02:00 PM–03:00 PM · 42 · 3 refused · 1 notable`.
 * Spoken: the same with `events`. A count of a range that touches the unread part is not
 * given, and a zero refused or notable count is left out.
 *
 * @param read - The range's counts.
 * @param step - The bucket size, ms.
 * @param spoken - For `aria-valuetext`.
 */
export function readoutText(read: RangeReadout, step: number, spoken = false): string {
  const parts = [rangeLabel(read.from, read.to, step)];
  if (read.events === null) parts.push('Not read');
  else if (read.events === 0) parts.push('none');
  else
    parts.push(
      spoken
        ? `${read.events.toLocaleString()} ${read.events === 1 ? 'event' : 'events'}`
        : read.events.toLocaleString(),
    );
  if (read.refused) parts.push(`${read.refused.toLocaleString()} refused`);
  if (read.tier1) parts.push(`${read.tier1.toLocaleString()} notable`);
  return parts.join(spoken ? ', ' : ' · ');
}
