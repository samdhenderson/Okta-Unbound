/**
 * @module shared/rules/builder/preview/stepDown
 * @description The rule builder preview's arithmetic: from evaluated candidates to
 * "would be members", and from there to who joins and who leaves a target group.
 *
 * The step-down reads, top to bottom:
 *
 * 1. **Matches** — candidates the evaluator called `match`. Candidates it could
 *    not decide are counted beside it as **unevaluable**, with their reason
 *    codes, and they poison every row below: one undecided user is a user who
 *    may or may not be a member, so no total under it is stated.
 * 2. **− not in status scope** — matches whose status the rule does not reach.
 *    Which statuses that is rests on `defaultStatusScope` in
 *    `ruleConditionFacts`; while that fact is pending this row and everything
 *    under it is withheld, never guessed.
 * 3. **− excluded** — in-scope matches the rule's exclusion list names.
 * 4. **= would be members.**
 *
 * Users of a non-default user type are an **info** count over the matches, not
 * a subtraction: a rule reaches them like anyone else.
 *
 * Absent is not zero: every count is a {@link PreviewCount}, `known` with a
 * number or `withheld` with a reason code, and an incomplete candidate walk
 * withholds the population counts outright — a page is not a total. `checked`
 * (rows actually evaluated) is the one number always stated.
 *
 * {@link gainLose} compares the would-be members with the target group's current
 * roster. Joiners are asserted. Leavers are withheld unless Okta's removal
 * behaviour (`conditionEditRemovesNonMatching`) is verified as
 * `removed-on-reactivate`; even then a member leaves only when Okta's own
 * embed credits the membership to this rule and no other active rule on the
 * group matches them.
 *
 * Pure: reason codes only, no copy, no logging. User ids are tenant data.
 */

import type {
  RuleMatchOutcome,
  RuleMatchResult,
  RuleUnevaluableReason,
} from '../../../ruleEvaluator';
import type { OktaUser, UserStatus } from '../../../types';
import type { MemberRuleAttribution } from '../../../membership/memberRuleAttribution';
import type { FactState, NonMatchingRemoval } from '../../ruleConditionFacts';

/** Why a step-down count is withheld. A code; the sentence is copy. */
export type StepDownWithheldReason =
  /** The candidate walk did not finish, so a count would be a page, not a total. */
  | 'population-incomplete'
  /** At least one candidate was unevaluable; every row below matches is poisoned. */
  | 'unevaluable-rows'
  /** Which statuses Okta rules reach (`defaultStatusScope`) is not verified. */
  | 'status-scope-unverified';

/**
 * Why the custom-type info count is withheld. Two codes, one missing read each,
 * so the sentence can name the one absence. The default type is checked first.
 */
export type UserTypeWithheldReason =
  /** The org's default user type id was not read. */
  | 'default-user-type-not-read'
  /** A matching user's `type.id` was not kept by the read that produced the row. */
  | 'member-user-type-not-read';

/** A count that is known, or withheld with its reason. Never a bare number. */
export type PreviewCount<R extends string = StepDownWithheldReason> =
  | { readonly state: 'known'; readonly n: number }
  | { readonly state: 'withheld'; readonly reason: R };

/**
 * A user's `type.id`, when the read that produced it kept one (`oktaUserSchema`
 * keeps `type.id`; `OktaUser` does not name it, so it is narrowed here).
 * `undefined` when the user carries none.
 */
export function userTypeIdOf(user: OktaUser): string | undefined {
  const type: unknown = (user as { type?: unknown }).type;
  if (typeof type !== 'object' || type === null) return undefined;
  const id: unknown = (type as { id?: unknown }).id;
  return typeof id === 'string' ? id : undefined;
}

/** One evaluated candidate. */
export interface PreviewRow {
  /** The candidate, as validated at the boundary. **PII:** never log. */
  readonly user: OktaUser;
  /** The evaluator's verdict on the edited condition, with its reason when unevaluable. */
  readonly result: RuleMatchResult;
  /** The user's `type.id`, when it was read; absent when it was not. */
  readonly userTypeId?: string;
}

/** Everything the step-down needs. */
export interface StepDownInput {
  /** The evaluated candidates. A user listed twice is counted once. */
  readonly rows: readonly PreviewRow[];
  /** Whether `rows` is every candidate — the walk finished and no row was dropped. */
  readonly complete: boolean;
  /** `RULE_CONDITION_FACTS.defaultStatusScope.state`, or a test's variant of it. */
  readonly statusScope: FactState<readonly UserStatus[]>;
  /** The rule's excluded users (`conditions.people.users.exclude`). */
  readonly excludedUserIds: ReadonlySet<string>;
  /** The org's default user type id, or `null` when it was not read. */
  readonly defaultUserTypeId: string | null;
}

/** How many candidates one unevaluable reason accounts for. */
export interface UnevaluableTally {
  readonly reason: RuleUnevaluableReason;
  readonly n: number;
}

/** The unevaluable row: how many, and why — or withheld when the walk was partial. */
export type UnevaluableCount =
  | { readonly state: 'known'; readonly n: number; readonly reasons: readonly UnevaluableTally[] }
  | { readonly state: 'withheld'; readonly reason: 'population-incomplete' };

/** The would-be members, by id, or withheld with the reason. */
export type WouldBeMembers =
  | { readonly state: 'known'; readonly n: number; readonly userIds: readonly string[] }
  | { readonly state: 'withheld'; readonly reason: StepDownWithheldReason };

/** The preview's step-down, every row known or withheld. */
export interface StepDown {
  /** Rows evaluated. Stated even when the walk was partial ("Checked N"). */
  readonly checked: number;
  /** Candidates the condition matches. */
  readonly matches: PreviewCount<'population-incomplete'>;
  /** Candidates the evaluator could not decide, by reason. */
  readonly unevaluable: UnevaluableCount;
  /** Matches whose status the rule does not reach. */
  readonly notInStatusScope: PreviewCount;
  /** In-scope matches named by the rule's exclusion list. */
  readonly excluded: PreviewCount;
  /** Who the rule would place. */
  readonly wouldBe: WouldBeMembers;
  /** Info: matches whose user type is not the org default. Not subtracted. */
  readonly customType: PreviewCount<StepDownWithheldReason | UserTypeWithheldReason>;
}

const withheld = <R extends string>(reason: R) => ({ state: 'withheld', reason }) as const;
const known = (n: number) => ({ state: 'known', n }) as const;

/** Rows with duplicate users dropped, first occurrence kept. */
function distinctRows(rows: readonly PreviewRow[]): PreviewRow[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.user.id)) return false;
    seen.add(row.user.id);
    return true;
  });
}

/** Unevaluable reasons with their counts, most common first, then by code. */
function tallyReasons(rows: readonly PreviewRow[]): UnevaluableTally[] {
  const counts = new Map<RuleUnevaluableReason, number>();
  for (const { result } of rows) {
    if (result.outcome === 'unevaluable') {
      counts.set(result.reasonCode, (counts.get(result.reasonCode) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([reason, n]) => ({ reason, n }))
    .sort((a, b) => b.n - a.n || a.reason.localeCompare(b.reason));
}

/** The custom-type info count over the matches. */
function customTypeCount(
  matches: readonly PreviewRow[],
  defaultTypeId: string | null,
): PreviewCount<UserTypeWithheldReason> {
  if (defaultTypeId === null) return withheld('default-user-type-not-read');
  let n = 0;
  for (const row of matches) {
    if (row.userTypeId === undefined) return withheld('member-user-type-not-read');
    if (row.userTypeId !== defaultTypeId) n += 1;
  }
  return known(n);
}

/**
 * Walk evaluated candidates down to the would-be members.
 *
 * @param input - See {@link StepDownInput}.
 * @returns Every step-down row, known or withheld with a reason code.
 */
export function stepDown(input: StepDownInput): StepDown {
  const rows = distinctRows(input.rows);
  const checked = rows.length;

  if (!input.complete) {
    const reason = 'population-incomplete' as const;
    return {
      checked,
      matches: withheld(reason),
      unevaluable: withheld(reason),
      notInStatusScope: withheld(reason),
      excluded: withheld(reason),
      wouldBe: withheld(reason),
      customType: withheld(reason),
    };
  }

  const matches = rows.filter((row) => row.result.outcome === 'match');
  const reasons = tallyReasons(rows);
  const unevaluableN = reasons.reduce((sum, tally) => sum + tally.n, 0);
  const head = {
    checked,
    matches: known(matches.length),
    unevaluable: { state: 'known', n: unevaluableN, reasons } as const,
    // Info about rows already asserted as matches, so the unevaluable rows do
    // not reach it: it says nothing about who would be placed.
    customType: customTypeCount(matches, input.defaultUserTypeId),
  };

  const below = (reason: StepDownWithheldReason): StepDown => ({
    ...head,
    notInStatusScope: withheld(reason),
    excluded: withheld(reason),
    wouldBe: withheld(reason),
  });
  if (unevaluableN > 0) return below('unevaluable-rows');
  if (input.statusScope.status === 'pending') return below('status-scope-unverified');

  const scope: ReadonlySet<UserStatus> = new Set(input.statusScope.value);
  const inScope = matches.filter((row) => scope.has(row.user.status));
  const placed = inScope.filter((row) => !input.excludedUserIds.has(row.user.id));
  const userIds = placed.map((row) => row.user.id);
  return {
    ...head,
    notInStatusScope: known(matches.length - inScope.length),
    excluded: known(inScope.length - placed.length),
    wouldBe: { state: 'known', n: userIds.length, userIds },
  };
}

/** Why the joiners or the whole leavers list is withheld. A code; the sentence is copy. */
export type GainLoseWithheldReason =
  | StepDownWithheldReason
  /** The target group's roster was not read whole. */
  | 'members-incomplete'
  /** What Okta does with non-matching members after a condition edit is not verified. */
  | 'removal-unverified'
  /** Verified: Okta removes them only at each user's next profile update. */
  | 'removal-deferred-to-user-update'
  /** Verified: Okta keeps them. */
  | 'okta-keeps-members';

/** Why one current member's departure cannot be predicted. */
export type MemberLossUndeterminedReason =
  /** Okta's `group-rules` embed said nothing about this membership. */
  | 'membership-attribution-unknown'
  /** Another active rule on the group could not be evaluated for this user. */
  | 'rule-unevaluable-after';

/** One current member of the target group, with Okta's rule credit for the membership. */
export interface CurrentMember {
  readonly userId: string;
  /** From the roster's `expand=group-rules` embed (`readEmbeddedGroupRules`). */
  readonly ruleCredit: MemberRuleAttribution;
}

/** Everything {@link gainLose} needs. */
export interface GainLoseInput {
  /** {@link StepDown.wouldBe} for the edited condition. */
  readonly wouldBe: WouldBeMembers;
  /** The target group's members. */
  readonly currentMembers: readonly CurrentMember[];
  /** Whether `currentMembers` is the whole roster. */
  readonly membersComplete: boolean;
  /** The rule being edited. */
  readonly ruleId: string;
  /** `RULE_CONDITION_FACTS.conditionEditRemovesNonMatching.state`, or a test's variant. */
  readonly removal: FactState<NonMatchingRemoval>;
  /**
   * Whether any **other** active rule targeting the group matches this user. The
   * caller evaluates them; `unevaluable` keeps the departure undetermined.
   */
  readonly otherActiveRuleMatches: (userId: string) => RuleMatchOutcome;
}

/** Users the edit adds to the group, asserted, or withheld. */
export type Gain =
  | { readonly state: 'known'; readonly userIds: readonly string[] }
  | { readonly state: 'withheld'; readonly reason: GainLoseWithheldReason };

/** One member whose departure cannot be predicted, and why. */
export interface UndeterminedLoss {
  readonly userId: string;
  readonly reason: MemberLossUndeterminedReason;
}

/**
 * Users the edit removes from the group. `predicted` asserts `leaving` and names
 * every member it could not decide in `undetermined`; `withheld` predicts nothing.
 */
export type Loss =
  | {
      readonly state: 'predicted';
      readonly leaving: readonly string[];
      readonly undetermined: readonly UndeterminedLoss[];
    }
  | { readonly state: 'withheld'; readonly reason: GainLoseWithheldReason };

/** Joiners and leavers for one target group. */
export interface GainLose {
  readonly gain: Gain;
  readonly lose: Loss;
}

/** The removal fact's verdict as a gate: `null` when losses may be predicted. */
function removalGate(removal: FactState<NonMatchingRemoval>): GainLoseWithheldReason | null {
  if (removal.status === 'pending') return 'removal-unverified';
  switch (removal.value) {
    case 'removed-on-reactivate':
      return null;
    case 'removed-on-next-user-update':
      return 'removal-deferred-to-user-update';
    case 'kept':
      return 'okta-keeps-members';
  }
}

/**
 * Compare the would-be members with a target group's current roster.
 *
 * @param input - See {@link GainLoseInput}.
 * @returns Joiners (asserted or withheld) and leavers (predicted per member, or
 *   withheld with a reason code).
 */
export function gainLose(input: GainLoseInput): GainLose {
  const { wouldBe } = input;
  if (wouldBe.state === 'withheld') {
    return { gain: withheld(wouldBe.reason), lose: withheld(wouldBe.reason) };
  }
  if (!input.membersComplete) {
    return { gain: withheld('members-incomplete'), lose: withheld('members-incomplete') };
  }

  const memberIds = new Set(input.currentMembers.map((member) => member.userId));
  const gain: Gain = {
    state: 'known',
    userIds: wouldBe.userIds.filter((userId) => !memberIds.has(userId)),
  };

  const gate = removalGate(input.removal);
  if (gate !== null) return { gain, lose: withheld(gate) };

  const placed = new Set(wouldBe.userIds);
  const leaving: string[] = [];
  const undetermined: UndeterminedLoss[] = [];
  for (const { userId, ruleCredit } of input.currentMembers) {
    if (placed.has(userId)) continue;
    // Okta said nothing: the membership may be this rule's or may be direct.
    if (ruleCredit.state === 'unknown') {
      undetermined.push({ userId, reason: 'membership-attribution-unknown' });
      continue;
    }
    // Direct, or credited only to other rules: this edit cannot take it away.
    if (ruleCredit.state === 'no-rules') continue;
    if (!ruleCredit.rules.some((rule) => rule.id === input.ruleId)) continue;

    const other = input.otherActiveRuleMatches(userId);
    if (other === 'match') continue;
    if (other === 'unevaluable') {
      undetermined.push({ userId, reason: 'rule-unevaluable-after' });
      continue;
    }
    leaving.push(userId);
  }
  return { gain, lose: { state: 'predicted', leaving, undetermined } };
}
