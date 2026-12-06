/**
 * @module sidepanel/hooks/rulePreviewAssembly
 * @description The rule preview's plan and assembly, split from
 * {@link module:sidepanel/hooks/useRulePreview} so the hook holds only state.
 *
 * @remarks
 * - {@link planFor} turns a candidate set into the reads a run makes and the quote that names
 *   them. {@link assemble} turns those reads into the step-down, the per-target joiners and
 *   leavers, and the changed sample.
 * - Pure: no I/O, no logging. Users are tenant data and never leave the returned values.
 * - Roster rows are candidates as read. A `/groups/{id}/users` row is a whole user, profile
 *   included, so a roster serves as candidates directly, never followed by a user search or a
 *   per-user read for the same people.
 * - Every candidate set is de-duplicated by user id before it is decided.
 *
 * @see docs/rule-builder.md
 */
import type jsep from 'jsep';
import type { FormattedRule, OktaUser } from '../../shared/types';
import { evaluateParsedRule } from '../../shared/ruleEvaluator';
import type { RuleConditionFacts } from '../../shared/rules/ruleConditionFacts';
import type {
  CandidateSearch,
  RosterSource,
  RosterUnion,
} from '../../shared/rules/builder/preview/candidateSearch';
import {
  gainLose,
  stepDown,
  type GainLose,
  type PreviewRow,
  type StepDown,
  userTypeIdOf,
} from '../../shared/rules/builder/preview/stepDown';
import {
  changedSample,
  groupContextFor,
  otherActiveRulesMatch,
  type ChangedSample,
  type MembershipReferences,
  MAX_GROUPS_PER_NAME_SEARCH,
} from '../../shared/rules/builder/preview/previewInputs';
import { readEmbeddedGroupRules } from '../../shared/membership/memberRuleAttribution';
import type { VerbCost, VerbWalk } from '../selection/verbs/types';
import {
  isPathableGroupId,
  type RulePreviewReadPlan,
  type RulePreviewReads,
} from './useOktaApi/rulePreviewReads';

/** Where the candidates came from: a user search, group rosters, or both unioned. */
export type RulePreviewSource = 'search' | 'rosters' | 'union';

/** One target group's joiners and leavers. */
export interface RulePreviewTarget {
  readonly groupId: string;
  readonly gainLose: GainLose;
}

/** A finished preview. */
export interface RulePreviewResult {
  /** Where the candidates came from. */
  readonly source: RulePreviewSource;
  /** Whether every candidate arrived and validated. `false` withholds every population count. */
  readonly complete: boolean;
  /**
   * Whether the rule's excluded groups were read whole. `false` also withholds
   * the population counts (the step-down cannot subtract who it cannot name),
   * and this field says that was the cause rather than the candidates.
   */
  readonly exclusionsComplete: boolean;
  /**
   * Whether a group name matched more than `MAX_GROUPS_PER_NAME_SEARCH` groups,
   * so none of their members was read. Then `complete` is `false`, and this
   * field says the cap was the cause.
   */
  readonly groupNamesOverCap: boolean;
  /** The step-down: matches, unevaluable, status scope, excluded, would be members. */
  readonly stepDown: StepDown;
  /** Joiners and leavers per target group. */
  readonly targets: readonly RulePreviewTarget[];
  /** The first changes and their total (a sample is never a total). */
  readonly changed: ChangedSample;
  /** The users the sample names, by id. **PII:** never log. */
  readonly sampleUsers: ReadonlyMap<string, OktaUser>;
  /**
   * Every candidate the run read and decided, for the builder's data-backed lints.
   * Held in the hook's state with the rest of the result, and gone with it on the
   * next edit. **PII:** never log, never store.
   */
  readonly candidates: readonly OktaUser[];
}

/** Everything a run needs, derived from the text, the schema and the rule. */
export interface PreviewPlan {
  readonly source: RulePreviewSource;
  readonly reads: RulePreviewReadPlan;
  /**
   * The roster options read as candidates (for `union`, the one option unioned
   * with the search). The candidates are the complete option with fewest users.
   */
  readonly candidateOptions: readonly RosterUnion[];
  readonly references: MembershipReferences;
  readonly targetGroupIds: readonly string[];
  readonly excludedGroupIds: readonly string[];
  readonly quote: VerbCost;
}

/** Collect walks, one entry per kind, omitting kinds with nothing to walk. */
function walksOf(entries: ReadonlyArray<readonly [VerbWalk['kind'], number]>): VerbWalk[] {
  const counts = new Map<VerbWalk['kind'], number>();
  for (const [kind, count] of entries) counts.set(kind, (counts.get(kind) ?? 0) + count);
  return [...counts].filter(([, count]) => count > 0).map(([kind, count]) => ({ kind, count }));
}

/** The candidate options a plan reads: every option when they are read for context anyway. */
function optionsToRead(
  candidate: Exclude<CandidateSearch, { kind: 'none' | 'search' }>,
  references: MembershipReferences,
): readonly RosterUnion[] {
  if (candidate.kind === 'union') return [candidate.rosters];
  // Each referenced group is walked for the evaluator's context whenever the
  // condition is contextable, so every option then costs nothing extra.
  if (references.any && references.contextable) return candidate.options;
  let fewest = candidate.options[0] ?? [];
  for (const option of candidate.options) if (option.length < fewest.length) fewest = option;
  return [fewest];
}

/**
 * The plan for a condition with a candidate set.
 *
 * Every distinct group is walked once, whatever role it plays. The quote names
 * every walk: one user search, one membership walk per group named by id, one
 * group-name search per name-based argument (with the membership walk of each
 * group it finds, up to `MAX_GROUPS_PER_NAME_SEARCH`), and the org's rules. The rules read is
 * quoted whether or not a held read will answer it (generous, never surprising).
 */
export function planFor(
  candidate: Exclude<CandidateSearch, { kind: 'none' }>,
  references: MembershipReferences,
  targetGroupIds: readonly string[],
  excludedGroupIds: readonly string[],
): PreviewPlan {
  const source: RulePreviewSource = candidate.kind;
  const candidateOptions = candidate.kind === 'search' ? [] : optionsToRead(candidate, references);
  const sources: RosterSource[] = candidateOptions.flat();
  const contextable = references.any && references.contextable;
  const idSources = sources.flatMap((s) => (s.kind === 'id' ? [s.groupId] : []));
  const contextGroupIds = contextable ? references.groupIds : [];
  const rosterGroupIds = [
    ...new Set([...idSources, ...contextGroupIds, ...targetGroupIds, ...excludedGroupIds]),
  ].filter(isPathableGroupId);
  const groupNameSearches = [
    ...new Set([
      ...sources.flatMap((s) => (s.kind === 'name' ? [s.query.search] : [])),
      ...(contextable ? references.nameQueries.map((query) => query.search) : []),
    ]),
  ];
  const search =
    candidate.kind === 'search' || candidate.kind === 'union' ? candidate.search : null;
  return {
    source,
    reads: { search, rosterGroupIds, groupNameSearches },
    candidateOptions,
    references,
    targetGroupIds,
    excludedGroupIds,
    quote: {
      requests: 0,
      walks: [
        ...walksOf([
          ['user-search', search === null ? 0 : 1],
          ['membership', rosterGroupIds.length],
          ['group-rule', 1],
        ]),
        // Last, so its cap closes the sentence; each search's fan-out is capped.
        ...(groupNameSearches.length > 0
          ? [
              {
                kind: 'group-name-search' as const,
                count: groupNameSearches.length,
                upTo: MAX_GROUPS_PER_NAME_SEARCH,
              },
            ]
          : []),
      ],
      writes: 0,
    },
  };
}

/** The ids of a whole roster, or `null` when it was not read whole. */
function wholeRosterIds(reads: RulePreviewReads, groupId: string): ReadonlySet<string> | null {
  const roster = reads.rosters.get(groupId);
  return roster?.complete ? new Set(roster.rows.map((row) => row.id)) : null;
}

/** The groups one roster source stands for, or `null` when its group search did not finish. */
function groupsOfSource(reads: RulePreviewReads, source: RosterSource): readonly string[] | null {
  if (source.kind === 'id') return [source.groupId];
  const found = reads.groupSearches.get(source.query.search);
  return found?.complete ? found.rows.map((group) => group.id) : null;
}

/** Users gathered from several walks, each once, and whether every walk was whole. */
interface Gathered {
  readonly users: OktaUser[];
  readonly complete: boolean;
}

/** Add rows to a gathering, skipping users already in it. */
function gather(into: OktaUser[], seen: Set<string>, rows: readonly OktaUser[]): void {
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    into.push(row);
  }
}

/** Every member of every group in one option, de-duplicated by user id. */
function membersOf(reads: RulePreviewReads, option: RosterUnion): Gathered {
  const users: OktaUser[] = [];
  const seen = new Set<string>();
  let complete = true;
  for (const source of option) {
    const groups = groupsOfSource(reads, source);
    if (groups === null) {
      complete = false;
      continue;
    }
    for (const groupId of groups) {
      const roster = reads.rosters.get(groupId);
      if (!roster?.complete) complete = false;
      gather(users, seen, roster?.rows ?? []);
    }
  }
  return { users, complete };
}

/**
 * The candidates: the search's rows, the smallest complete roster option, or
 * the union of the search's rows and the option's members, de-duplicated by id.
 */
function candidatesOf(plan: PreviewPlan, reads: RulePreviewReads): Gathered {
  const searched: Gathered = {
    users: [...(reads.search?.rows ?? [])],
    complete: reads.search?.complete ?? false,
  };
  if (plan.source === 'search') return searched;
  const options = plan.candidateOptions.map((option) => membersOf(reads, option));
  if (plan.source === 'union') {
    const users: OktaUser[] = [];
    const seen = new Set<string>();
    gather(users, seen, searched.users);
    const members = options[0] ?? { users: [], complete: false };
    gather(users, seen, members.users);
    return { users, complete: searched.complete && members.complete };
  }
  // Every option holds every match; keep the smallest one that was read whole.
  let best: Gathered | undefined;
  for (const option of options) {
    if (!option.complete) continue;
    if (!best || option.users.length < best.users.length) best = option;
  }
  return best ?? options[0] ?? { users: [], complete: false };
}

/**
 * The evaluator's group context: each referenced group's whole member ids, and
 * the names group searches returned. `null` unless the condition is contextable
 * and every id roster, group search and found group's roster was read whole.
 */
function contextOf(
  references: MembershipReferences,
  reads: RulePreviewReads,
): { members: Map<string, ReadonlySet<string>>; names: Map<string, string> } | null {
  if (!references.any || !references.contextable) return null;
  const members = new Map<string, ReadonlySet<string>>();
  const names = new Map<string, string>();
  const groupIds = [...references.groupIds];
  for (const query of references.nameQueries) {
    const found = reads.groupSearches.get(query.search);
    if (!found?.complete) return null;
    for (const group of found.rows) {
      names.set(group.id, group.name);
      groupIds.push(group.id);
    }
  }
  for (const groupId of groupIds) {
    const ids = wholeRosterIds(reads, groupId);
    if (ids === null) return null;
    members.set(groupId, ids);
  }
  return { members, names };
}

/** A row's `userTypeId` entry when the user's type was read, else nothing. */
const typeIdOf = (user: OktaUser) => {
  const userTypeId = userTypeIdOf(user);
  return userTypeId === undefined ? {} : { userTypeId };
};

/** Turn the reads into the preview. Pure apart from its inputs. */
export function assemble(
  plan: PreviewPlan,
  ast: jsep.Expression,
  reads: RulePreviewReads,
  rule: FormattedRule | null,
  facts: RuleConditionFacts,
  defaultUserTypeId: string | null = null,
): RulePreviewResult {
  const { users: candidates, complete } = candidatesOf(plan, reads);
  const groupNamesOverCap = (plan.reads.groupNameSearches ?? []).some(
    (search) => reads.groupSearches.get(search)?.overCap === true,
  );

  // The group context, only when every referenced roster was read whole.
  const context = contextOf(plan.references, reads);

  const rows: PreviewRow[] = candidates.map((user) => ({
    user,
    result: evaluateParsedRule(
      ast,
      context
        ? { user, groups: groupContextFor(user.id, context.members, context.names) }
        : { user },
    ),
    ...typeIdOf(user),
  }));

  // Exclusions: the rule's users, plus every member of its excluded groups.
  const excludedUserIds = new Set(rule?.excludedUserIds ?? []);
  let exclusionsComplete = true;
  for (const groupId of plan.excludedGroupIds) {
    const ids = wholeRosterIds(reads, groupId);
    if (ids === null) exclusionsComplete = false;
    else for (const id of ids) excludedUserIds.add(id);
  }

  const statusScope = facts.defaultStatusScope.state;
  const steps = stepDown({
    rows,
    complete: complete && exclusionsComplete,
    statusScope,
    excludedUserIds,
    // The org's default user type, or `null` when it was not read (the row withholds).
    defaultUserTypeId,
  });

  const editedRuleId = rule?.id ?? null;
  const known = new Map<string, OktaUser>(candidates.map((user) => [user.id, user]));
  const targets = plan.targetGroupIds.map((groupId): RulePreviewTarget => {
    const roster = reads.rosters.get(groupId);
    const members = roster?.rows ?? [];
    const byId = new Map<string, OktaUser>(members.map((member) => [member.id, member]));
    for (const member of members) if (!known.has(member.id)) known.set(member.id, member);
    return {
      groupId,
      gainLose: gainLose({
        wouldBe: steps.wouldBe,
        currentMembers: members.map((member) => ({
          userId: member.id,
          ruleCredit: readEmbeddedGroupRules(member),
        })),
        membersComplete: roster?.complete ?? false,
        // A new rule has no id, so no membership is credited to it and none can leave.
        ruleId: editedRuleId ?? '',
        removal: facts.conditionEditRemovesNonMatching.state,
        otherActiveRuleMatches: (userId) => {
          const member = byId.get(userId);
          return member
            ? otherActiveRulesMatch(member, groupId, reads.rules, editedRuleId, statusScope)
            : 'unevaluable';
        },
      }),
    };
  });

  const changed = changedSample(targets);
  const sampleUsers = new Map<string, OktaUser>();
  for (const { userId } of changed.sample) {
    const user = known.get(userId);
    if (user) sampleUsers.set(userId, user);
  }

  return {
    source: plan.source,
    complete,
    exclusionsComplete,
    groupNamesOverCap,
    stepDown: steps,
    targets,
    changed,
    sampleUsers,
    candidates,
  };
}
