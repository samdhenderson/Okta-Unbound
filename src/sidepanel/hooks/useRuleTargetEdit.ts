/**
 * @module sidepanel/hooks/useRuleTargetEdit
 * @description The staged draft behind the rule card's *Edit groups*: which
 * target groups are kept, added and removed, the list that leaves, and why it
 * cannot be saved yet.
 *
 * Pure UI state — nothing here reads or writes Okta. The run that saves a draft
 * is `components/rules/useRuleTargetRun`, which re-reads the rule and plans the
 * write with `shared/rules/ruleTargets.planTargetEdit`. The block computed here
 * is the editor's own early answer from the loaded rule, so the footer can say
 * why there is nothing to review **before** anything is spent; the run's plan
 * repeats every check against the fresh read.
 *
 * A removed group stays in the list, struck through, until it is put back or the
 * draft is saved — a removal the reader cannot see is one they cannot undo.
 */
import { useCallback, useMemo, useState } from 'react';
import type { FormattedRule } from '../../shared/types';
import { MAX_RULE_TARGETS, sameGroupSet, type BlockReason } from '../../shared/rules/ruleTargets';

/** One target group as the editor knows it. */
export interface TargetGroup {
  /** Okta group id. */
  id: string;
  /** Display name, when one was loaded. Absent is stated, never replaced by the id. */
  name?: string;
  /**
   * Set when the rule's loader established that the group no longer exists in
   * Okta (D-061). Only a kept or removed row can carry it.
   */
  missing?: boolean;
}

/** Where one row stands in the draft. */
export type TargetRowChange = 'kept' | 'added' | 'removed';

/** One row of the editor, in display order: the rule's own groups, then additions. */
export interface TargetRow {
  group: TargetGroup;
  change: TargetRowChange;
}

/**
 * The block the editor can determine from the loaded rule alone. A subset of
 * {@link BlockReason}: the name checks belong to a rename, which this editor
 * does not offer.
 */
export type EditBlock = Extract<BlockReason, 'broken' | 'zero' | 'over-limit' | 'unchanged'>;

/** A seed for a story or a test — the draft as if the reader had already staged it. */
export interface RuleTargetEditSeed {
  editMode?: boolean;
  added?: readonly TargetGroup[];
  removedIds?: readonly string[];
}

/** What {@link useRuleTargetEdit} returns. */
export interface RuleTargetEdit {
  /** Whether the card is in edit mode. */
  editMode: boolean;
  /** Every row, in display order. */
  rows: readonly TargetRow[];
  /** Groups staged to add, in the order they were picked. */
  added: readonly TargetGroup[];
  /** Groups staged to remove, in the rule's order. */
  removed: readonly TargetGroup[];
  /** The rule's target group ids as they would be saved. */
  nextGroupIds: readonly string[];
  /** Why the draft cannot be reviewed, or `null` when it can. */
  blockedReason: EditBlock | null;
  /** Ids already on the rule or staged, so a picker can leave them out. */
  takenIds: ReadonlySet<string>;
  /** Display names for every id the draft mentions, keyed by id. */
  names: Readonly<Record<string, string>>;
  /** Enter edit mode. */
  begin: () => void;
  /** Leave edit mode, dropping anything staged. */
  end: () => void;
  /** Drop everything staged, staying in edit mode. */
  discard: () => void;
  /** Stage a group to add. A group already on the rule or staged is ignored. */
  add: (group: TargetGroup) => void;
  /** Stage a removal, or unstage an addition. */
  remove: (groupId: string) => void;
  /** Put a staged removal back. */
  restore: (groupId: string) => void;
}

/**
 * The rule's own targets, named where the loader named them.
 *
 * A `groupNames` entry equal to the id is the formatter's "unresolved" marker,
 * not a name, so it is dropped rather than shown as one.
 */
function ruleTargets(rule: FormattedRule): TargetGroup[] {
  return rule.groupIds.map((id, index) => {
    const listed = rule.groupNames?.[index];
    const name = listed && listed !== id ? listed : rule.allGroupNamesMap?.[id];
    const missing = rule.missingGroupIds?.includes(id) ?? false;
    return { id, ...(name ? { name } : {}), ...(missing ? { missing } : {}) };
  });
}

/**
 * Why a draft cannot be reviewed, checked in `planTargetEdit`'s order.
 *
 * @param status - The rule's loaded status.
 * @param currentIds - Its loaded target ids.
 * @param nextIds - The ids the draft would save.
 */
export function editBlock(
  status: FormattedRule['status'],
  currentIds: readonly string[],
  nextIds: readonly string[],
): EditBlock | null {
  if (status === 'INVALID') return 'broken';
  if (nextIds.length === 0) return 'zero';
  if (nextIds.length > MAX_RULE_TARGETS) return 'over-limit';
  if (sameGroupSet(currentIds, nextIds)) return 'unchanged';
  return null;
}

/**
 * Hold one rule's target-group draft.
 *
 * Mount it keyed by the rule id, so a different rule starts with a clean draft.
 *
 * @param rule - The rule on screen, as loaded.
 * @param seed - An initial draft, for a story or a test. Read once.
 */
export function useRuleTargetEdit(rule: FormattedRule, seed?: RuleTargetEditSeed): RuleTargetEdit {
  const [editMode, setEditMode] = useState(seed?.editMode ?? false);
  const [added, setAdded] = useState<readonly TargetGroup[]>(seed?.added ?? []);
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(
    () => new Set(seed?.removedIds ?? []),
  );

  const current = useMemo(() => ruleTargets(rule), [rule]);

  const derived = useMemo(() => {
    const currentIds = current.map((group) => group.id);
    const onRule = new Set(currentIds);
    // A staged addition the rule has since gained (a reload after a save) is no
    // longer an addition; it is a kept row.
    const stillAdded = added.filter((group) => !onRule.has(group.id));
    const removed = current.filter((group) => removedIds.has(group.id));
    const rows: TargetRow[] = [
      ...current.map((group) => ({
        group,
        change: (removedIds.has(group.id) ? 'removed' : 'kept') as TargetRowChange,
      })),
      ...stillAdded.map((group) => ({ group, change: 'added' as const })),
    ];
    const nextGroupIds = [
      ...currentIds.filter((id) => !removedIds.has(id)),
      ...stillAdded.map((group) => group.id),
    ];
    const names: Record<string, string> = {};
    for (const group of [...current, ...stillAdded]) if (group.name) names[group.id] = group.name;
    return {
      rows,
      added: stillAdded,
      removed,
      nextGroupIds,
      names,
      takenIds: new Set([...currentIds, ...stillAdded.map((group) => group.id)]),
      blockedReason: editBlock(rule.status, currentIds, nextGroupIds),
    };
  }, [current, added, removedIds, rule.status]);

  const discard = useCallback(() => {
    setAdded([]);
    setRemovedIds(new Set());
  }, []);

  const begin = useCallback(() => setEditMode(true), []);

  const end = useCallback(() => {
    setEditMode(false);
    setAdded([]);
    setRemovedIds(new Set());
  }, []);

  const add = useCallback(
    (group: TargetGroup) => {
      if (current.some((kept) => kept.id === group.id)) {
        // Picking a group the rule already has, staged for removal, puts it back.
        setRemovedIds((prev) => {
          if (!prev.has(group.id)) return prev;
          const next = new Set(prev);
          next.delete(group.id);
          return next;
        });
        return;
      }
      setAdded((prev) => (prev.some((staged) => staged.id === group.id) ? prev : [...prev, group]));
    },
    [current],
  );

  const remove = useCallback(
    (groupId: string) => {
      if (current.some((group) => group.id === groupId)) {
        setRemovedIds((prev) => new Set(prev).add(groupId));
        return;
      }
      setAdded((prev) => prev.filter((group) => group.id !== groupId));
    },
    [current],
  );

  const restore = useCallback((groupId: string) => {
    setRemovedIds((prev) => {
      const next = new Set(prev);
      next.delete(groupId);
      return next;
    });
  }, []);

  return { editMode, ...derived, begin, end, discard, add, remove, restore };
}
