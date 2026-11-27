/**
 * @module sidepanel/components/apps/profiles/profilesModel.test
 * @description The Profiles results, arranged by the group that fits: every
 * outcome lands in its section with exact counts, a group's type rides along
 * for the inline refusal, and a withheld alignment yields the reason and the
 * clusters — never a group section.
 */
import { describe, it, expect } from 'vitest';
import {
  G_EMEA,
  G_FIELD,
  G_GLOBAL,
  PROFILES_ANALYSIS,
  PROFILES_RESULTS,
  PROFILES_SCAN,
  WITHHELD_RESULTS,
} from './profiles.fixtures';
import { profileResults, personName } from './profilesModel';

function asserted() {
  if (PROFILES_RESULTS.kind !== 'asserted') throw new Error('fixture alignment was withheld');
  return PROFILES_RESULTS;
}

describe('profileResults', () => {
  it('counts every direct user into exactly one outcome', () => {
    const results = asserted();
    expect(results.directCount).toBe(9);
    expect(results.coveredCount).toBe(2);
    expect(results.fitCount).toBe(5);
    expect(results.nearCount).toBe(1);
    expect(results.noFitCount).toBe(1);
    expect(results.withheld).toEqual([]);
  });

  it('lists the covered people under the groups they are already in', () => {
    const [set] = asserted().covered;
    expect(set.groupIds).toEqual([G_GLOBAL]);
    expect(set.users.map((user) => user.id)).toEqual([
      '00uFAKE0000000000001',
      '00uFAKE0000000000002',
    ]);
  });

  it('ranks fitting groups by people, with their type and the values they set', () => {
    const fits = asserted().fits;
    expect(fits.map((fit) => [fit.groupId, fit.groupType, fit.users.length])).toEqual([
      [G_EMEA, 'OKTA_GROUP', 3],
      [G_FIELD, 'APP_GROUP', 2],
    ]);
    expect(fits[0].sets).toEqual([
      ['role', 'Standard User'],
      ['region', 'EMEA'],
    ]);
  });

  it('lists a person near two groups under each, with the attribute that differs', () => {
    const near = asserted().near;
    expect(near.map((group) => group.groupId).sort()).toEqual([G_EMEA, G_GLOBAL].sort());
    for (const group of near) {
      expect(group.attributes).toEqual(['region']);
      expect(group.users[0].diff.userValue).toBe('APAC');
    }
  });

  it('keeps only the no-fit people in the no-fit clusters', () => {
    const noFit = asserted().noFit;
    expect(noFit.flatMap((row) => row.users.map((user) => user.id))).toEqual([
      '00uFAKE0000000000009',
    ]);
  });

  it('withholds every group section when the model disagrees with Okta, keeping the reason', () => {
    expect(WITHHELD_RESULTS.kind).toBe('withheld');
    if (WITHHELD_RESULTS.kind !== 'withheld') return;
    expect(WITHHELD_RESULTS.reason).toEqual({ code: 'self-check-disagreed', disagreements: 1 });
    expect(WITHHELD_RESULTS.clusters.reduce((sum, row) => sum + row.users.length, 0)).toBe(9);
    expect(WITHHELD_RESULTS).not.toHaveProperty('fits');
  });

  it('reads a group type the snapshot does not hold as null, never as an Okta group', () => {
    const results = profileResults(PROFILES_ANALYSIS, PROFILES_SCAN, () => null);
    if (results.kind !== 'asserted') throw new Error('fixture alignment was withheld');
    expect(results.fits.map((fit) => fit.groupType)).toEqual([null, null]);
  });
});

describe('personName', () => {
  it('prefers the name, then the login, and has none without a person', () => {
    expect(
      personName({ login: 'a@example.com', firstName: 'Ada', lastName: 'Fake', email: '' }),
    ).toBe('Ada Fake');
    expect(personName({ login: 'a@example.com', firstName: '', lastName: '', email: '' })).toBe(
      'a@example.com',
    );
    expect(personName(null)).toBeNull();
  });
});
