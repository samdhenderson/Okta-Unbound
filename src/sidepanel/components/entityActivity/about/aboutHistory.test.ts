/**
 * Unit tests for an About history list's rows: the marks then and today, the
 * one fact each row states, its sentence, and the list's order.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems } from '../../../activity/activityItems';
import { accessChanges, type AccessChange } from '../../../activity/digest/rewind';
import type { AroundEntry } from '../../../activity/digest/around';
import { ALEX, fakeEvent, JORDAN } from '../../../activity/digest/digest.fixtures';
import {
  aboutColumns,
  aboutPills,
  APP_WORDS,
  GROUP_WORDS,
  historyRow,
  historyRows,
} from './aboutHistory';

const PAYROLL = { id: '00gFAKEpayroll', type: 'UserGroup', displayName: 'Payroll' };
const SLACK = { id: '0oaFAKEslack', type: 'AppInstance', alternateId: 'Slack' };
const [removal, unassign] = accessChanges(
  toActivityItems(
    [
      fakeEvent({
        published: '2026-12-03T10:00:00.000Z',
        eventType: 'group.user_membership.remove',
        actor: JORDAN,
        target: [ALEX, PAYROLL],
      }),
      fakeEvent({
        published: '2026-12-02T10:00:00.000Z',
        eventType: 'application.user_membership.remove',
        actor: JORDAN,
        target: [ALEX, SLACK],
      }),
    ],
    { viewpoint: 'user', subjectId: ALEX.id },
  ),
);
const NO_RULES = new Map<string, string>();
const READ_FROM = Date.parse('2026-11-01T00:00:00.000Z');

const entry = (over: Partial<AroundEntry> & { name: string }): AroundEntry => ({
  subject: { id: `id-${over.name}`, name: over.name },
  before: false,
  after: false,
  today: false,
  here: null,
  inside: [],
  earlier: null,
  later: null,
  ...over,
});

describe('historyRow', () => {
  it('states a removal made here with who made it, and the change in its sentence', () => {
    const row = historyRow(
      entry({
        name: 'Payroll',
        before: true,
        here: removal as AccessChange,
        inside: [removal as AccessChange],
      }),
      GROUP_WORDS,
      NO_RULES,
      READ_FROM,
    );
    expect(row).toMatchObject({
      bucket: 'removed-here',
      marks: { then: 'removed', today: false },
      badge: { words: 'Removed here', variant: 'warning' },
    });
    expect(row.detail).toMatch(/^by .+, \d/);
    expect(row.sentence).toBe('A member until this change, removed here; not a member today.');
  });

  it('states a later change in the app words', () => {
    const row = historyRow(
      entry({ name: 'Slack', before: true, after: true, later: unassign as AccessChange }),
      APP_WORDS,
      NO_RULES,
      READ_FROM,
    );
    expect(row).toMatchObject({ bucket: 'removed-later', marks: { then: 'held', today: false } });
    expect(row.badge).toBeUndefined();
    expect(row.detail).toMatch(/^Unassigned later: \w{3}, .+ by /);
    expect(row.sentence).toBe('Assigned at this moment; not assigned today.');
  });

  it('states a change made and changed back here, in neither here bucket', () => {
    const readd = {
      ...(removal as AccessChange),
      change: 'added' as const,
      at: removal.at + 60_000,
    };
    const row = historyRow(
      entry({
        name: 'Payroll',
        before: true,
        after: true,
        inside: [readd, removal as AccessChange],
      }),
      GROUP_WORDS,
      NO_RULES,
      READ_FROM,
    );
    expect(row).toMatchObject({
      bucket: 'back',
      marks: { then: 'held' },
      badge: { words: 'Changed back here' },
    });
    expect(row.detail).toMatch(/^Removed \d.+ by .+, then added \d.+ by /);
    expect(row.sentence).toBe(
      'A member before and after this change, changed and changed back here; not a member today.',
    );
  });

  it('names the oldest moment read when no change was read', () => {
    const row = historyRow(
      entry({ name: 'Everyone', before: true, after: true, today: true }),
      GROUP_WORDS,
      NO_RULES,
      READ_FROM,
    );
    expect(row.bucket).toBe('held');
    expect(row.detail).toMatch(/^No change read since \w{3}, /);
  });
});

describe('aboutPills and aboutColumns', () => {
  it('offers the here pills on any list, in the app words for apps', () => {
    const pills = aboutPills(APP_WORDS);
    expect(pills.filter((pill) => pill.always).map((pill) => pill.words)).toEqual([
      'Unassigned here',
      'Assigned here',
      'Changed back here',
    ]);
    expect(pills.map((pill) => pill.bucket)).toEqual([
      'removed-here',
      'added-here',
      'back',
      'held',
      'removed-later',
      'added-later',
    ]);
  });

  it('heads the then column with the month and the weekday, and keys every glyph', () => {
    const columns = aboutColumns(GROUP_WORDS, Date.parse('2026-12-03T12:00:00.000Z'));
    expect(columns.then[0]).toMatch(/^\w{3}, \w{3} \d{1,2}$/);
    expect(columns.key).toEqual({
      held: 'a member',
      'not-held': 'not a member',
      removed: 'removed here',
      added: 'added here',
    });
  });
});

describe('historyRows', () => {
  it('orders removed here, added here, held then, removed later, added later; by name', () => {
    const rows = historyRows(
      [
        entry({ name: 'Zed', today: true }),
        entry({ name: 'Bee', before: true, after: true }),
        entry({ name: 'Ann', before: true, after: true, today: true }),
        entry({ name: 'Cat', before: true, here: removal as AccessChange }),
        entry({
          name: 'Dot',
          after: true,
          today: true,
          here: { ...(removal as AccessChange), change: 'added' },
        }),
        entry({ name: 'Abe', before: true, after: true, today: true }),
      ],
      GROUP_WORDS,
      NO_RULES,
      READ_FROM,
    );
    expect(rows.map((row) => row.name)).toEqual(['Cat', 'Dot', 'Abe', 'Ann', 'Bee', 'Zed']);
  });
});
