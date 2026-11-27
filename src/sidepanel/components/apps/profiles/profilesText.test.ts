/**
 * @module sidepanel/components/apps/profiles/profilesText.test
 * @description The Profiles pane's copy, pinned where `docs/claims.md` binds
 * it: the cost is pages and pace (never a duration), "nothing to scan" only
 * when every attribute is personal, and a withheld match says why.
 */
import { describe, it, expect } from 'vitest';
import {
  everyAttributePersonal,
  scanCostText,
  scannedAgo,
  stepLabel,
  valueText,
  withheldText,
} from './profilesText';
import { PROFILES_COST } from './profiles.fixtures';

describe('scanCostText', () => {
  it('states pages and pace, then the member walks, then that nothing is written', () => {
    expect(scanCostText(PROFILES_COST)).toBe(
      'Reads 127 pages at 40 a minute, then the members of each assigned group. Nothing is written to Okta.',
    );
  });

  it('names an unread page count as unread rather than guessing it', () => {
    expect(scanCostText(null)).toMatch(/their count could not be read/);
    expect(scanCostText(null)).not.toMatch(/\d+ pages at/);
  });
});

describe('everyAttributePersonal', () => {
  it('is true only when every attribute left out is personal to the user', () => {
    expect(
      everyAttributePersonal({
        included: [],
        excluded: [{ name: 'email', title: 'Email', reason: 'user-personal' }],
      }),
    ).toBe(true);
    expect(
      everyAttributePersonal({
        included: [],
        excluded: [
          { name: 'email', title: 'Email', reason: 'user-personal' },
          { name: 'role', title: 'Role', reason: 'expression-not-evaluated' },
        ],
      }),
    ).toBe(false);
  });
});

describe('withheldText', () => {
  it('names the count of disagreements, or the missing evidence', () => {
    expect(withheldText({ code: 'self-check-disagreed', disagreements: 3 })).toMatch(
      /^How the assigned groups combine did not match what Okta holds for 3 group-assigned users/,
    );
    expect(withheldText({ code: 'no-group-evidence' })).toMatch(
      /No one holds this app through a group/,
    );
  });
});

describe('small copy', () => {
  it('counts the running step, and says absent values as absent', () => {
    expect(stepLabel('user-assignments', { step: 'user-assignments', done: 3, total: 126 })).toBe(
      'User assignments — 3 of 126 pages',
    );
    expect(stepLabel('memberships', { step: 'user-assignments', done: 3, total: 126 })).toBe(
      'Group memberships',
    );
    expect(valueText(null)).toBe('no value');
    expect(valueText([])).toBe('an empty list');
    // Empty is not absent, and a value of an unpromised shape shows its JSON.
    expect(valueText('')).toBe('an empty string');
    expect(valueText({ json: '{"a":1}' })).toBe('{"a":1}');
    expect(scannedAgo(0, 4 * 60_000 + 5)).toBe('Scanned 4 min ago');
  });
});
