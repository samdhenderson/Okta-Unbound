/**
 * Unit tests for the change folds: import jobs, Okta's profile syncs, same-day
 * repeats, precedence, order, and what is worth a look.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems, storyHeadline, type ActivityEntry } from '../activityItems';
import { sentenceText } from '../activitySentences';
import { changeAttention, entryAttention, toChangeEntries } from './changes';
import { ALEX, fakeEvent, JORDAN } from './digest.fixtures';

const SYSTEM = { id: '0oaFAKEsystem', type: 'SystemPrincipal', displayName: 'Okta System' };
const SLACK = { id: '0oaFAKEslack', type: 'AppInstance', alternateId: 'Slack' };

const items = (events: Parameters<typeof fakeEvent>[0][]) =>
  toActivityItems(events.map(fakeEvent), { viewpoint: 'user', subjectId: ALEX.id });

const story = (entry: ActivityEntry) => entry as Extract<ActivityEntry, { type: 'story' }>;

describe('toChangeEntries', () => {
  it('folds a JOB transaction as one import job', () => {
    const job = { id: 'txFAKE-job', type: 'JOB' };
    const entries = toChangeEntries(
      items([
        {
          published: '2026-12-03T10:02:00.000Z',
          eventType: 'user.account.update_profile',
          actor: SYSTEM,
          transaction: job,
          target: [ALEX],
          debugContext: { debugData: { changedAttributes: 'department,title' } },
        },
        {
          published: '2026-12-03T10:02:00.000Z',
          eventType: 'group.user_membership.add',
          actor: SYSTEM,
          transaction: job,
          target: [ALEX, { id: '00gFAKE1', type: 'UserGroup', displayName: 'Finance – AP' }],
        },
      ]),
    );
    expect(entries).toHaveLength(1);
    expect(story(entries[0]).basis).toBe('import');
    expect(sentenceText(storyHeadline(story(entries[0]), 'user'))).toBe(
      '2 changes in one import job',
    );
    expect(sentenceText(story(entries[0]).items[0].sentence)).toBe(
      'Profile updated: department, title',
    );
  });

  it("folds Okta's own profile updates on one day into one sync line", () => {
    const update = (published: string, tx: string) => ({
      published,
      eventType: 'user.account.update_profile',
      actor: SYSTEM,
      transaction: { id: tx, type: 'WEB' },
      target: [ALEX],
    });
    const entries = toChangeEntries(
      items([
        update('2026-12-03T15:42:00.000Z', 'tx1'),
        update('2026-12-03T09:15:00.000Z', 'tx2'),
        update('2026-12-03T08:00:00.000Z', 'tx3'),
      ]),
    );
    expect(entries).toHaveLength(1);
    expect(sentenceText(storyHeadline(story(entries[0]), 'user'))).toBe(
      'Profile refreshed by Okta ×3',
    );
  });

  it('folds three same-day repeats with one outcome, and keeps a different outcome apart', () => {
    const push = (published: string, tx: string, result: string) => ({
      published,
      eventType: 'application.provision.user.push_profile',
      actor: SYSTEM,
      transaction: { id: tx },
      outcome: { result, reason: result === 'FAILURE' ? 'E0000047' : undefined },
      target: [ALEX, SLACK],
    });
    const entries = toChangeEntries(
      items([
        push('2026-12-02T11:00:00.000Z', 'a', 'FAILURE'),
        push('2026-12-02T10:50:00.000Z', 'b', 'SUCCESS'),
        push('2026-12-02T10:40:00.000Z', 'c', 'FAILURE'),
        push('2026-12-02T10:15:00.000Z', 'd', 'FAILURE'),
      ]),
    );
    expect(entries.map((entry) => entry.type)).toEqual(['story', 'event']);
    expect(story(entries[0])).toMatchObject({ basis: 'repeat' });
    expect(story(entries[0]).items).toHaveLength(3);
  });

  it('lets a request fold take its events before a repeat could', () => {
    const add = (published: string, tx: string) => ({
      published,
      eventType: 'group.user_membership.add',
      actor: JORDAN,
      transaction: { id: tx },
      target: [ALEX],
    });
    const entries = toChangeEntries(
      items([
        add('2026-12-01T16:05:03.000Z', 'tx1'),
        add('2026-12-01T16:05:02.000Z', 'tx1'),
        add('2026-12-01T16:05:01.000Z', 'tx2'),
      ]),
    );
    expect(entries.map((entry) => (entry.type === 'story' ? entry.basis : 'event'))).toEqual([
      'request',
      'event',
    ]);
  });
});

describe('what is worth a look', () => {
  it('marks a role grant, a factor reset and a change that did not land', () => {
    const [grant, reset, failed, plain] = items([
      { published: '4', eventType: 'user.account.privilege.grant', actor: JORDAN },
      { published: '3', eventType: 'user.mfa.factor.reset_all', actor: JORDAN },
      {
        published: '2',
        eventType: 'application.provision.user.push_profile',
        outcome: { result: 'FAILURE' },
      },
      { published: '1', eventType: 'group.user_membership.add', actor: JORDAN },
    ]);
    expect(changeAttention(grant)).toEqual(['role-granted']);
    expect(changeAttention(reset)).toEqual(['factors-reset']);
    expect(changeAttention(failed)).toEqual(['change-failed']);
    expect(entryAttention({ type: 'event', item: plain })).toEqual([]);
  });
});

describe('a refusal, whichever word Okta used', () => {
  const refusedAdd = (published: string, result: string) => ({
    published,
    eventType: 'group.user_membership.add',
    actor: JORDAN,
    outcome: { result, reason: 'Insufficient permissions' },
    target: [ALEX, { id: '00gFAKE1', type: 'UserGroup', displayName: 'Finance – AP' }],
  });

  it('folds DENY and FAILURE bursts of one type, actor and reason together', () => {
    const entries = toChangeEntries(
      items([
        refusedAdd('2026-12-03T10:03:00.000Z', 'DENY'),
        refusedAdd('2026-12-03T10:02:00.000Z', 'FAILURE'),
        refusedAdd('2026-12-03T10:01:00.000Z', 'DENY'),
      ]),
    );
    expect(entries).toHaveLength(1);
    expect(story(entries[0]).basis).toBe('repeat');
  });

  it('does not fold a refusal with a success', () => {
    const entries = toChangeEntries(
      items([
        refusedAdd('2026-12-03T10:03:00.000Z', 'DENY'),
        { ...refusedAdd('2026-12-03T10:02:00.000Z', 'SUCCESS'), outcome: { result: 'SUCCESS' } },
        refusedAdd('2026-12-03T10:01:00.000Z', 'DENY'),
      ]),
    );
    expect(entries).toHaveLength(3);
  });

  it('marks a denied change as one that did not land', () => {
    const [denied] = items([refusedAdd('2026-12-03T10:03:00.000Z', 'DENY')]);
    expect(changeAttention(denied)).toEqual(['change-failed']);
  });
});
