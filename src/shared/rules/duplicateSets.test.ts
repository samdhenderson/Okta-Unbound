/**
 * @module shared/rules/duplicateSets.test
 * @description Unit tests for the Duplicates rung's pure derivations: the sets,
 * the default kept rule and its reason, and whether a merge may be offered.
 */

import { describe, it, expect } from 'vitest';
import { defaultKeptRule, findDuplicateSets, mergeReadiness } from './duplicateSets';
import { MAX_RULE_NAME_LENGTH, MAX_RULE_TARGETS } from './ruleTargets';
import type { FormattedRule } from '../types';

/** A list row with fake identifiers. */
function row(over: Partial<FormattedRule> = {}): FormattedRule {
  return {
    id: '0prFAKE1',
    name: 'Engineering - US',
    status: 'ACTIVE',
    condition: 'department == "Engineering"',
    conditionExpression: 'user.department == "Engineering"',
    groupIds: ['00gFAKE1'],
    userAttributes: ['department'],
    created: '2025-01-01T00:00:00.000Z',
    lastUpdated: '2025-01-01T00:00:00.000Z',
    ...over,
  };
}

describe('findDuplicateSets', () => {
  it('lists mergeable sets first, then same-condition sets whose exclusions differ', () => {
    const rules = [
      row({ id: 'a', groupIds: ['00gFAKE1', '00gFAKE2'] }),
      row({ id: 'b', groupIds: ['00gFAKE2', '00gFAKE3'] }),
      row({ id: 'c', conditionExpression: 'user.department == "Sales"' }),
      row({
        id: 'd',
        conditionExpression: 'user.department == "Sales"',
        excludedUserIds: ['00uFAKE1'],
      }),
    ];
    const sets = findDuplicateSets(rules);
    expect(sets.map((s) => [s.kind, s.rules.map((r) => r.id)])).toEqual([
      ['mergeable', ['a', 'b']],
      ['exclusions-differ', ['c', 'd']],
    ]);
    expect(sets[0].unionGroupIds).toEqual(['00gFAKE1', '00gFAKE2', '00gFAKE3']);
    expect(sets[0].key).toBe('mergeable:a,b');
  });

  it('finds nothing in a list with no shared condition', () => {
    expect(findDuplicateSets([row({ id: 'a' })])).toEqual([]);
  });
});

describe('defaultKeptRule', () => {
  it('keeps the one active rule over an older inactive one', () => {
    const kept = defaultKeptRule([
      row({ id: 'old', status: 'INACTIVE', created: '2020-01-01T00:00:00.000Z' }),
      row({ id: 'live', status: 'ACTIVE' }),
    ]);
    expect(kept).toEqual({ ruleId: 'live', reason: 'only-active', rivals: 1 });
  });

  it('keeps the oldest when several are active', () => {
    const kept = defaultKeptRule([
      row({ id: 'new', created: '2025-06-01T00:00:00.000Z' }),
      row({ id: 'old', created: '2024-06-01T00:00:00.000Z' }),
    ]);
    expect(kept).toEqual({ ruleId: 'old', reason: 'active-oldest', rivals: 1 });
  });

  it('keeps the oldest when none is active', () => {
    const kept = defaultKeptRule([
      row({ id: 'new', status: 'INACTIVE', created: '2025-06-01T00:00:00.000Z' }),
      row({ id: 'old', status: 'INACTIVE', created: '2024-06-01T00:00:00.000Z' }),
      row({ id: 'mid', status: 'INACTIVE', created: '2024-12-01T00:00:00.000Z' }),
    ]);
    expect(kept).toEqual({ ruleId: 'old', reason: 'oldest', rivals: 2 });
  });

  it('says first-listed when nothing separates them, rather than claiming an age', () => {
    const kept = defaultKeptRule([row({ id: 'a' }), row({ id: 'b' })]);
    expect(kept).toEqual({ ruleId: 'a', reason: 'first-listed', rivals: 1 });
  });

  it('never keeps a Broken rule', () => {
    expect(
      defaultKeptRule([
        row({ id: 'broken', status: 'INVALID' }),
        row({ id: 'ok', status: 'INACTIVE' }),
      ]),
    ).toEqual({ ruleId: 'ok', reason: 'only-keepable', rivals: 1 });
    expect(
      defaultKeptRule([row({ id: 'x', status: 'INVALID' }), row({ id: 'y', status: 'INVALID' })]),
    ).toBeNull();
  });
});

describe('mergeReadiness', () => {
  const kept = row({ id: 'kept', name: 'Engineering - US', groupIds: ['00gFAKE1'] });
  const other = row({ id: 'other', name: 'Engineering - EU', groupIds: ['00gFAKE1', '00gFAKE2'] });
  const elsewhere = row({ id: 'sales', name: 'Sales', conditionExpression: 'user.x == "y"' });
  const [set] = findDuplicateSets([kept, other]);
  const all = [kept, other, elsewhere];

  it('names what the kept rule gains, and offers the merge', () => {
    expect(mergeReadiness(set, 'kept', undefined, all)).toEqual({
      gains: ['00gFAKE2'],
      block: null,
      takenNames: ['Engineering - EU', 'Sales'],
    });
  });

  it('blocks each invalid rename with its code', () => {
    expect(mergeReadiness(set, 'kept', '', all).block).toBe('name-empty');
    expect(mergeReadiness(set, 'kept', 'x'.repeat(MAX_RULE_NAME_LENGTH + 1), all).block).toBe(
      'name-too-long',
    );
    expect(mergeReadiness(set, 'kept', 'sales', all).block).toBe('name-taken');
    // A retired rule still exists when the kept rule is saved, so its name is taken too.
    expect(mergeReadiness(set, 'kept', 'Engineering - EU', all).block).toBe('name-taken');
    expect(mergeReadiness(set, 'kept', 'Engineering', all).block).toBeNull();
  });

  it('blocks a union over the target limit', () => {
    const many = Array.from({ length: MAX_RULE_TARGETS + 1 }, (_, i) => `00gFAKE${i}`);
    const [big] = findDuplicateSets([kept, row({ id: 'big', groupIds: many })]);
    expect(mergeReadiness(big, 'kept', undefined, all).block).toBe('over-limit');
  });

  it('blocks a Broken kept rule', () => {
    const broken = row({ id: 'broken', status: 'INVALID' });
    const [withBroken] = findDuplicateSets([broken, other]);
    expect(mergeReadiness(withBroken, 'broken', undefined, all).block).toBe('no-keepable');
  });
});
