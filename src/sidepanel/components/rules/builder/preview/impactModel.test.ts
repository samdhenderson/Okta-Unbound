/**
 * impactModel: the one-hop facts come off the snapshot or are withheld with a
 * reason; a partial walk never reads as "none". Fakes only.
 */
import { describe, expect, it } from 'vitest';
import type { OktaGroupRule } from '../../../../../shared/types';
import { buildImpact, withAssignedApps, type ImpactSnapshot } from './impactModel';

const GROUP = '00gFAKE0000000000001';
const OTHER_GROUP = '00gFAKE0000000000002';
const APP = '0oaFAKE0000000000001';
const EDITED = '0prFAKE0000000000001';

const ruleRow = (id: string, groupIds: string[]): OktaGroupRule => ({
  id,
  name: `Rule ${id}`,
  status: 'ACTIVE',
  type: 'group_rule',
  created: '2026-01-01T00:00:00.000Z',
  lastUpdated: '2026-01-01T00:00:00.000Z',
  actions: { assignUserToGroups: { groupIds } },
});

const snapshot = (over: Partial<ImpactSnapshot> = {}): ImpactSnapshot => ({
  appGroupRecordIds: [`${APP}::${GROUP}`, `${APP}::${OTHER_GROUP}`],
  appGroupsComplete: true,
  appGroupsWalkedAt: 2_000,
  appNames: new Map([[APP, 'Fake Push App']]),
  rules: [ruleRow(EDITED, [GROUP]), ruleRow('0prFAKE0000000000002', [GROUP])],
  rulesComplete: true,
  rulesWalkedAt: 1_000,
  ...over,
});

describe('buildImpact', () => {
  it('lists the push apps and the other rules, leaving out the rule being edited', () => {
    const impact = buildImpact([GROUP], EDITED, snapshot());
    expect(impact.groups[0]?.pushApps).toEqual({
      state: 'known',
      items: [{ id: APP, name: 'Fake Push App' }],
    });
    expect(impact.groups[0]?.otherRules).toEqual({
      state: 'known',
      items: [{ id: '0prFAKE0000000000002', name: 'Rule 0prFAKE0000000000002', status: 'ACTIVE' }],
    });
    expect(impact.snapshotAt).toBe(1_000);
  });

  it('withholds a list whose walk did not finish rather than calling it empty', () => {
    const impact = buildImpact([GROUP], EDITED, snapshot({ appGroupsComplete: false }));
    expect(impact.groups[0]?.pushApps).toEqual({ state: 'withheld', reason: 'apps-incomplete' });
  });

  it('withholds everything when no snapshot is mounted', () => {
    const impact = buildImpact([GROUP], null, null);
    expect(impact.groups[0]).toEqual({
      groupId: GROUP,
      pushApps: { state: 'withheld', reason: 'snapshot-unavailable' },
      otherRules: { state: 'withheld', reason: 'snapshot-unavailable' },
    });
    expect(impact.snapshotAt).toBeNull();
  });

  it('states no snapshot age when either collection never finished a walk', () => {
    expect(buildImpact([GROUP], null, snapshot({ rulesWalkedAt: null })).snapshotAt).toBeNull();
  });
});

describe('withAssignedApps', () => {
  it('replaces nothing it was not given: an unread group keeps only its Group Push answer', () => {
    const impact = buildImpact([GROUP, OTHER_GROUP], EDITED, snapshot());
    const folded = withAssignedApps(impact, new Map([[GROUP, [{ id: APP, name: 'Fake App' }]]]));
    expect(folded.groups[0]?.assignedApps).toEqual([{ id: APP, name: 'Fake App' }]);
    expect(folded.groups[1]).not.toHaveProperty('assignedApps');
    expect(folded.groups[0]?.pushApps).toEqual(impact.groups[0]?.pushApps);
  });

  it('states a read that found no app as an empty list, not as absent', () => {
    const folded = withAssignedApps(
      buildImpact([GROUP], EDITED, snapshot()),
      new Map([[GROUP, []]]),
    );
    expect(folded.groups[0]?.assignedApps).toEqual([]);
  });

  it('returns the impact untouched when nothing was read', () => {
    const impact = buildImpact([GROUP], EDITED, snapshot());
    expect(withAssignedApps(impact, new Map())).toBe(impact);
  });
});
