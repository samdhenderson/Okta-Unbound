/**
 * Equivalence suite for the bucketed {@link detectConflicts} and the indexed
 * conflict lookup in {@link formatRuleForDisplay}.
 *
 * Both replaced a straightforward quadratic implementation. The originals are
 * copied below verbatim as reference oracles, and every generated rule set must
 * produce deep-equal output — contents and order — from both.
 */
import { describe, it, expect } from 'vitest';
import { checkRuleOverlap, detectConflicts, formatRuleForDisplay } from './ruleUtils';
import type { GroupRuleStatus, OktaGroupRule, RuleConflict } from './types';

/** The pre-bucketing `detectConflicts`: every `i < j` pair, in order. */
function detectConflictsOracle(rules: OktaGroupRule[]): RuleConflict[] {
  const conflicts: RuleConflict[] = [];
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const conflict = checkRuleOverlap(rules[i], rules[j]);
      if (conflict) conflicts.push(conflict);
    }
  }
  return conflicts;
}

/** The pre-index per-rule conflict lookup inside `formatRuleForDisplay`. */
function ruleConflictsOracle(rule: OktaGroupRule, conflicts?: RuleConflict[]): RuleConflict[] {
  return conflicts?.filter((c) => c.rule1.id === rule.id || c.rule2.id === rule.id) || [];
}

/** Deterministic PRNG (mulberry32), so a failure reproduces from its seed. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STATUSES: GroupRuleStatus[] = ['ACTIVE', 'ACTIVE', 'ACTIVE', 'INACTIVE', 'INVALID'];
const ATTRIBUTES = ['department', 'title', 'city', 'costCenter', 'division'];

/**
 * A random rule inventory. Small group and attribute pools force plenty of
 * shared targets and overlaps; duplicate group ids within a rule, duplicate rule
 * ids, rules with no actions and rules with no expression are all generated.
 */
function generateRules(seed: number): OktaGroupRule[] {
  const random = rng(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const groupPool = Array.from({ length: 1 + Math.floor(random() * 8) }, (_, i) => `00gFAKE${i}`);
  const count = Math.floor(random() * 40);

  return Array.from({ length: count }, (_, index): OktaGroupRule => {
    const groupIds = Array.from({ length: Math.floor(random() * 4) }, () => pick(groupPool));
    const attributes = Array.from({ length: Math.floor(random() * 3) }, () => pick(ATTRIBUTES));
    const expression = attributes.map((attr) => `user.${attr} == "x"`).join(' and ');
    const id = random() < 0.05 && index > 0 ? `0prFAKE${index - 1}` : `0prFAKE${index}`;
    return {
      id,
      name: `Rule ${index}`,
      status: pick(STATUSES),
      type: 'group_rule',
      created: '2024-01-01T00:00:00Z',
      lastUpdated: '2024-01-01T00:00:00Z',
      ...(expression || random() < 0.5
        ? { conditions: { expression: { value: expression, type: 'urn:okta:expression:1.0' } } }
        : {}),
      ...(random() < 0.9 ? { actions: { assignUserToGroups: { groupIds } } } : {}),
    };
  });
}

const SEEDS = Array.from({ length: 500 }, (_, i) => i + 1);

describe('detectConflicts equivalence with the full pair sweep', () => {
  it('matches the oracle, contents and order, across 500 generated rule sets', () => {
    let nonEmpty = 0;
    for (const seed of SEEDS) {
      const rules = generateRules(seed);
      const expected = detectConflictsOracle(rules);
      if (expected.length > 0) nonEmpty++;
      expect(detectConflicts(rules), `seed ${seed}`).toEqual(expected);
    }
    // Not vacuous: most generated inventories really do contain conflicts.
    expect(nonEmpty).toBeGreaterThan(SEEDS.length / 2);
  });

  it('matches the oracle on a rule object listed twice', () => {
    const [rule] = generateRules(7).filter((r) => r.status === 'ACTIVE');
    const rules = [rule, ...generateRules(8), rule];
    expect(detectConflicts(rules)).toEqual(detectConflictsOracle(rules));
  });
});

describe('formatRuleForDisplay conflict lookup equivalence', () => {
  it('attributes the same conflicts, in the same order, as filtering the list', () => {
    for (const seed of SEEDS.slice(0, 200)) {
      const rules = generateRules(seed);
      const conflicts = detectConflictsOracle(rules);
      for (const rule of rules) {
        expect(formatRuleForDisplay(rule, undefined, conflicts).conflicts, `seed ${seed}`).toEqual(
          ruleConflictsOracle(rule, conflicts),
        );
      }
    }
  });

  it('lists a conflict naming the same rule id on both sides once', () => {
    const [rule] = generateRules(3).filter((r) => r.status === 'ACTIVE');
    const self: RuleConflict = {
      rule1: { id: rule.id, name: rule.name },
      rule2: { id: rule.id, name: rule.name },
      reason: 'self',
      severity: 'low',
      affectedGroups: [],
    };
    expect(formatRuleForDisplay(rule, undefined, [self]).conflicts).toEqual(
      ruleConflictsOracle(rule, [self]),
    );
  });

  it('gives each formatted row its own conflict array', () => {
    const rules = generateRules(11);
    const conflicts = detectConflicts(rules);
    const target = conflicts[0].rule1.id;
    const [rule] = rules.filter((r) => r.id === target);
    const first = formatRuleForDisplay(rule, undefined, conflicts).conflicts ?? [];
    expect(first.length).toBeGreaterThan(0);
    first.length = 0;
    expect(formatRuleForDisplay(rule, undefined, conflicts).conflicts).toEqual(
      ruleConflictsOracle(rule, conflicts),
    );
  });
});
