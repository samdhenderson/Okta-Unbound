/**
 * @module sidepanel/components/members/lastLoginFilter
 * @description The member explorer's last-login filter: its type, its encoding into a `MemberFilter` value, its chip label, and the predicate that evaluates it.
 *
 * Pure: no React, no I/O, and the clock is a parameter. A filter is one of
 * three things, typed rather than read back from copy:
 *
 * - `within` a window — `lastLogin` is at or after the cutoff;
 * - `notWithin` a window — `lastLogin` is before the cutoff, **or** the member
 *   has never signed in (`lastLogin === null`): someone who never signed in has
 *   not signed in within any window;
 * - `never` — `lastLogin === null`.
 *
 * **Absent is not zero.** A member whose `lastLogin` is `undefined` (the field
 * did not arrive) or unparseable matches no bucket, the same rule the source
 * filter follows: an unevaluable constraint satisfies no one.
 *
 * The cutoff subtracts **calendar** months or years from `now` in UTC, so
 * "3 months" from 15 May is 15 Feb, not 90 days. A day past the end of the
 * target month clamps to its last day (31 Mar minus 1 month is 28 or 29 Feb).
 */
import type { OktaUser } from '../../../shared/types';
import { getRelativeTime } from '../../../shared/utils/dateFormat';

/** The dimension a last-login filter uses in the flat `MemberFilter` set. */
export const LAST_LOGIN_DIMENSION = 'lastLogin';

/** A look-back window, in calendar months (`m`) or years (`y`). */
export type LastLoginWindow = '1m' | '2m' | '3m' | '6m' | '1y' | '2y';

/** Which side of a window a `within`/`notWithin` filter keeps. */
export type LastLoginWindowMode = 'within' | 'notWithin';

/** One last-login constraint. `never` carries no window because it needs none. */
export type LastLoginFilter =
  { mode: LastLoginWindowMode; window: LastLoginWindow } | { mode: 'never' };

/** Every window, shortest first — the order the panel lays its pills out in. */
export const LAST_LOGIN_WINDOWS: readonly LastLoginWindow[] = ['1m', '2m', '3m', '6m', '1y', '2y'];

/** Months each window spans. */
const WINDOW_MONTHS: Record<LastLoginWindow, number> = {
  '1m': 1,
  '2m': 2,
  '3m': 3,
  '6m': 6,
  '1y': 12,
  '2y': 24,
};

/** Short pill text for each window. */
export const WINDOW_SHORT_LABEL: Record<LastLoginWindow, string> = {
  '1m': '1 mo',
  '2m': '2 mo',
  '3m': '3 mo',
  '6m': '6 mo',
  '1y': '1 yr',
  '2y': '2 yr',
};

/** Spelled-out window, for chip labels and accessible names. */
export const WINDOW_LONG_LABEL: Record<LastLoginWindow, string> = {
  '1m': '1 month',
  '2m': '2 months',
  '3m': '3 months',
  '6m': '6 months',
  '1y': '1 year',
  '2y': '2 years',
};

/**
 * Encode a filter as the `value` of a `MemberFilter` in {@link LAST_LOGIN_DIMENSION}.
 *
 * @returns `'never'`, or `'<mode>:<window>'` (`'within:3m'`, `'notWithin:1y'`).
 */
export function encodeLastLoginFilter(filter: LastLoginFilter): string {
  return filter.mode === 'never' ? 'never' : `${filter.mode}:${filter.window}`;
}

/**
 * Decode a `MemberFilter` value back into a filter.
 *
 * @returns The filter, or `null` for any value {@link encodeLastLoginFilter}
 *   could not have produced — which the predicate then treats as matching no one.
 */
export function decodeLastLoginFilter(value: string): LastLoginFilter | null {
  if (value === 'never') return { mode: 'never' };
  const [mode, window, ...rest] = value.split(':');
  if (rest.length > 0) return null;
  if (mode !== 'within' && mode !== 'notWithin') return null;
  if (!(LAST_LOGIN_WINDOWS as readonly string[]).includes(window ?? '')) return null;
  return { mode, window: window as LastLoginWindow };
}

/** The chip label for a filter: `Signed in within 3 months`, `Never signed in`. */
export function lastLoginFilterLabel(filter: LastLoginFilter): string {
  switch (filter.mode) {
    case 'never':
      return 'Never signed in';
    case 'within':
      return `Signed in within ${WINDOW_LONG_LABEL[filter.window]}`;
    case 'notWithin':
      return `Not signed in within ${WINDOW_LONG_LABEL[filter.window]}`;
  }
}

/**
 * The instant a window starts: `now` minus the window's calendar months, in UTC,
 * with the day clamped to the target month's length.
 *
 * @param window - The look-back window.
 * @param now - Epoch milliseconds to count back from.
 * @returns Epoch milliseconds of the cutoff.
 */
export function lastLoginCutoff(window: LastLoginWindow, now: number): number {
  const date = new Date(now);
  const monthIndex = date.getUTCFullYear() * 12 + date.getUTCMonth() - WINDOW_MONTHS[window];
  const year = Math.floor(monthIndex / 12);
  const month = monthIndex - year * 12;
  // Day 0 of the following month is the last day of this one.
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(
    year,
    month,
    Math.min(date.getUTCDate(), daysInMonth),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  );
}

/**
 * Does a member satisfy a last-login filter?
 *
 * @param user - The member.
 * @param filter - The constraint.
 * @param now - Epoch milliseconds the window counts back from.
 * @returns `false` whenever `lastLogin` is `undefined` or unparseable, whatever
 *   the filter — see the module docs.
 */
export function matchesLastLogin(user: OktaUser, filter: LastLoginFilter, now: number): boolean {
  const { lastLogin } = user;
  if (lastLogin === undefined) return false;
  if (lastLogin === null) return filter.mode !== 'within';
  if (filter.mode === 'never') return false;
  const at = Date.parse(lastLogin);
  if (Number.isNaN(at)) return false;
  const cutoff = lastLoginCutoff(filter.window, now);
  return filter.mode === 'within' ? at >= cutoff : at < cutoff;
}

/**
 * The member row's caption for a sign-in.
 *
 * @returns `Last login 3 months ago` for a dated sign-in, `Never signed in` for
 *   `lastLogin === null`, and `null` — render nothing — when the field is absent
 *   or unparseable.
 */
export function lastLoginCaption(user: OktaUser): string | null {
  if (user.lastLogin === null) return 'Never signed in';
  const relative = getRelativeTime(user.lastLogin);
  return relative ? `Last login ${relative}` : null;
}
