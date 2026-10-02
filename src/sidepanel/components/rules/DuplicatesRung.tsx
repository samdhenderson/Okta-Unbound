/**
 * @module sidepanel/components/rules/DuplicatesRung
 * @description The Rules tab's **Duplicates** rung: every set of rules that
 * share a condition, pushed from the list strip's **View duplicates**.
 *
 * A pushed rung rather than a modal or an inline panel, so back returns to the
 * list with its scroll and filter, and **View** on a member pushes that rule's
 * detail on top of this rung. One card per set:
 *
 * - **Mergeable** (same condition, same exclusions) — `DuplicateSetCard`: pick
 *   the kept rule, optionally rename it, read what it gains, **Review merge**.
 * - **Not mergeable** (same condition, different exclusions) — the exact
 *   difference, rule by rule, and no merge verb at all.
 * - **Merged** — a set merged in this visit, collapsed to what happened, with
 *   `affirm-flash` as it lands.
 *
 * A set keeps its number while the rung is open: a merged set stays *Set 1*
 * after the reload drops it from detection, so the numbering never shifts
 * under the reader.
 *
 * A leaf: it reads nothing and writes nothing. The merge itself is the host's
 * (`hooks/useRuleMerge`), which renders the `VerbRunner` confirm.
 */
import React, { useState } from 'react';
import { AlertMessage, EmptyState } from '../shared';
import type { AlertMessageData } from '../shared';
import type { FormattedRule } from '../../../shared/types';
import type { DuplicateSet } from '../../../shared/rules/duplicateSets';
import type { MergeSetRequest, MergedSummary } from '../../hooks/useRuleMerge';
import DuplicateSetCard from './DuplicateSetCard';
import { ExclusionsDifferCard, MergedSetCard } from './DuplicateSetParts';
import { useDuplicateChoices } from './useDuplicateChoices';
import type { GroupNameLookup } from './ruleMergeCopy';

/** Props for {@link DuplicatesRung}. */
export interface DuplicatesRungProps {
  /** The sets found in the loaded rules (`findDuplicateSets`). */
  sets: readonly DuplicateSet[];
  /** Every loaded rule, for the rename's name-collision check. */
  allRules: readonly FormattedRule[];
  /** Sets merged in this visit (`useRuleMerge`). */
  merged: readonly MergedSummary[];
  /** Group-name lookup; an id with no name shows in mono. */
  groupName: GroupNameLookup;
  /** Push a rule's detail rung over this one. */
  onViewRule: (rule: FormattedRule) => void;
  /**
   * Open the merge confirm for a set. Omitted when no Okta tab is connected:
   * every card then shows its facts and no **Review merge**.
   */
  onReviewMerge?: (request: MergeSetRequest) => void;
  /** A notice about the last merge — the actor that could not be named. */
  notice?: AlertMessageData | null;
  /** Dismiss {@link DuplicatesRungProps.notice}. */
  onDismissNotice?: () => void;
}

/** One card on the rung, in its stable position. */
type Entry = { kind: 'set'; set: DuplicateSet } | { kind: 'merged'; summary: MergedSummary };

/**
 * The Duplicates rung's body.
 *
 * @param props - See {@link DuplicatesRungProps}.
 */
const DuplicatesRung: React.FC<DuplicatesRungProps> = ({
  sets,
  allRules,
  merged,
  groupName,
  onViewRule,
  onReviewMerge,
  notice,
  onDismissNotice,
}) => {
  const choices = useDuplicateChoices(allRules);

  // First-seen order of every set key, adjusted during render so a new set is
  // numbered in the same commit it appears in. A merged summary's key counts as
  // seen too: a reload can drop the merged set from detection before this rung
  // ever numbered it, and the summary must not vanish with it. A merged set was
  // detected before the sets still standing, so it numbers first.
  const [order, setOrder] = useState<readonly string[]>([]);
  const unseen = [
    ...new Set([...merged.map((summary) => summary.setKey), ...sets.map((set) => set.key)]),
  ].filter((key) => !order.includes(key));
  if (unseen.length > 0) setOrder([...order, ...unseen]);

  const mergedByKey = new Map(merged.map((summary) => [summary.setKey, summary]));
  const setByKey = new Map(sets.map((set) => [set.key, set]));
  const entries: { key: string; ordinal: number; entry: Entry }[] = [];
  [...order, ...unseen].forEach((key, index) => {
    const summary = mergedByKey.get(key);
    const set = setByKey.get(key);
    const entry: Entry | null = summary
      ? { kind: 'merged', summary }
      : set
        ? { kind: 'set', set }
        : null;
    if (entry) entries.push({ key, ordinal: index + 1, entry });
  });

  if (entries.length === 0) {
    return (
      <EmptyState
        icon="link"
        title="No duplicate rules"
        description="No two loaded rules share a condition. Reload the rules to check again."
      />
    );
  }

  return (
    <div className="space-y-(--sp-rung)">
      {notice && <AlertMessage message={notice} onDismiss={onDismissNotice} />}
      {entries.map(({ key, ordinal, entry }, index) => {
        if (entry.kind === 'merged') {
          return (
            <MergedSetCard
              key={key}
              ordinal={ordinal}
              keptName={entry.summary.keptName}
              groupTotal={entry.summary.groupCount}
              retiredNames={entry.summary.retiredNames}
              unretiredNames={entry.summary.unretiredNames}
            />
          );
        }
        const { set } = entry;
        if (set.kind === 'exclusions-differ') {
          return (
            <ExclusionsDifferCard
              key={key}
              set={set}
              ordinal={ordinal}
              groupName={groupName}
              onViewRule={onViewRule}
              defaultOpen={index === 0}
            />
          );
        }
        const choice = choices.choiceFor(set);
        const keptId = choice.keptId;
        return (
          <DuplicateSetCard
            key={key}
            set={set}
            ordinal={ordinal}
            choice={choice}
            groupName={groupName}
            defaultOpen={index === 0}
            onKeep={(ruleId) => choices.keep(set, ruleId)}
            onToggleRename={() => choices.toggleRename(set)}
            onDraftChange={(draft) => choices.setDraft(set, draft)}
            onViewRule={onViewRule}
            onReviewMerge={
              onReviewMerge && keptId
                ? () =>
                    onReviewMerge({
                      setKey: set.key,
                      rules: set.rules,
                      ruleIds: [
                        keptId,
                        ...set.rules.filter((r) => r.id !== keptId).map((r) => r.id),
                      ],
                      keptRuleId: keptId,
                      nextName: choice.nextName,
                      takenNames: choice.readiness.takenNames,
                    })
                : undefined
            }
          />
        );
      })}
    </div>
  );
};

export default DuplicatesRung;
