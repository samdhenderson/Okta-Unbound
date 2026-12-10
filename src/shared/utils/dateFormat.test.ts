import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  formatDate,
  formatDateShort,
  formatDay,
  formatInstant,
  formatMoment,
  formatTime,
  formatWeekdayDate,
  getRelativeTime,
} from './dateFormat';

/** The weekday the runtime locale gives a moment, for asserting it is shown. */
const weekdayOf = (at: Date) => at.toLocaleDateString(undefined, { weekday: 'short' });

describe('formatDate', () => {
  it('returns "Never" for empty input', () => {
    expect(formatDate(null)).toBe('Never');
    expect(formatDate(undefined)).toBe('Never');
    expect(formatDate('')).toBe('Never');
  });

  it('formats a valid ISO date to a human string', () => {
    const out = formatDate('2026-03-05T14:30:00Z');
    expect(out).toContain('2026');
    expect(out).toMatch(/Mar/);
  });

  it('names the weekday', () => {
    const at = new Date(2026, 2, 5, 14, 30);
    expect(formatDate(at)).toContain(weekdayOf(at));
  });
});

describe('formatDateShort', () => {
  it('returns "Never" for empty input', () => {
    expect(formatDateShort(null)).toBe('Never');
    expect(formatDateShort(undefined)).toBe('Never');
    expect(formatDateShort('')).toBe('Never');
  });

  it('formats a valid ISO date to a date-only string (no time)', () => {
    const out = formatDateShort('2026-03-05T14:30:00Z');
    expect(out).toContain('2026');
    expect(out).toMatch(/Mar/);
    expect(out).not.toMatch(/:/); // no clock time
  });

  it('names the weekday', () => {
    const at = new Date(2026, 2, 5, 14, 30);
    expect(formatDateShort(at)).toContain(weekdayOf(at));
  });
});

describe('formatDay', () => {
  it('names the weekday and the day, and leaves the year and time out', () => {
    const at = new Date(2026, 2, 5, 14, 30);
    const out = formatDay(at);
    expect(out).toContain(weekdayOf(at));
    expect(out).toMatch(/Mar/);
    expect(out).toMatch(/5/);
    expect(out).not.toMatch(/2026|:/);
    expect(formatDay(null)).toBe('Never');
  });
});

describe('formatMoment', () => {
  it('names the weekday, the day and the time, and leaves the year out', () => {
    const at = new Date(2026, 2, 5, 14, 30);
    const out = formatMoment(at);
    expect(out).toContain(weekdayOf(at));
    expect(out).toMatch(/Mar/);
    expect(out).toMatch(/30/);
    expect(out).not.toMatch(/2026/);
    expect(formatMoment(undefined)).toBe('Never');
  });
});

describe('formatWeekdayDate', () => {
  it('is the weekday and the day of the month', () => {
    const at = new Date(2026, 2, 5, 14, 30);
    expect(formatWeekdayDate(at)).toBe(`${weekdayOf(at)} 5`);
    expect(formatWeekdayDate('not-a-date')).toBe('not-a-date');
  });
});

describe('formatTime', () => {
  it('returns "Never" for empty input', () => {
    expect(formatTime(null)).toBe('Never');
  });

  it('formats a moment as a clock time, with no date', () => {
    const at = new Date(2026, 2, 5, 14, 30);
    const out = formatTime(at.getTime());
    expect(out).toMatch(/30/);
    expect(out).not.toMatch(/2026|Mar/);
  });
});

describe('getRelativeTime', () => {
  afterEach(() => vi.useRealTimers());

  it('returns null for empty input', () => {
    expect(getRelativeTime(null)).toBeNull();
    expect(getRelativeTime(undefined)).toBeNull();
  });

  it('returns null for an unparseable date (NaN guard)', () => {
    // NaN is guarded and returns null, so callers can fall back to a raw date.
    expect(getRelativeTime('not-a-date')).toBeNull();
  });

  it('describes relative distances from a fixed now', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-14T12:00:00Z'));
    expect(getRelativeTime('2026-07-14T09:00:00Z')).toBe('today');
    expect(getRelativeTime('2026-07-13T09:00:00Z')).toBe('yesterday');
    expect(getRelativeTime('2026-07-10T12:00:00Z')).toBe('4 days ago');
    expect(getRelativeTime('2026-06-28T12:00:00Z')).toBe('2 weeks ago');
    expect(getRelativeTime('2026-05-14T12:00:00Z')).toBe('2 months ago');
  });

  it('says one week, not one weeks', () => {
    // Every bucket past `days` floors a division, so each has a reachable band
    // that lands on exactly one: 7 to 13 days, 30 to 59 days, 365 to 729.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-14T12:00:00Z'));
    expect(getRelativeTime('2026-07-05T12:00:00Z')).toBe('1 week ago');
    expect(getRelativeTime('2026-06-04T12:00:00Z')).toBe('1 month ago');
    expect(getRelativeTime('2025-06-14T12:00:00Z')).toBe('1 year ago');
  });
});

describe('formatInstant', () => {
  const at = new Date(2026, 11, 3, 8, 14, 2);

  it('returns "Never" for empty input', () => {
    expect(formatInstant(null)).toBe('Never');
    expect(formatInstant(undefined)).toBe('Never');
    expect(formatInstant('')).toBe('Never');
  });

  it('states the weekday, year, seconds and the zone', () => {
    const out = formatInstant(at);
    const zone = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value;
    expect(out).toContain(weekdayOf(at));
    expect(out).toContain('2026');
    expect(out).toMatch(/0?8:14:02/);
    expect(zone).toBeTruthy();
    expect(out).toContain(zone as string);
  });

  it('does not format a date it cannot read', () => {
    expect(formatInstant('not a date')).toBe('not a date');
  });
});
