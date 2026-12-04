/**
 * Unit tests for groups and apps around a selected moment, and the removal run
 * a Home landing selects.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems } from '../activityItems';
import { accessChanges, type AccessNow } from './rewind';
import {
  accessAround,
  instantAt,
  latestRemovalRun,
  REMOVAL_RUN_GAP_MS,
  runReachesReadStart,
} from './around';
import { ALEX, fakeEvent, JORDAN } from './digest.fixtures';

const group = (n: number, name: string) => ({
  id: `00gFAKEgroup${n}`,
  type: 'UserGroup',
  displayName: name,
});
const PAYROLL = group(1, 'Payroll');
const VPN = group(2, 'VPN Users');
const FINANCE = group(3, 'Finance – AP');
const EVERYONE = { id: '00gFAKEeveryone', name: 'Everyone' };

const change = (published: string, eventType: string, target: object) =>
  fakeEvent({ published, eventType, actor: JORDAN, target: [ALEX, target] });
const SLACK = { id: '0oaFAKEslack', type: 'AppInstance', alternateId: 'Slack' };
const read = (events: ReturnType<typeof change>[]) =>
  accessChanges(toActivityItems(events, { viewpoint: 'user', subjectId: ALEX.id }));

const items = toActivityItems(
  [
    change('2026-12-03T10:40:00.000Z', 'group.user_membership.remove', VPN),
    change('2026-12-03T10:00:00.000Z', 'group.user_membership.remove', PAYROLL),
    change('2026-12-01T09:00:00.000Z', 'group.user_membership.add', FINANCE),
    change('2026-11-28T09:00:00.000Z', 'group.user_membership.remove', FINANCE),
  ],
  { viewpoint: 'user', subjectId: ALEX.id },
);
const changes = accessChanges(items);
const NOW: AccessNow = {
  groups: [EVERYONE, { id: FINANCE.id, name: 'Finance – AP' }],
  apps: [],
  grantsByGroup: {},
};
const READ_FROM = Date.parse('2026-11-27T00:00:00.000Z');
const t = (iso: string) => Date.parse(iso);

const facts = (list: ReturnType<typeof accessAround>['groups']) =>
  list.known
    ? list.entries.map(
        (e) =>
          `${e.subject.name}:${e.before ? 'B' : '-'}${e.after ? 'A' : '-'}${e.today ? 'T' : '-'}${
            e.here ? `:${e.here.change}` : ''
          }`,
      )
    : list.reason;

describe('accessAround', () => {
  it('marks a removal run as held before, gone after, and removed here', () => {
    const run = latestRemovalRun(changes);
    const around = accessAround(
      NOW,
      changes,
      { from: run[run.length - 1].at, to: run[0].at },
      READ_FROM,
    );
    expect(facts(around.groups)).toEqual([
      'Everyone:BAT',
      'Finance – AP:BAT',
      'Payroll:B--:removed',
      'VPN Users:B--:removed',
    ]);
  });

  it('agrees before and after at a bare instant, and names the changes either side', () => {
    const around = accessAround(NOW, changes, instantAt(t('2026-11-30T00:00:00.000Z')), READ_FROM);
    expect(facts(around.groups)).toEqual([
      'Everyone:BAT',
      'Finance – AP:--T',
      'Payroll:BA-',
      'VPN Users:BA-',
    ]);
    if (!around.groups.known) throw new Error('known');
    const finance = around.groups.entries.find((e) => e.subject.id === FINANCE.id);
    expect(finance?.earlier?.change).toBe('removed');
    expect(finance?.later?.change).toBe('added');
  });

  it('withholds a list whose changes a category left out of the read', () => {
    const memberships = accessAround(
      NOW,
      changes.filter((c) => c.list === 'groups'),
      instantAt(t('2026-12-02T00:00:00.000Z')),
      READ_FROM,
      { groups: true, apps: false },
    );
    expect(memberships.groups.known).toBe(true);
    expect(memberships.apps).toEqual({ known: false, reason: 'not-in-category' });
  });

  it('withholds a moment whose "just before" was not read, and a list not loaded', () => {
    const early = accessAround(NOW, changes, instantAt(t('2026-11-26T00:00:00.000Z')), READ_FROM);
    expect(early.groups).toEqual({ known: false, reason: 'not-read' });
    const noApps = accessAround(
      { ...NOW, apps: null },
      changes,
      instantAt(t('2026-12-02T00:00:00.000Z')),
      READ_FROM,
    );
    expect(noApps.apps).toEqual({ known: false, reason: 'not-loaded' });
  });

  it('withholds a list the changes disagree with', () => {
    // Today's list says VPN Users is held, yet its removal was read.
    const stale = accessAround(
      { ...NOW, groups: [...(NOW.groups ?? []), { id: VPN.id, name: 'VPN Users' }] },
      changes,
      instantAt(t('2026-12-02T00:00:00.000Z')),
      READ_FROM,
    );
    expect(stale.groups).toEqual({ known: false, reason: 'disagrees' });
  });
});

describe('accessAround, one stretch for every list', () => {
  // A groups stop from 10:00 to 10:40, and an app unassigned at 10:20 on its own lane.
  const crossLane = read([
    change('2026-12-03T10:40:00.000Z', 'group.user_membership.remove', VPN),
    change('2026-12-03T10:20:00.000Z', 'application.user_membership.remove', SLACK),
    change('2026-12-03T10:00:00.000Z', 'group.user_membership.remove', PAYROLL),
  ]);
  const now: AccessNow = { groups: [EVERYONE], apps: [], grantsByGroup: {} };
  const moment = { from: t('2026-12-03T10:00:00.000Z'), to: t('2026-12-03T10:40:00.000Z') };

  it('marks an app changed inside a groups stop as changed here, not later', () => {
    const around = accessAround(now, crossLane, moment, READ_FROM);
    expect(facts(around.apps)).toEqual(['Slack:B--:removed']);
    if (!around.apps.known) throw new Error('known');
    expect(around.apps.entries[0].later).toBeNull();
  });

  it('marks nothing outside the stretch as changed here', () => {
    // The stop narrowed to the 10:40 removal alone: Payroll and Slack went before it.
    const around = accessAround(
      now,
      crossLane,
      { from: t('2026-12-03T10:40:00.000Z'), to: t('2026-12-03T10:40:00.000Z') },
      READ_FROM,
    );
    expect(facts(around.groups)).toEqual(['Everyone:BAT', 'VPN Users:B--:removed']);
    expect(facts(around.apps)).toEqual([]);
  });

  it('states a change made and undone inside the moment, with no net change here', () => {
    const back = read([
      change('2026-12-03T10:30:00.000Z', 'group.user_membership.add', PAYROLL),
      change('2026-12-03T10:10:00.000Z', 'group.user_membership.remove', PAYROLL),
      change('2026-12-03T10:05:00.000Z', 'group.user_membership.remove', FINANCE),
      change('2026-12-03T10:00:00.000Z', 'group.user_membership.add', FINANCE),
    ]);
    const around = accessAround(
      { groups: [{ id: PAYROLL.id, name: 'Payroll' }], apps: [], grantsByGroup: {} },
      back,
      { from: t('2026-12-03T10:00:00.000Z'), to: t('2026-12-03T10:30:00.000Z') },
      READ_FROM,
    );
    if (!around.groups.known) throw new Error('known');
    const payroll = around.groups.entries.find((e) => e.subject.id === PAYROLL.id);
    expect(payroll).toMatchObject({ before: true, after: true, here: null });
    expect(payroll?.inside.map((c) => c.change)).toEqual(['added', 'removed']);
    // Finance came and went inside the moment: held neither side of it nor today, yet listed.
    expect(facts(around.groups)).toContain('Finance – AP:---');
  });
});

describe('latestRemovalRun', () => {
  it('takes the newest removals with no long quiet between them', () => {
    expect(latestRemovalRun(changes).map((c) => c.subject.name)).toEqual(['VPN Users', 'Payroll']);
  });

  it('runs on past an add in the middle, and leaves the add out', () => {
    const interleaved = read([
      change('2026-12-03T11:00:00.000Z', 'group.user_membership.remove', VPN),
      change('2026-12-03T10:30:00.000Z', 'group.user_membership.add', FINANCE),
      change('2026-12-03T10:00:00.000Z', 'group.user_membership.remove', PAYROLL),
    ]);
    expect(latestRemovalRun(interleaved).map((c) => `${c.subject.name}:${c.change}`)).toEqual([
      'VPN Users:removed',
      'Payroll:removed',
    ]);
  });

  it('measures the quiet from removal to removal, whatever lies between', () => {
    const late = t('2026-12-03T12:00:00.000Z');
    const spread = read([
      change(new Date(late).toISOString(), 'group.user_membership.remove', VPN),
      change(new Date(late - 50 * 60_000).toISOString(), 'group.user_membership.add', FINANCE),
      change(
        new Date(late - REMOVAL_RUN_GAP_MS - 60_000).toISOString(),
        'group.user_membership.remove',
        PAYROLL,
      ),
    ]);
    expect(latestRemovalRun(spread).map((c) => c.subject.name)).toEqual(['VPN Users']);
  });

  it('stops at a quiet longer than the gap', () => {
    const spaced = toActivityItems(
      [
        change('2026-12-03T10:00:00.000Z', 'group.user_membership.remove', VPN),
        change(
          new Date(t('2026-12-03T10:00:00.000Z') - REMOVAL_RUN_GAP_MS - 60_000).toISOString(),
          'group.user_membership.remove',
          PAYROLL,
        ),
      ],
      { viewpoint: 'user', subjectId: ALEX.id },
    );
    expect(latestRemovalRun(accessChanges(spaced)).map((c) => c.subject.name)).toEqual([
      'VPN Users',
    ]);
  });

  it('is empty when no group removal was read', () => {
    expect(latestRemovalRun(changes.filter((c) => c.change === 'added'))).toEqual([]);
  });
});

describe('runReachesReadStart', () => {
  const run = latestRemovalRun(changes);
  const oldest = run[run.length - 1].at;

  it('is true when a removal just before the read start would belong to the run', () => {
    expect(runReachesReadStart(run, oldest - REMOVAL_RUN_GAP_MS)).toBe(true);
    expect(runReachesReadStart(run, oldest)).toBe(true);
  });

  it('is false when the read reaches further back than the gap, or there is no run', () => {
    expect(runReachesReadStart(run, oldest - REMOVAL_RUN_GAP_MS - 1)).toBe(false);
    expect(runReachesReadStart([], oldest)).toBe(false);
  });
});
