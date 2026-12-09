/**
 * Unit tests for Activity text search: what the haystack holds, case, trim, and that it is built once.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems, type ActivityItem } from './activityItems';
import { matchesSearch, searchHaystack } from './activitySearch';
import { ALEX, JORDAN, SLACK_APP, fakeEvent } from './digest/digest.fixtures';

const build = (raw: Record<string, unknown>): ActivityItem =>
  toActivityItems(
    [
      fakeEvent({
        published: '2026-12-03T10:00:00.000Z',
        eventType: 'user.session.start',
        actor: JORDAN,
        target: [ALEX, SLACK_APP],
        outcome: { result: 'FAILURE', reason: 'VERIFICATION_ERROR' },
        client: {
          ipAddress: '203.0.113.5',
          geographicalContext: { city: 'Lisbon', country: 'Portugal' },
        },
        ...raw,
      }),
    ],
    { viewpoint: 'actor' },
  )[0];

describe('matchesSearch', () => {
  const it1 = build({});

  it.each([
    ['sentence text', 'slack'],
    ['actor name', 'jordan lee'],
    ['actor login', 'jordan.lee@example'],
    ['target name', 'alex rivera'],
    ['target login', 'alex.rivera@example.com'],
    ['target id', '00ufakealex'],
    ['app label', 'slack'],
    ['event type', 'user.session.start'],
    ['ip', '203.0.113'],
    ['city', 'lisbon'],
    ['country', 'portug'],
    ['outcome reason', 'verification_error'],
  ])('matches on %s', (_label, query) => {
    expect(matchesSearch(it1, query)).toBe(true);
  });

  it('is case-insensitive and trims', () => {
    expect(matchesSearch(it1, '  JORDAN LEE  ')).toBe(true);
    expect(matchesSearch(it1, 'ALEX.RIVERA')).toBe(true);
  });

  it('matches everything for an empty or blank query, and nothing for a miss', () => {
    expect(matchesSearch(it1, '')).toBe(true);
    expect(matchesSearch(it1, '   ')).toBe(true);
    expect(matchesSearch(it1, 'nobody-here')).toBe(false);
  });

  it('does not match text that only appears in fields it was not read from', () => {
    expect(matchesSearch(it1, 'chrome')).toBe(false);
  });

  it('never throws on an item with no actor, target or client, and never matches "unknown"', () => {
    const bare = build({
      actor: undefined,
      target: undefined,
      client: undefined,
      outcome: undefined,
    });
    expect(() => searchHaystack(bare)).not.toThrow();
    for (const q of ['unknown', 'undefined', 'null', 'n/a']) {
      expect(matchesSearch(bare, q)).toBe(false);
    }
    expect(matchesSearch(bare, 'user.session.start')).toBe(true);
  });
});

describe('searchHaystack', () => {
  it('is lower-cased and built once per item', () => {
    const item = build({});
    const first = searchHaystack(item);
    expect(first).toBe(first.toLowerCase());
    // Change what it was built from: a rebuild would show it.
    const mutated = Object.assign(item, { eventType: 'changed.after.the.fact' });
    expect(searchHaystack(mutated)).toBe(first);
    expect(matchesSearch(mutated, 'changed.after')).toBe(false);
  });
});
