/**
 * @module shared/utils/dateFormat
 * @description The single source of date formatting for the panel.
 *
 * @remarks
 * - Output uses the runtime locale (`toLocaleDateString(undefined, …)`), so it varies by
 *   user locale.
 * - Dates carry their **weekday** ("Mon, Mar 5, 2026") so a reader does not need a calendar.
 *   The weekday comes from `Intl` (`weekday: 'short'`), so the locale decides its words and
 *   its place in the string. {@link formatMonthDay}, {@link formatHour} and {@link formatTime}
 *   carry none.
 * - The `format*` functions return `'Never'` for falsy input and the stringified input if
 *   parsing throws.
 */

import { pluralNoun } from './plural';

/** Accepted date inputs: a `Date`, an epoch-ms number, an ISO/parseable string, or nullish. */
export type DateInput = Date | number | string | null | undefined;

/**
 * Human-friendly absolute date with time and weekday, e.g.
 * "Thu, Mar 5, 2026, 02:30 PM".
 *
 * @param date - A `Date`, epoch-ms number, ISO/parseable date string, or nullish.
 * @returns The localized date-time string; `'Never'` for nullish input, or the
 *   stringified raw input if `Date` construction throws.
 */
export function formatDate(date: DateInput): string {
  if (!date) return 'Never';
  try {
    return new Date(date).toLocaleDateString(undefined, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(date);
  }
}

/**
 * Date-only variant with weekday, e.g. "Thu, Mar 5, 2026" (no time). Used where
 * a compact date is preferred over the full timestamp.
 *
 * @param date - A `Date`, epoch-ms number, ISO/parseable date string, or nullish.
 * @returns The localized date string; `'Never'`/the stringified raw input on the
 *   same conditions as {@link formatDate}.
 */
export function formatDateShort(date: DateInput): string {
  if (!date) return 'Never';
  try {
    return new Date(date).toLocaleDateString(undefined, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return String(date);
  }
}

/**
 * A day without its year, e.g. "Thu, Mar 5", for a day inside a bounded window
 * whose year is already on screen (an Activity list's day heading, a filter
 * chip, an axis tick).
 *
 * @param date - A `Date`, epoch-ms number, ISO/parseable date string, or nullish.
 * @returns The localized day; `'Never'`/the stringified raw input on the same
 *   conditions as {@link formatDate}.
 */
export function formatDay(date: DateInput): string {
  if (!date) return 'Never';
  try {
    return new Date(date).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return String(date);
  }
}

/**
 * A moment inside a bounded window, e.g. "Thu, Mar 5, 02:30 PM": weekday, day
 * and time, no year. For the Activity instrument's playhead, its peek line and
 * its readouts, where the window (at most the System Log's 90 days) is stated
 * beside it.
 *
 * @param date - A `Date`, epoch-ms number, ISO/parseable date string, or nullish.
 * @returns The localized moment; `'Never'`/the stringified raw input on the same
 *   conditions as {@link formatDate}.
 */
export function formatMoment(date: DateInput): string {
  if (!date) return 'Never';
  try {
    return new Date(date).toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(date);
  }
}

/**
 * The exact instant an event happened, in the reader's zone, e.g.
 * "Thu, Dec 3, 2026, 08:14:02 GMT": weekday, year, seconds and the zone's short name. For
 * a record's own timestamp, where the second and the zone are the fact.
 *
 * @param date - A `Date`, epoch-ms number, ISO/parseable date string, or nullish.
 * @returns The localized instant; `'Never'` for nullish input, or the stringified raw input
 *   when it does not parse.
 */
export function formatInstant(date: DateInput): string {
  if (!date) return 'Never';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return String(date);
  return parsed.toLocaleString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'short',
  });
}

/**
 * A month and day with no weekday, e.g. "Mar 5". Use it only where the weekday is
 * fixed by construction (a weekly gridline always falls on a Monday) and the
 * room is a gridline's.
 *
 * @param date - A `Date`, epoch-ms number, ISO/parseable date string, or nullish.
 * @returns The localized month and day; `'Never'`/the stringified raw input on
 *   the same conditions as {@link formatDate}.
 */
export function formatMonthDay(date: DateInput): string {
  if (!date) return 'Never';
  try {
    return new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return String(date);
  }
}

/**
 * An hour of the clock, e.g. "9 AM", for an hourly gridline, where the day is
 * stated by the axis around it.
 *
 * @param date - A `Date`, epoch-ms number, ISO/parseable date string, or nullish.
 * @returns The localized hour; `'Never'`/the stringified raw input on the same
 *   conditions as {@link formatDate}.
 */
export function formatHour(date: DateInput): string {
  if (!date) return 'Never';
  try {
    return new Date(date).toLocaleTimeString(undefined, { hour: 'numeric' });
  } catch {
    return String(date);
  }
}

/**
 * A weekday and the day of the month, e.g. "Thu 5": the narrowest day label,
 * for a gridline on a week-long axis at 360px.
 *
 * @param date - A `Date`, epoch-ms number, ISO/parseable date string, or nullish.
 * @returns `"<weekday> <day>"` in the locale's weekday words; `'Never'`/the
 *   stringified raw input on the same conditions as {@link formatDate}.
 */
export function formatWeekdayDate(date: DateInput): string {
  if (!date) return 'Never';
  try {
    const at = new Date(date);
    if (Number.isNaN(at.getTime())) return String(date);
    // `Fri 27` whatever order the locale gives weekday and day in.
    return `${at.toLocaleDateString(undefined, { weekday: 'short' })} ${at.getDate()}`;
  } catch {
    return String(date);
  }
}

/**
 * Time of day only, e.g. "02:30 PM", for a moment within the current session,
 * where the date is understood and a relative bucket ("today") says nothing.
 *
 * @param date - A `Date`, epoch-ms number, ISO/parseable date string, or nullish.
 * @returns The localized time string; `'Never'`/the stringified raw input on the
 *   same conditions as {@link formatDate}.
 */
export function formatTime(date: DateInput): string {
  if (!date) return 'Never';
  try {
    return new Date(date).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  } catch {
    return String(date);
  }
}

/**
 * One bucket of relative time, correctly pluralised. Every bucket below the day
 * one divides down to a floor, so each can produce a count of exactly one (7–13
 * days is one week; 30–59 days is one month).
 */
function agoLabel(count: number, unit: string): string {
  return `${count} ${pluralNoun(count, unit)} ago`;
}

/**
 * Coarse relative time from now, bucketed by days/weeks/months/years.
 *
 * Buckets: `'today'`, `'yesterday'`, then `N days ago`, `N weeks ago`,
 * `N months ago`, `N years ago`.
 *
 * @param dateString - An ISO/parseable date string, or nullish.
 * @returns The relative-time label, or `null` for nullish/unparseable input.
 *
 * @example
 * getRelativeTime(new Date(Date.now() - 3 * 864e5).toISOString()); // => '3 days ago'
 */
export function getRelativeTime(dateString: string | null | undefined): string | null {
  if (!dateString) return null;
  try {
    const diffMs = Date.now() - new Date(dateString).getTime();
    if (Number.isNaN(diffMs)) return null;
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return 'today';
    if (diffDays === 1) return 'yesterday';
    if (diffDays < 7) return agoLabel(diffDays, 'day');
    if (diffDays < 30) return agoLabel(Math.floor(diffDays / 7), 'week');
    if (diffDays < 365) return agoLabel(Math.floor(diffDays / 30), 'month');
    return agoLabel(Math.floor(diffDays / 365), 'year');
  } catch {
    return null;
  }
}
