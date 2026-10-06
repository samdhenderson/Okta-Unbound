/**
 * @module sidepanel/components/rules/builder/preview/previewOutcome
 * @description One shape for a finished rule preview, whichever path produced
 * it: the armed preview (`useRulePreview`, a user search or the referenced
 * rosters) or the reader-picked group scope (`useGroupScopedPreview`).
 *
 * The section renders a {@link PreviewOutcome} and nothing else, so the two
 * paths cannot drift into saying different things about the same count.
 *
 * **A withheld count names its real cause.** The step-down core withholds every
 * population count as `population-incomplete` both when the candidate walk was
 * partial and when an excluded group's roster was not read whole. Those are
 * different facts, so {@link causeOf} re-labels the second as
 * `exclusions-not-read` before any copy sees it — and a partial candidate walk
 * caused by a group name passing the preview's group cap as
 * `group-names-over-cap`.
 *
 * Pure: no I/O, no logging, no copy. Users are tenant PII.
 */
import type { FormattedRule, OktaUser } from '../../../../../shared/types';
import type { RuleConditionFacts } from '../../../../../shared/rules/ruleConditionFacts';
import {
  stepDown,
  type GainLose,
  type GainLoseWithheldReason,
  type MemberLossUndeterminedReason,
  type PreviewRow,
  type StepDown,
  type StepDownWithheldReason,
  type UnevaluableTally,
  type UserTypeWithheldReason,
} from '../../../../../shared/rules/builder/preview/stepDown';
import {
  CHANGED_SAMPLE_SIZE,
  type ChangedTotalWithheldReason,
  type MembershipChange,
} from '../../../../../shared/rules/builder/preview/previewInputs';
import type { RulePreviewResult, RulePreviewSource } from '../../../../hooks/useRulePreview';
import type {
  GroupScopeStop,
  HeldScope,
  ScopeGroup,
  ScopeMode,
} from '../../../../hooks/useGroupScopedPreview';
import type { GroupRosters } from '../../../../../shared/rules/builder/preview/evaluatePopulation';

/** Where the evaluated users came from. */
export type PreviewOrigin = RulePreviewSource | 'group-scope';

/** Why a step-down count is not stated. A code; the sentence is copy. */
export type CountWithheldReason =
  | StepDownWithheldReason
  | UserTypeWithheldReason
  | 'exclusions-not-read'
  /** A group name matched more groups than the preview reads, so none of their members was read. */
  | 'group-names-over-cap';

/** Why a per-group tile is not stated. */
export type TileWithheldReason =
  | GainLoseWithheldReason
  | UserTypeWithheldReason
  | 'exclusions-not-read'
  | 'group-names-over-cap'
  /** A group-scoped preview holds no roster for this target group. */
  | 'members-not-read'
  /** A group-scoped preview does not read which rule added each member, so no leaver is predicted. */
  | 'rule-credit-not-read';

/** Why the total of people who change is not stated. */
export type ChangedWithheldReason = ChangedTotalWithheldReason | TileWithheldReason;

/** A number, or the reason there is none. Never a bare zero for "not known". */
export type Shown<R extends string> =
  | { readonly state: 'known'; readonly n: number }
  | { readonly state: 'withheld'; readonly reason: R };

/** The group a group-scoped preview counted, and how its walk went. */
export interface ScopeCoverage {
  readonly group: ScopeGroup;
  /** Okta's `expand=stats` count when picked; `null` when not reported. */
  readonly memberCount: number | null;
  readonly mode: ScopeMode;
  readonly stop: GroupScopeStop;
}

/** What was evaluated, and whether it was everything. */
export interface PreviewCoverage {
  readonly origin: PreviewOrigin;
  /** Users the evaluator decided. Always stated. */
  readonly checked: number;
  /** Whether every candidate arrived and validated (for a group scope: `finished`). */
  readonly candidatesComplete: boolean;
  /** Whether the rule's excluded groups were read whole (no excluded groups: `true`). */
  readonly exclusionsComplete: boolean;
  /** Whether a group name matched more groups than the preview reads (a scan: `false`). */
  readonly groupNamesOverCap: boolean;
  /**
   * The group every count is limited to; `null` for the armed preview. Org-wide
   * totals are withheld for a scoped preview: it read one group, not the org.
   */
  readonly scope: ScopeCoverage | null;
}

/** The unevaluable row: how many users, by reason. */
export type UnevaluableShown =
  | {
      readonly state: 'known';
      readonly n: number;
      readonly reasons: readonly UnevaluableTally[];
    }
  | { readonly state: 'withheld'; readonly reason: CountWithheldReason };

/** The step-down, every count known or withheld with its real cause. */
export interface StepDownShown {
  readonly matches: Shown<CountWithheldReason>;
  readonly unevaluable: UnevaluableShown;
  readonly notInStatusScope: Shown<CountWithheldReason>;
  readonly excluded: Shown<CountWithheldReason>;
  readonly wouldBe: Shown<CountWithheldReason>;
  /** Info only: never subtracted. */
  readonly customType: Shown<CountWithheldReason>;
}

/** The leavers tile: a prediction with any members it could not decide, or withheld. */
export type LoseShown =
  | {
      readonly state: 'known';
      readonly n: number;
      /** Members whose departure could not be decided, and why. */
      readonly undetermined: readonly MemberLossUndeterminedReason[];
    }
  | { readonly state: 'withheld'; readonly reason: TileWithheldReason };

/** One target group's three tiles. */
export interface TargetTiles {
  readonly groupId: string;
  readonly wouldBe: Shown<CountWithheldReason>;
  readonly gain: Shown<TileWithheldReason>;
  readonly lose: LoseShown;
}

/** A finished preview, ready to render. */
export interface PreviewOutcome {
  readonly coverage: PreviewCoverage;
  readonly stepDown: StepDownShown;
  readonly targets: readonly TargetTiles[];
  /** The first changes, and the total when it is known. */
  readonly changed: {
    readonly sample: readonly MembershipChange[];
    readonly total: Shown<ChangedWithheldReason>;
  };
  /** The users {@link PreviewOutcome.changed} names, by id. **PII:** never log. */
  readonly sampleUsers: ReadonlyMap<string, OktaUser>;
}

/**
 * The cause a reader should be told. `population-incomplete` raised by a group
 * name passing the cap is re-labelled `group-names-over-cap`; raised only by
 * the excluded groups, `exclusions-not-read`.
 */
export function causeOf<R extends string>(
  reason: R,
  coverage: Pick<
    PreviewCoverage,
    'candidatesComplete' | 'exclusionsComplete' | 'groupNamesOverCap'
  >,
): R | 'exclusions-not-read' | 'group-names-over-cap' {
  if (reason !== 'population-incomplete') return reason;
  if (coverage.groupNamesOverCap) return 'group-names-over-cap';
  return coverage.candidatesComplete && !coverage.exclusionsComplete
    ? 'exclusions-not-read'
    : reason;
}

type Count<R extends string> =
  | { readonly state: 'known'; readonly n: number }
  | { readonly state: 'withheld'; readonly reason: R };

function shown<R extends string>(count: Count<R>, coverage: PreviewCoverage) {
  return count.state === 'known'
    ? ({ state: 'known', n: count.n } as const)
    : ({ state: 'withheld', reason: causeOf(count.reason, coverage) } as const);
}

function shownStepDown(steps: StepDown, coverage: PreviewCoverage): StepDownShown {
  return {
    matches: shown(steps.matches, coverage),
    unevaluable:
      steps.unevaluable.state === 'known'
        ? steps.unevaluable
        : { state: 'withheld', reason: causeOf(steps.unevaluable.reason, coverage) },
    notInStatusScope: shown(steps.notInStatusScope, coverage),
    excluded: shown(steps.excluded, coverage),
    wouldBe: shown(steps.wouldBe, coverage),
    customType: shown(steps.customType, coverage),
  };
}

function tilesOf(groupId: string, gainLose: GainLose, steps: StepDownShown, cov: PreviewCoverage) {
  const { gain, lose } = gainLose;
  return {
    groupId,
    wouldBe: steps.wouldBe,
    gain:
      gain.state === 'known'
        ? ({ state: 'known', n: gain.userIds.length } as const)
        : ({ state: 'withheld', reason: causeOf(gain.reason, cov) } as const),
    lose:
      lose.state === 'predicted'
        ? ({
            state: 'known',
            n: lose.leaving.length,
            undetermined: lose.undetermined.map((entry) => entry.reason),
          } as const)
        : ({ state: 'withheld', reason: causeOf(lose.reason, cov) } as const),
  } satisfies TargetTiles;
}

/**
 * The armed preview's result as an outcome.
 *
 * @param result - What `useRulePreview` finished with.
 */
export function outcomeFromPreview(result: RulePreviewResult): PreviewOutcome {
  const coverage: PreviewCoverage = {
    origin: result.source,
    checked: result.stepDown.checked,
    candidatesComplete: result.complete,
    exclusionsComplete: result.exclusionsComplete,
    groupNamesOverCap: result.groupNamesOverCap,
    scope: null,
  };
  const steps = shownStepDown(result.stepDown, coverage);
  const { total } = result.changed;
  return {
    coverage,
    stepDown: steps,
    targets: result.targets.map((t) => tilesOf(t.groupId, t.gainLose, steps, coverage)),
    changed: {
      sample: result.changed.sample,
      total:
        total.state === 'known'
          ? total
          : { state: 'withheld', reason: causeOf(total.reason, coverage) },
    },
    sampleUsers: result.sampleUsers,
  };
}

/** Everything {@link outcomeFromScope} needs. */
export interface ScopeOutcomeInput {
  /** The held members, evaluated against the current condition. */
  readonly rows: readonly PreviewRow[];
  /** The group the members were walked from. */
  readonly held: HeldScope;
  /** Every finished walk's roster this session, the scope group's included. */
  readonly rosters: GroupRosters;
  /** The rule being edited, for its exclusions and targets; `null` for a new rule. */
  readonly rule: FormattedRule | null;
  /** The facts the step-down rests on. */
  readonly facts: RuleConditionFacts;
  /** The org's default user type id, or `null`/absent when it was not read. */
  readonly defaultUserTypeId?: string | null;
}

/**
 * A group scope's members as an outcome. Every count is a count of that group.
 *
 * An excluded group is subtracted only when its whole roster is held (a
 * finished walk this session); otherwise the population counts withhold as
 * `exclusions-not-read`. A target group's joiners are stated, within the scope,
 * only when its whole roster is held (the scope group itself counts); otherwise
 * `members-not-read`. Leavers always withhold as `rule-credit-not-read`: the
 * walk does not read which rule added each member.
 *
 * @param input - See {@link ScopeOutcomeInput}.
 */
export function outcomeFromScope({
  rows,
  held,
  rosters,
  rule,
  facts,
  defaultUserTypeId = null,
}: ScopeOutcomeInput): PreviewOutcome {
  const candidatesComplete = held.stop === 'finished';
  const excludedGroups = rule?.excludedGroupIds ?? [];
  const exclusionsComplete = excludedGroups.every((id) => rosters.has(id));
  const excludedUserIds = new Set(rule?.excludedUserIds ?? []);
  for (const id of excludedGroups)
    for (const userId of rosters.get(id) ?? []) excludedUserIds.add(userId);
  const coverage: PreviewCoverage = {
    origin: 'group-scope',
    checked: new Set(rows.map((row) => row.user.id)).size,
    candidatesComplete,
    exclusionsComplete,
    groupNamesOverCap: false,
    scope: { group: held.group, memberCount: held.memberCount, mode: held.mode, stop: held.stop },
  };
  const raw = stepDown({
    rows,
    complete: candidatesComplete && exclusionsComplete,
    statusScope: facts.defaultStatusScope.state,
    excludedUserIds,
    defaultUserTypeId,
  });
  const steps = shownStepDown(raw, coverage);
  const sample: MembershipChange[] = [];
  const sampleUsers = new Map<string, OktaUser>();
  const byId = new Map(rows.map((row) => [row.user.id, row.user]));
  const targets = (rule?.groupIds ?? []).map((groupId): TargetTiles => {
    const lose = { state: 'withheld', reason: 'rule-credit-not-read' } as const;
    const roster = rosters.get(groupId);
    if (raw.wouldBe.state === 'withheld' || roster === undefined) {
      const reason: TileWithheldReason =
        steps.wouldBe.state === 'withheld' ? steps.wouldBe.reason : 'members-not-read';
      return { groupId, wouldBe: steps.wouldBe, gain: { state: 'withheld', reason }, lose };
    }
    const joiners = raw.wouldBe.userIds.filter((id) => !roster.has(id));
    for (const userId of joiners) {
      if (sample.length >= CHANGED_SAMPLE_SIZE) break;
      sample.push({ userId, groupId, change: 'join' });
      const user = byId.get(userId);
      if (user) sampleUsers.set(userId, user);
    }
    return { groupId, wouldBe: steps.wouldBe, gain: { state: 'known', n: joiners.length }, lose };
  });
  const firstWithheld = targets.find((t) => t.gain.state === 'withheld')?.gain;
  return {
    coverage,
    stepDown: steps,
    targets,
    changed: {
      sample,
      total: {
        state: 'withheld',
        reason: firstWithheld?.state === 'withheld' ? firstWithheld.reason : 'rule-credit-not-read',
      },
    },
    sampleUsers,
  };
}
