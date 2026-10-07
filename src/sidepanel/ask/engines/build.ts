/**
 * @module sidepanel/ask/engines/build
 * @description Build's engine: what a rule adding users where an attribute
 * equals a value to a group would do — before anything is written.
 *
 * The draft is checked before any request: a value this panel cannot quote
 * provably is withheld at no cost (`ask/ruleDraft`). Then three reads run as
 * one operation — Find's exact-match search, the group's roster, the org's
 * rules — and each number is stated only from a whole read:
 *
 * - **Would match** counts the exact matches a rule evaluates. Okta's group
 *   rules skip deactivated users, so those are not counted.
 * - **Would join** is those matches minus the current roster. Adding a rule
 *   never removes anyone, so there is no count of who would leave.
 * - The evaluator must read the draft as matching **every** counted user; if it
 *   does not, the preview is withheld rather than shown beside a disagreement.
 * - An overlap is an existing rule feeding this group on exactly this
 *   comparison, read by the same parser, with no exclusions.
 *
 * Nothing here writes. Creating the rule happens in the Rules tab's builder,
 * behind its confirm.
 */
import { tryEvaluateRuleExpression } from '../../../shared/ruleEvaluator';
import { conditionExpressionOf, targetGroupIdsOf } from '../../../shared/membership/ruleExpression';
import type { FormattedRule, OktaUser } from '../../../shared/types';
import { obtainRuleInventory } from '../../hooks/ruleInventory';
import type { BuildAnswer, RuleRef } from '../answers';
import { draftExpression, equalityOf, samePredicate } from '../ruleDraft';
import type { AttrPredicate } from '../slots';
import { predicateFailure, searchExact, type ExactSearch } from './find';
import { readGroupRoster } from './reads';
import type { AskEngine } from './types';

/** The three independent reads a preview needs. */
type Leg = 'search' | 'members' | 'rules';
const LEGS: Leg[] = ['search', 'members', 'rules'];

/** Existing rules feeding the group on exactly this comparison, with nothing excluded. */
function overlapsOf(rules: FormattedRule[], groupId: string, predicate: AttrPredicate): RuleRef[] {
  return rules
    .filter((rule) => targetGroupIdsOf(rule).includes(groupId))
    .filter((rule) => !rule.excludedUserIds?.length && !rule.excludedGroupIds?.length)
    .filter((rule) => {
      const stated = equalityOf(conditionExpressionOf(rule));
      return stated !== null && samePredicate(stated, predicate);
    })
    .map((rule) => ({ id: rule.id, name: rule.name }));
}

/** Whether a parsed reading states exactly this predicate. */
const samePredicateOrNull = (stated: AttrPredicate | null, predicate: AttrPredicate) =>
  stated !== null && samePredicate(stated, predicate);

/** Build's engine. */
export const runBuild: AskEngine = async ({ api, oktaOrigin, onProgress }, slots) => {
  const { pred: predicate, grp: group } = slots;
  if (!predicate || !group) return { kind: 'failed', reason: 'request-failed' };
  const base = { verb: 'build' as const, predicate, group, established: [group] };

  const expression = draftExpression(predicate);
  // Proven to parse back to the predicate, or not drafted at all.
  const roundTrips = expression !== null && samePredicateOrNull(equalityOf(expression), predicate);
  if (expression === null || !roundTrips) {
    const answer: BuildAnswer = {
      ...base,
      completeness: 'complete',
      outcome: {
        kind: 'withheld',
        reason: expression === null ? 'undraftable-value' : 'evaluator-disagrees',
      },
    };
    return { kind: 'answer', answer };
  }

  onProgress({ step: 'schema', done: 0, total: null });
  const failure = await predicateFailure(api, oktaOrigin, predicate);
  if (failure) return { kind: 'failed', reason: failure };

  let search: ExactSearch | null = null;
  let roster: OktaUser[] | null = null;
  let rules: FormattedRule[] | null = null;
  const outcome = await api.runOperation(
    'Preview a group rule',
    LEGS,
    async (leg, _index, planId) => {
      if (leg === 'search') {
        search = await searchExact(api, predicate, planId, (read) =>
          onProgress({ step: 'search', done: read, total: null }),
        );
      } else if (leg === 'members') {
        onProgress({ step: 'members', done: 0, total: null });
        roster = await readGroupRoster(api, group.id, planId);
      } else {
        onProgress({ step: 'rules', done: 0, total: null });
        rules = await obtainRuleInventory(api.makeApiRequest, oktaOrigin);
      }
    },
    { message: (p) => `Previewing the rule (${p.completed}/${p.total})` },
  );

  // Re-read through typed locals: the closures above assigned these.
  const walked = search as ExactSearch | null;
  const members = roster as OktaUser[] | null;
  const inventory = rules as FormattedRule[] | null;
  const partial = {
    partial: outcome.cancelled ? ('walk-stopped' as const) : ('walk-failed' as const),
  };

  if (!walked?.complete || !members) {
    const answer: BuildAnswer = {
      ...base,
      completeness: partial,
      outcome: {
        kind: 'withheld',
        reason: !walked?.complete ? 'search-incomplete' : 'roster-incomplete',
      },
    };
    return { kind: 'answer', answer };
  }

  // Group rules skip deactivated users, so a rule would never place one.
  const eligible = walked.matches.filter((user) => user.status !== 'DEPROVISIONED');
  if (eligible.some((user) => tryEvaluateRuleExpression(expression, user) !== 'match')) {
    const answer: BuildAnswer = {
      ...base,
      completeness: 'complete',
      outcome: { kind: 'withheld', reason: 'evaluator-disagrees' },
    };
    return { kind: 'answer', answer };
  }

  const inGroup = new Set(members.map((member) => member.id));
  const answer: BuildAnswer = {
    ...base,
    completeness: 'complete',
    outcome: {
      kind: 'preview',
      expression,
      matchCount: eligible.length,
      joinCount: eligible.filter((user) => !inGroup.has(user.id)).length,
      overlaps: inventory ? overlapsOf(inventory, group.id, predicate) : null,
    },
  };
  return { kind: 'answer', answer };
};
