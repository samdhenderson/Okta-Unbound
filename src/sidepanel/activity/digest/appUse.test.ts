/**
 * Unit tests for app use: sign-ins folded by person, and set against who the
 * app is assigned to.
 */
import { describe, it, expect } from 'vitest';
import { hasVsUses, toAppUse } from './appUse';
import { ALEX, fakeEvent, JORDAN, SLACK_APP } from './digest.fixtures';

const SAM = { id: '00uFAKEsam', type: 'User', displayName: 'Sam Okafor' };
const RIO = { id: '00uFAKErio', type: 'User', displayName: 'Rio Tanaka' };

const sso = (published: string, actor: object, result = 'SUCCESS', reason?: string) =>
  fakeEvent({
    published,
    eventType: 'user.authentication.sso',
    actor,
    outcome: { result, ...(reason ? { reason } : {}) },
    target: [SLACK_APP],
  });

const uses = toAppUse([
  sso('2026-12-03T10:00:00.000Z', ALEX),
  sso('2026-12-02T10:00:00.000Z', ALEX),
  sso('2026-12-02T09:00:00.000Z', RIO, 'FAILURE', 'User not assigned to app'),
  sso('2026-12-01T09:00:00.000Z', SAM),
]);

describe('appUse', () => {
  it('folds sign-ins by person, newest first', () => {
    expect(uses.map((use) => [use.person.name, use.opened, use.refused])).toEqual([
      ['Alex Rivera', 2, 0],
      ['Rio Tanaka', 0, 1],
      ['Sam Okafor', 1, 0],
    ]);
    expect(uses[1].lastRefused?.reason).toBe('User not assigned to app');
  });

  it('sets who has it against who used it', () => {
    const split = hasVsUses(uses, [
      { id: ALEX.id, name: 'alex.rivera@example.com', scope: 'USER' },
      { id: JORDAN.id, name: 'jordan.lee@example.com', scope: 'GROUP' },
    ]);
    expect(split.using.map((use) => use.person.name)).toEqual(['Alex Rivera']);
    expect(split.notSeen.map((assignee) => assignee.name)).toEqual(['jordan.lee@example.com']);
    expect(split.openedNotAssigned.map((use) => use.person.name)).toEqual(['Sam Okafor']);
    expect(split.refusedNotAssigned.map((use) => use.person.name)).toEqual(['Rio Tanaka']);
  });
});
