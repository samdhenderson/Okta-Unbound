/**
 * @module sidepanel/ask/accessPaths
 * @description The pure half of Access's "no": every way into an app the user
 * does not have, and what each feeding rule says about them.
 *
 * Split out of the engine (`engines/access`) so a caller with the reads already
 * in hand, such as the user guide building its answer from the demo org, runs
 * the same assessment and ordering rather than a copy of it. Nothing here reads
 * Okta.
 */
import {
  assessRuleForUser,
  type QualificationSubject,
} from '../../shared/membership/qualification';
import { targetGroupIdsOf } from '../../shared/membership/ruleExpression';
import type { RuleUserVerdict } from '../../shared/membership/qualificationTypes';
import type { FormattedRule, GroupType } from '../../shared/types';
import type { AccessPath, RuleVerdict } from './answers';
import type { EntityRef } from './slots';

/** A rule × user verdict, as the evidence Access shows. */
function ruleVerdictOf(verdict: RuleUserVerdict): RuleVerdict {
  switch (verdict.headline) {
    case 'does-not-match':
      return {
        kind: 'fails',
        clauses: (verdict.failure?.failingClauses ?? []).map((clause) => clause.expressionText),
      };
    case 'undetermined':
      return { kind: 'unevaluable' };
    case 'grants':
      return { kind: 'matches' };
    case 'inactive-would-match':
      return { kind: 'inactive-would-match' };
    case 'excluded':
      return { kind: 'excluded' };
  }
}

/** The fewest clauses the user fails on a path; paths with no failing rule sort last. */
function failingClauseCount(path: AccessPath): number {
  if (path.feed !== 'rules') return Number.POSITIVE_INFINITY;
  const counts = path.rules.flatMap(({ verdict }) =>
    verdict.kind === 'fails' ? [verdict.clauses.length] : [],
  );
  return counts.length === 0 ? Number.POSITIVE_INFINITY : Math.min(...counts);
}

/**
 * Every granting group as a way in, sorted so the groups with a rule the user
 * fails come first, fewest failing clauses first.
 *
 * An `APP_GROUP` is fed by its source app, never a rule. Otherwise every rule
 * targeting the group is assessed against the user, whole, with their complete
 * group list.
 *
 * @param groups - Every group the app is assigned to, with Okta's group type.
 * @param inventory - The org's rules, or `null` when they could not be read.
 * @param assessed - The user and their complete group context.
 * @returns The sorted paths, and how many rules were assessed.
 */
export function accessPaths(
  groups: readonly { ref: EntityRef; type: GroupType | undefined }[],
  inventory: readonly FormattedRule[] | null,
  assessed: QualificationSubject,
): { paths: AccessPath[]; rulesChecked: number } {
  let rulesChecked = 0;
  const paths = groups.map(({ ref, type }): AccessPath => {
    if (type === 'APP_GROUP') return { group: ref, feed: 'app-managed' };
    if (!inventory) return { group: ref, feed: 'rules-unavailable' };
    const feeding = inventory.filter((rule) => targetGroupIdsOf(rule).includes(ref.id));
    rulesChecked += feeding.length;
    return {
      group: ref,
      feed: 'rules',
      rules: feeding.map((rule) => ({
        rule: { id: rule.id, name: rule.name },
        verdict: ruleVerdictOf(assessRuleForUser(rule, assessed)),
      })),
    };
  });
  paths.sort((a, b) => failingClauseCount(a) - failingClauseCount(b));
  return { paths, rulesChecked };
}
