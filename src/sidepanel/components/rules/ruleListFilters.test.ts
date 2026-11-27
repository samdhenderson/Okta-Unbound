/**
 * @module sidepanel/components/rules/ruleListFilters.test
 * @description The Rules list's two axes: which rules a status bucket keeps, the
 * pill words, and how a saved tab state restores — including one saved by the
 * one-chip panel the axes replaced.
 */
import { describe, it, expect } from 'vitest';
import { RULE_STATUS_OPTIONS, restoreRuleFilters, ruleMatchesStatus } from './ruleListFilters';

describe('ruleMatchesStatus', () => {
  it('keeps every rule under All', () => {
    for (const status of ['ACTIVE', 'INACTIVE', 'INVALID'] as const) {
      expect(ruleMatchesStatus({ status }, 'all')).toBe(true);
    }
  });

  it('keeps exactly one Okta status per bucket', () => {
    expect(ruleMatchesStatus({ status: 'ACTIVE' }, 'active')).toBe(true);
    expect(ruleMatchesStatus({ status: 'INACTIVE' }, 'active')).toBe(false);
    expect(ruleMatchesStatus({ status: 'INACTIVE' }, 'inactive')).toBe(true);
    // A broken rule is not an inactive one (D-085): the buckets do not overlap.
    expect(ruleMatchesStatus({ status: 'INVALID' }, 'inactive')).toBe(false);
    expect(ruleMatchesStatus({ status: 'INVALID' }, 'broken')).toBe(true);
  });
});

describe('RULE_STATUS_OPTIONS', () => {
  it('labels the buckets with the row badge words', () => {
    expect(RULE_STATUS_OPTIONS.map((o) => o.label)).toEqual([
      'All',
      'Active',
      'Inactive',
      'Broken',
    ]);
  });
});

describe('restoreRuleFilters', () => {
  it('restores both saved axes', () => {
    expect(restoreRuleFilters({ statusFilter: 'broken', showFilter: 'conflicts' })).toEqual({
      statusFilter: 'broken',
      showFilter: 'conflicts',
    });
  });

  it('restores a value this version does not offer as All', () => {
    expect(restoreRuleFilters({ statusFilter: 'paused', showFilter: 'everything' })).toEqual({
      statusFilter: 'all',
      showFilter: 'all',
    });
  });

  it('maps a one-chip state onto the axis the chip belonged to', () => {
    expect(restoreRuleFilters({ activeFilter: 'active' })).toEqual({
      statusFilter: 'active',
      showFilter: 'all',
    });
    expect(restoreRuleFilters({ activeFilter: 'current-group' })).toEqual({
      statusFilter: 'all',
      showFilter: 'current-group',
    });
  });

  it('does not guess which status the old not-in-force chip meant', () => {
    // It covered Inactive and Broken together; either alone would hide rules the
    // reader asked to see.
    expect(restoreRuleFilters({ activeFilter: 'paused' })).toEqual({
      statusFilter: 'all',
      showFilter: 'all',
    });
  });

  it('prefers the two axes over a leftover one-chip field', () => {
    expect(
      restoreRuleFilters({ statusFilter: 'all', showFilter: 'all', activeFilter: 'conflicts' }),
    ).toEqual({ statusFilter: 'all', showFilter: 'all' });
  });

  it('restores nothing from an empty state', () => {
    expect(restoreRuleFilters({})).toEqual({ statusFilter: 'all', showFilter: 'all' });
  });
});
