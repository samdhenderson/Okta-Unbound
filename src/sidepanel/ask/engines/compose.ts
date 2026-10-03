/**
 * @module sidepanel/ask/engines/compose
 * @description Compose's engine: what is inside a group, as the attributes
 * that carry a signal and why.
 *
 * Reads the **whole** roster — never a sample — and the org's rules, then ranks
 * every discovered attribute exactly as the group's Insights pane does
 * (`rankAttributes` over `discoverAttributeBreakdowns`, rule coupling from the
 * group's feeding rules). Nothing is charted and no attribute is chosen for the
 * reader: the answer is the evidence, and the reader picks.
 *
 * A roster that did not finish yields no attribute claims at all. Rules that
 * could not be read leave the rule signal unchecked, and the answer says so
 * rather than calling an attribute quiet.
 */
import { targetGroupIdsOf } from '../../../shared/membership/ruleExpression';
import { indexRulesByAttribute } from '../../../shared/rules/groupAttributeIndex';
import type { FormattedRule, OktaUser } from '../../../shared/types';
import {
  discoverAttributeBreakdowns,
  rankAttributes,
} from '../../components/members/memberAnalytics';
import { obtainRuleInventory } from '../../hooks/ruleInventory';
import type { ComposeAnswer } from '../answers';
import { readGroupRoster } from './reads';
import type { AskEngine } from './types';

/** The two independent reads an answer needs. */
type Leg = 'members' | 'rules';
const LEGS: Leg[] = ['members', 'rules'];

/** Compose's engine. */
export const runCompose: AskEngine = async ({ api, oktaOrigin, onProgress }, slots) => {
  const group = slots.grp;
  if (!group) return { kind: 'failed', reason: 'request-failed' };

  let roster: OktaUser[] | null = null;
  let rules: FormattedRule[] | null = null;
  let done = 0;

  const outcome = await api.runOperation(
    'Read what is inside a group',
    LEGS,
    async (leg, _index, planId) => {
      onProgress({ step: leg, done, total: LEGS.length });
      if (leg === 'members') roster = await readGroupRoster(api, group.id, planId);
      else rules = await obtainRuleInventory(api.makeApiRequest, oktaOrigin);
      done += 1;
    },
    { message: (p) => `Reading the group (${p.completed}/${p.total})` },
  );

  // Re-read through a typed local: the closures above assigned these.
  const members = roster as OktaUser[] | null;
  const inventory = rules as FormattedRule[] | null;

  if (!members) {
    const answer: ComposeAnswer = {
      verb: 'compose',
      group,
      completeness: { partial: outcome.cancelled ? 'walk-stopped' : 'walk-failed' },
      established: [group],
    };
    return { kind: 'answer', answer };
  }

  const feeding = inventory?.filter((rule) => targetGroupIdsOf(rule).includes(group.id)) ?? [];
  const ruleIndex = indexRulesByAttribute(feeding);
  const ranked = rankAttributes(
    discoverAttributeBreakdowns(members),
    (key) => (ruleIndex.get(key) ?? []).length,
  );

  const answer: ComposeAnswer = {
    verb: 'compose',
    group,
    completeness: 'complete',
    memberCount: members.length,
    signals: ranked.filter((entry) => entry.flagged),
    quiet: ranked.filter((entry) => !entry.flagged),
    ruleCoupling: inventory ? 'checked' : 'unavailable',
    established: [group],
  };
  return { kind: 'answer', answer };
};
