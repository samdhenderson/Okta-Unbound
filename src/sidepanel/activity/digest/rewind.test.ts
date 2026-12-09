/**
 * Unit tests for access rewind: replaying today's groups and apps backwards
 * through the changes read, and withholding what cannot be proven.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems } from '../activityItems';
import { accessAt, accessChanges, type AccessNow } from './rewind';
import { ALEX, fakeEvent, JORDAN } from './digest.fixtures';

const FINANCE = { id: '00gFAKEfinance', type: 'UserGroup', displayName: 'Finance – AP' };
const SALES = { id: '00gFAKEsales', type: 'UserGroup', displayName: 'Sales – West' };
const EVERYONE = { id: '00gFAKEeveryone', name: 'Everyone' };
const NETSUITE = { id: '0oaFAKEnetsuite', type: 'AppInstance', alternateId: 'NetSuite' };

const change = (published: string, eventType: string, target: object, result = 'SUCCESS') =>
  fakeEvent({ published, eventType, actor: JORDAN, outcome: { result }, target: [ALEX, target] });

const items = toActivityItems(
  [
    change('2026-12-03T10:02:00.000Z', 'group.user_membership.add', FINANCE),
    change('2026-12-03T10:02:00.000Z', 'application.user_membership.add', NETSUITE),
    change('2026-12-01T09:00:00.000Z', 'group.user_membership.add', SALES, 'FAILURE'),
    change('2026-11-30T14:20:00.000Z', 'group.user_membership.remove', SALES),
  ],
  { viewpoint: 'user', subjectId: ALEX.id },
);
const changes = accessChanges(items);

const NOW: AccessNow = {
  groups: [EVERYONE, { id: FINANCE.id, name: 'Finance – AP' }],
  apps: [{ id: NETSUITE.id, name: 'NetSuite' }],
  grantsByGroup: { [FINANCE.id]: [{ id: '0oaFAKEnetsuite', name: 'NetSuite' }] },
};
const READ_FROM = Date.parse('2026-11-27T00:00:00.000Z');
const t = (iso: string) => Date.parse(iso);

const summary = (list: ReturnType<typeof accessAt>['groups']) =>
  list.known
    ? list.entries.map((e) => `${e.subject.name}:${e.then ? 'then' : '-'}/${e.now ? 'now' : '-'}`)
    : list.reason;

describe('accessChanges', () => {
  it('keeps the changes that landed, newest first, named from the event', () => {
    expect(changes.map((c) => [c.list, c.change, c.subject.name])).toEqual([
      ['groups', 'added', 'Finance – AP'],
      ['apps', 'added', 'NetSuite'],
      ['groups', 'removed', 'Sales – West'],
    ]);
  });
});

describe('accessAt', () => {
  it('rewinds today through every change after the moment', () => {
    const before = accessAt(NOW, changes, t('2026-11-29T12:00:00.000Z'), READ_FROM);
    expect(summary(before.groups)).toEqual([
      'Everyone:then/now',
      'Finance – AP:-/now',
      'Sales – West:then/-',
    ]);
    expect(summary(before.apps)).toEqual(['NetSuite:-/now']);
    const between = accessAt(NOW, changes, t('2026-12-02T00:00:00.000Z'), READ_FROM);
    expect(summary(between.groups)).toEqual(['Everyone:then/now', 'Finance – AP:-/now']);
  });

  it('withholds a moment older than the changes read reach', () => {
    const early = accessAt(NOW, changes, t('2026-11-20T00:00:00.000Z'), READ_FROM);
    expect(early.groups).toEqual({ known: false, reason: 'not-read' });
  });

  it('withholds a list that is not loaded, and one the changes disagree with', () => {
    const noApps = accessAt(
      { ...NOW, apps: null },
      changes,
      t('2026-12-02T00:00:00.000Z'),
      READ_FROM,
    );
    expect(noApps.apps).toEqual({ known: false, reason: 'not-loaded' });
    // The cache says Alex is not in Finance – AP, yet an add for it was read.
    const stale = accessAt(
      { ...NOW, groups: [EVERYONE] },
      changes,
      t('2026-12-02T00:00:00.000Z'),
      READ_FROM,
    );
    expect(stale.groups).toEqual({ known: false, reason: 'disagrees' });
  });
});

describe('accessChanges with a denied change', () => {
  it('skips a denied add, as it skips a failed one', () => {
    const denied = toActivityItems(
      [change('2026-12-02T09:00:00.000Z', 'group.user_membership.add', SALES, 'DENY')],
      { viewpoint: 'user', subjectId: ALEX.id },
    );
    expect(accessChanges(denied)).toEqual([]);
  });
});
