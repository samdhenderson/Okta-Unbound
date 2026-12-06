/**
 * @module shared/rules/builder/preview/previewInputs
 * @description The pure glue between the preview's reads and its arithmetic: which groups a
 * condition names, the evaluator's group context built from their rosters, whether another
 * active rule still holds a member, and the sample of who would change.
 *
 * @remarks
 * - The group context is complete for what the condition asks. `RuleGroupContext` promises
 *   the evaluator every group a user is in, because the membership functions answer both
 *   ways. Walking the condition's referenced rosters gives, for each user, exactly which of
 *   those groups they are in.
 * - An id-taking function (`isMemberOfGroup`, `isMemberOfAnyGroup`) asks about nothing else,
 *   so its context is whole.
 * - A name-taking one (`isMemberOfGroupName`, `…StartsWith`, `…Contains`,
 *   `isMemberOfAnyGroupName`) asks about every group whose name matches. The group search
 *   `candidateSearch.groupNameQueryOf` builds returns every such group (more, when Okta folds
 *   case), so walking the rosters of every group it found, each named as Okta returned it,
 *   leaves out only groups the function cannot match. That holds only if the search covers
 *   every group type, so name-taking functions wait on `groupSearchCoversEveryType`.
 * - `isMemberOfGroupNameRegex`, a computed argument, or an argument no group search bounds
 *   gets no context at all, and its membership calls stay `group-membership-fn`.
 * - Pure: no I/O, no logging. User ids and group ids are tenant data.
 */
import type jsep from 'jsep';
import {
  evaluateParsedRule,
  parseRuleExpression,
  type RuleGroupContext,
  type RuleMatchOutcome,
} from '../../../ruleEvaluator';
import type { FormattedRule, OktaUser, UserStatus } from '../../../types';
import { conditionExpressionOf, targetGroupIdsOf } from '../../../membership/ruleExpression';
import {
  RULE_CONDITION_FACTS,
  type FactState,
  type RuleConditionFacts,
} from '../../ruleConditionFacts';
import {
  asCallExpression,
  asLiteral,
  calleeNameOf,
  childExpressions,
  GROUP_MATCH_BY_FUNCTION,
} from '../../clauseShape';
import { groupNameQueryOf, groupNameScopeRefusal, type GroupNameQuery } from './candidateSearch';
import type { GainLose, GainLoseWithheldReason } from './stepDown';

/** The groups a condition's membership functions name, and whether a context can serve them. */
export interface MembershipReferences {
  /** Distinct ids passed to id-taking functions, in first-seen order. */
  readonly groupIds: readonly string[];
  /** Distinct group searches for the name-taking functions' arguments, in first-seen order. */
  readonly nameQueries: readonly GroupNameQuery[];
  /**
   * Whether a context built from those groups' rosters answers every membership
   * call in the condition: every argument a non-empty string literal, and every
   * name-taking argument one a group search bounds (no regex, no `…Contains`
   * under three characters).
   */
  readonly contextable: boolean;
  /** Whether the condition calls any membership function at all. */
  readonly any: boolean;
}

/**
 * Find the membership functions a condition calls.
 *
 * @param ast - A parsed condition. Read-only.
 * @param facts - The Okta behaviours; a name-taking function is contextable
 *   only once `groupSearchCoversEveryType` is verified true.
 */
export function membershipReferences(
  ast: jsep.Expression,
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): MembershipReferences {
  const nameScopeRefused = groupNameScopeRefusal(facts) !== undefined;
  const ids = new Set<string>();
  const queries = new Map<string, GroupNameQuery>();
  let contextable = true;
  let any = false;
  const visit = (node: jsep.Expression): void => {
    const call = asCallExpression(node);
    const name = call ? calleeNameOf(call) : undefined;
    const match = name === undefined ? undefined : GROUP_MATCH_BY_FUNCTION.get(name);
    if (call && match !== undefined) {
      any = true;
      for (const argument of call.arguments) {
        const literal = asLiteral(argument);
        if (!literal || typeof literal.value !== 'string' || literal.value.length === 0) {
          contextable = false;
        } else if (match === 'id') {
          ids.add(literal.value);
        } else {
          const query = groupNameQueryOf(match, literal.value);
          if (typeof query === 'string' || nameScopeRefused) contextable = false;
          else if (!queries.has(query.search)) queries.set(query.search, query);
        }
      }
    }
    for (const child of childExpressions(node)) visit(child);
  };
  visit(ast);
  return { groupIds: [...ids], nameQueries: [...queries.values()], contextable, any };
}

/**
 * One user's group context over the referenced groups.
 *
 * Only valid when {@link MembershipReferences.contextable} held and every
 * referenced roster (each id's, and each group every name search found) was
 * read whole. A group a name search found carries the name Okta returned for
 * it; a group named only by id carries the empty string, which no name-taking
 * argument matches (`groupNameQueryOf` refuses an empty one, and a group a
 * name search would match was found by it).
 *
 * @param userId - The user.
 * @param memberIdsByGroup - Each referenced group's complete member ids.
 * @param namesByGroup - The name each group-search hit came back with.
 */
export function groupContextFor(
  userId: string,
  memberIdsByGroup: ReadonlyMap<string, ReadonlySet<string>>,
  namesByGroup: ReadonlyMap<string, string> = new Map(),
): RuleGroupContext {
  const context: { id: string; name: string }[] = [];
  for (const [groupId, members] of memberIdsByGroup) {
    if (members.has(userId)) context.push({ id: groupId, name: namesByGroup.get(groupId) ?? '' });
  }
  return context;
}

/** Statuses both readings of `defaultStatusScope` agree a rule reaches. */
const UNDISPUTED_IN_SCOPE: ReadonlySet<UserStatus> = new Set(['ACTIVE']);

/** Whether a rule reaches a user of this status, or `null` when that is not known. */
function inStatusScope(
  status: UserStatus,
  statusScope: FactState<readonly UserStatus[]>,
): boolean | null {
  if (statusScope.status === 'verified') return statusScope.value.includes(status);
  return UNDISPUTED_IN_SCOPE.has(status) ? true : null;
}

/**
 * Whether any **other** active rule targeting a group still places this member.
 *
 * A rule places the member when its condition matches, its exclusion list does
 * not name them, and its status scope reaches them. Each rule's condition is
 * evaluated without a group context, so a membership call reads `unevaluable`.
 * A rule with excluded groups that matches is `unevaluable`: answering it
 * needs the member's whole group list.
 *
 * @param user - The member, as the roster returned them.
 * @param groupId - The target group.
 * @param rules - The org's rules, or `null` when they could not be read.
 * @param editedRuleId - The rule being edited, skipped; `null` for a new rule.
 * @param statusScope - `defaultStatusScope`'s state.
 * @returns `match` when some other rule holds them, `no-match` when every one
 *   was decided and none does, `unevaluable` otherwise.
 */
export function otherActiveRulesMatch(
  user: OktaUser,
  groupId: string,
  rules: readonly FormattedRule[] | null,
  editedRuleId: string | null,
  statusScope: FactState<readonly UserStatus[]>,
): RuleMatchOutcome {
  if (rules === null) return 'unevaluable';
  let undecided = false;
  for (const rule of rules) {
    if (rule.status !== 'ACTIVE' || rule.id === editedRuleId) continue;
    if (!targetGroupIdsOf(rule).includes(groupId)) continue;
    if (rule.excludedUserIds?.includes(user.id)) continue;
    const parsed = parseRuleExpression(conditionExpressionOf(rule));
    const outcome = parsed.ok ? evaluateParsedRule(parsed.ast, { user }).outcome : 'unevaluable';
    if (outcome === 'no-match') continue;
    if (outcome === 'unevaluable' || (rule.excludedGroupIds?.length ?? 0) > 0) {
      undecided = true;
      continue;
    }
    const reached = inStatusScope(user.status, statusScope);
    if (reached === true) return 'match';
    if (reached === null) undecided = true;
  }
  return undecided ? 'unevaluable' : 'no-match';
}

/** One user whose membership of one target group would change. */
export interface MembershipChange {
  readonly userId: string;
  readonly groupId: string;
  readonly change: 'join' | 'leave';
}

/** Why the total of changes is not stated. */
export type ChangedTotalWithheldReason =
  | GainLoseWithheldReason
  /** Some member's departure could not be predicted. */
  | 'losses-undetermined';

/** The first changes, and how many there are in all, or why that is not known. */
export interface ChangedSample {
  /** The first {@link CHANGED_SAMPLE_SIZE} known changes: joiners, then leavers, per group. */
  readonly sample: readonly MembershipChange[];
  /** Every change, known or withheld. A sample is never a total. */
  readonly total:
    | { readonly state: 'known'; readonly n: number }
    | { readonly state: 'withheld'; readonly reason: ChangedTotalWithheldReason };
}

/** How many changes the sample lists. */
export const CHANGED_SAMPLE_SIZE = 20;

/**
 * The sample of who would change, across every target group.
 *
 * @param targets - Each target group's joiners and leavers.
 */
export function changedSample(
  targets: readonly { readonly groupId: string; readonly gainLose: GainLose }[],
): ChangedSample {
  const changes: MembershipChange[] = [];
  let withheld: ChangedTotalWithheldReason | null = null;
  for (const { groupId, gainLose } of targets) {
    const { gain, lose } = gainLose;
    if (gain.state === 'known') {
      for (const userId of gain.userIds) changes.push({ userId, groupId, change: 'join' });
    } else {
      withheld ??= gain.reason;
    }
    if (lose.state === 'predicted') {
      for (const userId of lose.leaving) changes.push({ userId, groupId, change: 'leave' });
      if (lose.undetermined.length > 0) withheld ??= 'losses-undetermined';
    } else {
      withheld ??= lose.reason;
    }
  }
  return {
    sample: changes.slice(0, CHANGED_SAMPLE_SIZE),
    total:
      withheld === null
        ? { state: 'known', n: changes.length }
        : { state: 'withheld', reason: withheld },
  };
}

/**
 * The most groups one name search may find before the preview stops reading
 * it. Each found group costs a roster walk, and a broad name (`sw "A"`) can
 * match thousands; above this many, no roster is read and the clause's counts
 * are withheld, naming the cap.
 */
export const MAX_GROUPS_PER_NAME_SEARCH = 50;
