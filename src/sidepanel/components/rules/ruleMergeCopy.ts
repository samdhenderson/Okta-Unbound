/**
 * @module sidepanel/components/rules/ruleMergeCopy
 * @description Every sentence the merge flow states, built from codes and
 * measured facts — never branched on (`docs/claims.md`).
 *
 * Pure, so the Duplicates rung, the merge verb and the user guide's re-staged
 * confirm all say the same thing. Members sentences come from
 * `shared/rules/ruleTargetFacts`, which holds both variants behind the facts
 * pending verification.
 */
import type { PreflightRow, VerbPreflight } from '../../selection/verbs/types';
import type { DuplicateSet, KeptReason, MergeBlock } from '../../../shared/rules/duplicateSets';
import type { MergeRefusal, RuleMergePlan } from '../../../shared/rules/ruleMerge';
import { MAX_RULE_NAME_LENGTH, MAX_RULE_TARGETS } from '../../../shared/rules/ruleTargets';
import { retireConsequence } from '../../../shared/rules/ruleTargetFacts';
import { pluralNoun } from '../../../shared/utils/plural';

/** Look a group's display name up; `undefined` when this view has none. */
export type GroupNameLookup = (groupId: string) => string | undefined;

/** `1 rule`, `2 rules`. */
export const ruleCount = (n: number): string => `${n} ${pluralNoun(n, 'rule')}`;

/** `1 group`, `2 groups`. */
export const groupCount = (n: number): string => `${n} ${pluralNoun(n, 'group')}`;

/** Names joined for a sentence: `A`, `A and B`, `A, B and C`. */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The merge confirm's reversal line: retiring a rule has no undo. */
export const MERGE_REVERSAL = 'This cannot be undone from here. A restored rule gets a new id.';

/** The merge verb's confirm control. */
export const mergeVerbLabel = (retireCount: number): string =>
  `Merge and retire ${ruleCount(retireCount)}`;

/** The merge confirm's title. */
export const mergeVerbTitle = (keptName: string, setSize: number): string =>
  `Merge ${setSize} rules into ${keptName}`;

/** The retry verb's confirm control — the retire half alone. */
export const retryVerbLabel = (retireCount: number): string => `Retire ${ruleCount(retireCount)}`;

/** The retry confirm's title. */
export const retryVerbTitle = (keptName: string): string => `Finish merging into ${keptName}`;

/** The results' follow-up that retries only the rules whose retirement did not land. */
export const retryFollowUpLabel = (names: readonly string[]): string =>
  names.length === 1 ? `Retry retiring ${names[0]}` : `Retry retiring ${ruleCount(names.length)}`;

/**
 * The Duplicates rung's subtitle: how many sets, how many distinct rules they
 * hold, and how many sets can be merged — `3 sets · 7 rules · 2 mergeable`.
 */
export function duplicatesMeta(sets: readonly DuplicateSet[]): string {
  const rules = new Set(sets.flatMap((set) => set.rules.map((rule) => rule.id))).size;
  const mergeable = sets.filter((set) => set.kind === 'mergeable').length;
  return `${sets.length} ${pluralNoun(sets.length, 'set')} · ${ruleCount(rules)} · ${mergeable} mergeable`;
}

/**
 * Why the kept rule is the default, on its row. `null` for a rule the reader
 * picked: the choice is theirs, and no reason is invented for it.
 *
 * @param reason - The default's reason code.
 * @param rivals - How many other rules the reason was decided against.
 */
export function keptReasonCopy(reason: KeptReason, rivals: number): string {
  switch (reason) {
    case 'only-active':
      return 'Kept: the only Active rule.';
    case 'active-oldest':
      return rivals === 1 ? 'Kept: Active, and older.' : 'Kept: Active, and the oldest.';
    case 'oldest':
      return rivals === 1 ? 'Kept: the older rule.' : 'Kept: the oldest rule.';
    case 'only-keepable':
      return 'Kept: the others are Broken, and Okta only deletes a Broken rule.';
    case 'first-listed':
      return 'Kept: first in the list. Status and age do not separate them.';
  }
}

/**
 * Why a merge cannot be offered, as one sentence.
 *
 * @param block - The code.
 * @param context - The facts the sentence states: the typed name, the union
 *   size, and the rule already holding the name when there is one.
 */
export function mergeBlockCopy(
  block: MergeBlock,
  context: { name?: string; unionSize: number; holder?: string },
): string {
  switch (block) {
    case 'no-keepable':
      return 'Every rule here is Broken, and Okta only deletes a Broken rule, so none can keep the merged groups.';
    case 'over-limit':
      return `Merged, this rule would hold ${context.unionSize} target groups. A rule holds at most ${MAX_RULE_TARGETS}.`;
    case 'name-empty':
      return 'A rule needs a name.';
    case 'name-too-long':
      return `Okta allows ${MAX_RULE_NAME_LENGTH} characters; this is ${context.name?.length ?? 0}.`;
    case 'name-taken':
      return context.holder
        ? `${context.holder} already has this name. Okta checks names when the kept rule is saved, before any rule is retired.`
        : 'Another rule already has this name.';
  }
}

/**
 * The confirm's refusal sentence when the fresh read stops the merge.
 *
 * @param refusal - The planner's refusal.
 */
export function mergeRefusalCopy(refusal: MergeRefusal): string {
  switch (refusal.kind) {
    case 'not-identical':
      return 'These rules no longer share one condition and the same exclusions, so merging them would change who is matched. Nothing has been changed.';
    case 'missing-kept':
      return 'The rule to keep was not among the rules read, so nothing has been changed.';
    case 'blocked':
      switch (refusal.reason) {
        case 'broken':
          return 'The rule to keep is Broken, and Okta accepts only a delete for it. Nothing has been changed.';
        case 'zero':
          return 'None of these rules has a target group, so there is nothing to merge. Nothing has been changed.';
        case 'over-limit':
          return `Merged, the kept rule would hold more than ${MAX_RULE_TARGETS} target groups. Nothing has been changed.`;
        case 'name-empty':
        case 'name-too-long':
        case 'name-taken':
          return 'Okta would refuse the new name as it stands now. Nothing has been changed; go back and choose another.';
      }
  }
}

/** One target-group row of the confirm. */
function groupRow(id: string, nameOf: GroupNameLookup, added: boolean): PreflightRow {
  const label = nameOf(id);
  return {
    id,
    ...(label ? { label } : {}),
    ...(added ? { tone: 'added' as const, badge: 'New' } : {}),
  };
}

/**
 * The merge confirm, from the plan the preflight measured.
 *
 * @param plan - The fresh plan.
 * @param nameOf - Group-name lookup for the target rows.
 * @returns The preflight the confirm renders; its `payload` is the plan.
 */
export function mergePreflight(plan: RuleMergePlan, nameOf: GroupNameLookup): VerbPreflight {
  const { kept, edit, retire } = plan;
  const keptName = edit?.name ?? kept.name;
  const lines = [`Keeping ${kept.name} (${kept.id})`];
  if (edit?.renamed) lines.push(`Renamed: ${kept.name} → ${edit.name}`);

  const added = new Set(plan.added);
  const targetsNote = !edit
    ? `${kept.name} already has every target group, so it is not changed.`
    : kept.status === 'ACTIVE'
      ? `${kept.name} pauses while its groups are saved. Users who are new or changed in that time aren’t evaluated until it resumes.`
      : undefined;

  return {
    cost: plan.cost,
    items: plan.cost.writes,
    lines,
    sections: [
      {
        id: 'targets',
        heading: 'Target groups',
        rows: plan.union.map((id) => groupRow(id, nameOf, added.has(id))),
        ...(targetsNote ? { note: targetsNote } : {}),
      },
      {
        id: 'retire',
        heading: `Retiring ${ruleCount(retire.length)}`,
        rows: retire.map((rule) => ({ id: rule.id, label: rule.name })),
        note: retireConsequence(joinNames(retire.map((rule) => rule.name)), keptName),
      },
    ],
    payload: plan,
  };
}
