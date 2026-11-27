/**
 * Unit tests for shaping System Log events into the Activity pane's items:
 * classification, sentences (including unnamed actors and targets), outcome
 * handling, grouping by day, and per-kind counts.
 */
import { describe, it, expect } from 'vitest';
import type { SystemLogEvent } from '../../../../shared/schemas/okta';
import {
  activityKindOf,
  activitySentence,
  countByKind,
  groupByDay,
  toActivityItems,
} from './appActivity';

function event(over: Partial<SystemLogEvent> & Pick<SystemLogEvent, 'eventType'>): SystemLogEvent {
  return {
    uuid: `uuid-${over.eventType}-${over.published ?? 'x'}`,
    published: '2026-11-03T15:00:00.000Z',
    actor: { id: '00uFAKEadmin', type: 'User', displayName: 'Ada Admin' },
    ...over,
  } as SystemLogEvent;
}

describe('activityKindOf', () => {
  it.each([
    ['application.user_membership.add', 'assignments'],
    ['application.user_membership.remove', 'assignments'],
    ['group.application_assignment.add', 'assignments'],
    ['application.lifecycle.activate', 'status'],
    ['application.lifecycle.deactivate', 'status'],
    ['application.lifecycle.create', 'status'],
    ['application.lifecycle.delete', 'status'],
    ['application.lifecycle.update', 'settings'],
    ['application.policy.sign_on.update', 'settings'],
    ['application.provision.user.push', 'other'],
  ])('%s is %s', (eventType, kind) => {
    expect(activityKindOf(eventType)).toBe(kind);
  });
});

describe('activitySentence', () => {
  it('names the actor and the person assigned', () => {
    expect(
      activitySentence(
        event({
          eventType: 'application.user_membership.add',
          target: [
            { id: '0oaFAKE1', type: 'AppInstance', displayName: 'Acme CRM' },
            { id: '00uFAKE1', type: 'User', displayName: 'Pat Person' },
          ],
        }),
      ),
    ).toBe('Ada Admin assigned the app to Pat Person');
  });

  it('names the group for a group assignment', () => {
    expect(
      activitySentence(
        event({
          eventType: 'group.application_assignment.remove',
          target: [{ id: '00gFAKE1', type: 'UserGroup', displayName: 'Sales' }],
        }),
      ),
    ).toBe('Ada Admin removed the group Sales from the app');
  });

  it('falls back to alternateId, then says the event does not name them', () => {
    expect(
      activitySentence(
        event({
          eventType: 'application.user_membership.remove',
          actor: { id: '00uFAKE2', type: 'User', alternateId: 'admin@example.com' },
          target: [],
        }),
      ),
    ).toBe('admin@example.com removed a person the event does not name from the app');
    expect(
      activitySentence(event({ eventType: 'application.lifecycle.activate', actor: null })),
    ).toBe('An unnamed actor activated the app');
  });

  it("falls back to Okta's display message, then the event type", () => {
    expect(
      activitySentence(
        event({ eventType: 'application.provision.user.push', displayMessage: 'Push user to app' }),
      ),
    ).toBe('Ada Admin: Push user to app');
    expect(activitySentence(event({ eventType: 'application.provision.user.push' }))).toBe(
      'Ada Admin: application.provision.user.push',
    );
  });
});

describe('toActivityItems', () => {
  it('keeps order and states only a non-success outcome', () => {
    const items = toActivityItems([
      event({
        uuid: 'a',
        eventType: 'application.lifecycle.update',
        outcome: { result: 'SUCCESS' },
      }),
      event({
        uuid: 'b',
        eventType: 'application.lifecycle.update',
        outcome: { result: 'FAILURE' },
      }),
      event({ uuid: 'c', eventType: 'application.lifecycle.update' }),
    ]);
    expect(items.map((item) => [item.id, item.kind, item.outcome])).toEqual([
      ['a', 'settings', null],
      ['b', 'settings', 'FAILURE'],
      ['c', 'settings', null],
    ]);
  });
});

describe('groupByDay', () => {
  it('groups consecutive items by local day, newest first', () => {
    // Built from local-time components so the test holds in any time zone.
    const local = (d: number, h: number) => new Date(2026, 10, d, h).toISOString();
    const items = toActivityItems([
      event({ uuid: '1', eventType: 'application.lifecycle.update', published: local(4, 18) }),
      event({ uuid: '2', eventType: 'application.lifecycle.update', published: local(4, 1) }),
      event({ uuid: '3', eventType: 'application.lifecycle.update', published: local(2, 23) }),
    ]);
    const days = groupByDay(items);
    expect(days.map((day) => [day.key, day.items.map((item) => item.id)])).toEqual([
      ['2026-11-04', ['1', '2']],
      ['2026-11-02', ['3']],
    ]);
  });

  it('keeps an unparseable date as its own day rather than dropping it', () => {
    const items = toActivityItems([
      event({ uuid: 'x', eventType: 'application.lifecycle.update', published: 'garbled' }),
    ]);
    expect(groupByDay(items)).toEqual([{ key: 'garbled', items }]);
  });
});

describe('countByKind', () => {
  it('counts every kind, zero included', () => {
    const items = toActivityItems([
      event({ uuid: '1', eventType: 'application.user_membership.add' }),
      event({ uuid: '2', eventType: 'group.application_assignment.add' }),
      event({ uuid: '3', eventType: 'application.lifecycle.update' }),
    ]);
    expect(countByKind(items)).toEqual({ assignments: 2, settings: 1, status: 0, other: 0 });
  });
});
