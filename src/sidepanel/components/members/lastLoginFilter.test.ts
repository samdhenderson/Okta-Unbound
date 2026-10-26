import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OktaUser } from '../../../shared/types';
import {
  LAST_LOGIN_WINDOWS,
  type LastLoginFilter,
  decodeLastLoginFilter,
  encodeLastLoginFilter,
  lastLoginCaption,
  lastLoginCutoff,
  lastLoginFilterLabel,
  matchesLastLogin,
} from './lastLoginFilter';

/** A member whose only interesting field is `lastLogin`; `undefined` omits the key. */
function member(lastLogin: string | null | undefined): OktaUser {
  return {
    id: '00uFAKE00000000001',
    status: 'ACTIVE',
    profile: {
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'user@example.com',
      login: 'user@example.com',
    },
    ...(lastLogin === undefined ? {} : { lastLogin }),
  };
}

const iso = (ms: number) => new Date(ms).toISOString();

describe('lastLoginCutoff', () => {
  const NOW = Date.UTC(2026, 4, 15, 9, 30, 0); // 15 May 2026, 09:30 UTC

  it.each([
    ['1m', Date.UTC(2026, 3, 15, 9, 30, 0)],
    ['2m', Date.UTC(2026, 2, 15, 9, 30, 0)],
    ['3m', Date.UTC(2026, 1, 15, 9, 30, 0)],
    ['6m', Date.UTC(2025, 10, 15, 9, 30, 0)],
    ['1y', Date.UTC(2025, 4, 15, 9, 30, 0)],
    ['2y', Date.UTC(2024, 4, 15, 9, 30, 0)],
  ] as const)('subtracts calendar months for %s', (window, expected) => {
    expect(lastLoginCutoff(window, NOW)).toBe(expected);
  });

  it('clamps a month-end day to the shorter target month', () => {
    // 31 March minus one month has no 31 February; it lands on the 28th.
    expect(lastLoginCutoff('1m', Date.UTC(2026, 2, 31))).toBe(Date.UTC(2026, 1, 28));
    // In a leap year it is the 29th.
    expect(lastLoginCutoff('1m', Date.UTC(2024, 2, 31))).toBe(Date.UTC(2024, 1, 29));
    // 29 Feb 2024 minus a year is 28 Feb 2023.
    expect(lastLoginCutoff('1y', Date.UTC(2024, 1, 29))).toBe(Date.UTC(2023, 1, 28));
  });

  it('crosses a year boundary', () => {
    expect(lastLoginCutoff('3m', Date.UTC(2026, 0, 10))).toBe(Date.UTC(2025, 9, 10));
  });
});

describe('matchesLastLogin', () => {
  const NOW = Date.UTC(2026, 4, 15, 9, 30, 0);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(LAST_LOGIN_WINDOWS)('treats the %s cutoff instant as inside the window', (window) => {
    const cutoff = lastLoginCutoff(window, Date.now());
    const atCutoff = member(iso(cutoff));
    const justBefore = member(iso(cutoff - 1));

    expect(matchesLastLogin(atCutoff, { mode: 'within', window }, Date.now())).toBe(true);
    expect(matchesLastLogin(atCutoff, { mode: 'notWithin', window }, Date.now())).toBe(false);
    expect(matchesLastLogin(justBefore, { mode: 'within', window }, Date.now())).toBe(false);
    expect(matchesLastLogin(justBefore, { mode: 'notWithin', window }, Date.now())).toBe(true);
  });

  it('puts a member who never signed in in "notWithin" and "never", never in "within"', () => {
    const never = member(null);
    expect(matchesLastLogin(never, { mode: 'within', window: '2y' }, NOW)).toBe(false);
    expect(matchesLastLogin(never, { mode: 'notWithin', window: '1m' }, NOW)).toBe(true);
    expect(matchesLastLogin(never, { mode: 'never' }, NOW)).toBe(true);
  });

  it('keeps a dated sign-in out of "never"', () => {
    expect(matchesLastLogin(member(iso(NOW - 1000)), { mode: 'never' }, NOW)).toBe(false);
  });

  it('matches no bucket when lastLogin did not load or cannot be parsed', () => {
    const filters: LastLoginFilter[] = [
      { mode: 'within', window: '3m' },
      { mode: 'notWithin', window: '3m' },
      { mode: 'never' },
    ];
    for (const filter of filters) {
      expect(matchesLastLogin(member(undefined), filter, NOW)).toBe(false);
      expect(matchesLastLogin(member('not a date'), filter, NOW)).toBe(false);
    }
  });
});

describe('encode / decode', () => {
  it('round-trips every filter', () => {
    const all: LastLoginFilter[] = [
      { mode: 'never' },
      ...LAST_LOGIN_WINDOWS.flatMap((window) => [
        { mode: 'within' as const, window },
        { mode: 'notWithin' as const, window },
      ]),
    ];
    for (const filter of all) {
      expect(decodeLastLoginFilter(encodeLastLoginFilter(filter))).toEqual(filter);
    }
  });

  it.each(['', 'within', 'within:', 'within:5w', 'since:3m', 'within:3m:x', 'Never'])(
    'rejects %j',
    (value) => {
      expect(decodeLastLoginFilter(value)).toBeNull();
    },
  );
});

describe('lastLoginFilterLabel', () => {
  it('spells out the mode and window for the chip', () => {
    expect(lastLoginFilterLabel({ mode: 'within', window: '3m' })).toBe(
      'Signed in within 3 months',
    );
    expect(lastLoginFilterLabel({ mode: 'notWithin', window: '1y' })).toBe(
      'Not signed in within 1 year',
    );
    expect(lastLoginFilterLabel({ mode: 'never' })).toBe('Never signed in');
  });
});

describe('lastLoginCaption', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 4, 15, 9, 30, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('states a dated sign-in relative to now', () => {
    expect(lastLoginCaption(member(iso(Date.now() - 95 * 86_400_000)))).toBe(
      'Last login 3 months ago',
    );
  });

  it('says "Never signed in" for null, and nothing for an absent field', () => {
    expect(lastLoginCaption(member(null))).toBe('Never signed in');
    expect(lastLoginCaption(member(undefined))).toBeNull();
  });
});
