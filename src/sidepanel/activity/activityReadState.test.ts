/**
 * Unit tests for what a walk establishes: the first page's lessons about the
 * org's filter, where a category was applied, which events it keeps, and how
 * far back the read reaches.
 */
import { describe, it, expect } from 'vitest';
import { activityReadAttempts } from './activityReadPlan';
import { categoryRead, firstPageLessons, inCategory, readFromOf } from './activityReadState';
import { fakeEvent, passportCheck } from './digest/digest.fixtures';

const SIGNINS = { by: 'user-signins', id: '00uFAKE1' } as const;
const WINDOW = { since: '2026-11-26T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const rungs = activityReadAttempts(SIGNINS, { requestUri: true }, 'account');

describe('firstPageLessons', () => {
  const signIn = fakeEvent({
    published: '2026-12-03T10:00:00.000Z',
    eventType: 'user.session.start',
  });

  it('learns "rejected" only from an answer to the read without the clause', () => {
    expect(firstPageLessons(rungs[1], [])).toEqual({ requestUri: 'rejected', leftOut: null });
  });

  it('learns "accepted" from events with no org token traffic, and nothing from none', () => {
    expect(firstPageLessons(rungs[0], [signIn])).toEqual({
      requestUri: 'accepted',
      leftOut: 'background',
    });
    expect(firstPageLessons(rungs[0], [])).toEqual({ requestUri: null, leftOut: 'background' });
  });

  it('learns "ignored" when org token traffic came back anyway', () => {
    expect(firstPageLessons(rungs[0], passportCheck('2026-12-03T10:00:00.000Z'))).toEqual({
      requestUri: 'ignored',
      leftOut: null,
    });
  });
});

describe('categoryRead', () => {
  it('is Okta’s when the rung that answered carried the kind, and the panel’s otherwise', () => {
    expect(categoryRead('account', rungs[0])).toEqual({ kind: 'account', at: 'okta' });
    expect(categoryRead('account', rungs[3])).toEqual({
      kind: 'account',
      at: 'panel',
      reason: 'refused',
    });
    const other = activityReadAttempts(SIGNINS, null, 'other')[0];
    expect(categoryRead('other', other)).toEqual({
      kind: 'other',
      at: 'panel',
      reason: 'no-clause',
    });
    expect(categoryRead(null, rungs[0])).toBeNull();
  });
});

describe('inCategory and readFromOf', () => {
  const lock = fakeEvent({ published: '2026-12-03T10:00:00.000Z', eventType: 'user.account.lock' });
  const add = fakeEvent({
    published: '2026-12-02T10:00:00.000Z',
    eventType: 'group.user_membership.add',
  });

  it('keeps only the kind, and every event with none', () => {
    expect(inCategory([lock, add], 'account')).toEqual([lock]);
    expect(inCategory([lock, add], null)).toEqual([lock, add]);
  });

  it('reaches the window’s start once nothing older remains, else the oldest event of any kind', () => {
    expect(readFromOf(WINDOW, [lock, add], null)).toBe(WINDOW.since);
    expect(readFromOf(WINDOW, [lock, add], '/api/v1/logs?after=FAKE')).toBe(add.published);
    expect(readFromOf(WINDOW, [], '/api/v1/logs?after=FAKE')).toBe(WINDOW.until);
  });
});
