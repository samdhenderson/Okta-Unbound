/**
 * @module sidepanel/components/rules/useDuplicateChoices
 * @description The Duplicates rung's per-set choices: which rule is kept, and whether, and
 * to what, it is renamed.
 *
 * @remarks
 * - Pure UI state; nothing here reads Okta. The default kept rule and the merge's readiness
 *   come from `shared/rules/duplicateSets`.
 * - A rename is checked with the same `renameBlock` the merge planner runs, so the field
 *   says what is wrong while it is typed and the run re-checks it against a fresh read.
 * - Choosing a different kept rule resets the name to that rule's name: a draft typed over
 *   one rule's name is not a name for another.
 */
import { useCallback, useState } from 'react';
import type { FormattedRule } from '../../../shared/types';
import {
  defaultKeptRule,
  mergeReadiness,
  type DuplicateSet,
  type KeptReason,
  type MergeReadiness,
} from '../../../shared/rules/duplicateSets';

/** One set's choices as the card renders them. */
export interface SetChoice {
  /** The kept rule's id, or `null` when no member can be kept. */
  keptId: string | null;
  /** Why it is the default; `null` once the reader picked it themselves. */
  reason: KeptReason | null;
  /** How many rules the reason was decided against. */
  rivals: number;
  /** Whether the rename field is open. */
  renameOpen: boolean;
  /** What the rename field holds. */
  draft: string;
  /** The new name to send, trimmed; `undefined` when not renamed. */
  nextName: string | undefined;
  /** What the merge would do, and why it cannot run. */
  readiness: MergeReadiness;
  /** The loaded rule already holding the typed name, for a `name-taken` sentence. */
  nameHolder: string | undefined;
}

/** What {@link useDuplicateChoices} returns. */
export interface DuplicateChoices {
  /** The choices for one set. */
  choiceFor: (set: DuplicateSet) => SetChoice;
  /** Keep a different rule. Resets the name to its own. */
  keep: (set: DuplicateSet, ruleId: string) => void;
  /** Open or close the rename field. Closing drops the draft. */
  toggleRename: (set: DuplicateSet) => void;
  /** Type into the rename field. */
  setDraft: (set: DuplicateSet, draft: string) => void;
}

/** The stored part of a set's choices. */
interface Stored {
  keptId?: string;
  renameOpen: boolean;
  draft?: string;
}

/**
 * Hold the rung's per-set choices.
 *
 * @param allRules - Every loaded rule, for the rename's collision check.
 */
export function useDuplicateChoices(allRules: readonly FormattedRule[]): DuplicateChoices {
  const [stored, setStored] = useState<Record<string, Stored>>({});

  const choiceFor = useCallback(
    (set: DuplicateSet): SetChoice => {
      const own = stored[set.key];
      const fallback = defaultKeptRule(set.rules);
      // A pick that has dropped out of the set (a reload) falls back to the default.
      const picked = own?.keptId && set.rules.some((rule) => rule.id === own.keptId);
      const keptId = picked ? (own?.keptId ?? null) : (fallback?.ruleId ?? null);
      const kept = set.rules.find((rule) => rule.id === keptId);
      const renameOpen = Boolean(own?.renameOpen && kept);
      const draft = own?.draft ?? kept?.name ?? '';
      const trimmed = draft.trim();
      const nextName = renameOpen && kept && trimmed !== kept.name ? trimmed : undefined;
      const readiness = keptId
        ? mergeReadiness(set, keptId, nextName, allRules)
        : { gains: [], block: 'no-keepable' as const, takenNames: [] };
      const folded = trimmed.toLowerCase();
      const nameHolder =
        readiness.block === 'name-taken'
          ? allRules.find((rule) => rule.id !== keptId && rule.name.trim().toLowerCase() === folded)
              ?.name
          : undefined;
      return {
        keptId,
        reason: picked ? null : (fallback?.reason ?? null),
        rivals: fallback?.rivals ?? 0,
        renameOpen,
        draft,
        nextName,
        readiness,
        nameHolder,
      };
    },
    [stored, allRules],
  );

  const keep = useCallback((set: DuplicateSet, ruleId: string) => {
    const rule = set.rules.find((r) => r.id === ruleId);
    setStored((prev) => ({
      ...prev,
      [set.key]: {
        keptId: ruleId,
        renameOpen: prev[set.key]?.renameOpen ?? false,
        draft: rule?.name,
      },
    }));
  }, []);

  const toggleRename = useCallback((set: DuplicateSet) => {
    setStored((prev) => {
      const own = prev[set.key];
      const open = !own?.renameOpen;
      // Closing drops the draft, so reopening starts from the kept rule's name.
      return { ...prev, [set.key]: { keptId: own?.keptId, renameOpen: open, draft: undefined } };
    });
  }, []);

  const setDraft = useCallback((set: DuplicateSet, draft: string) => {
    setStored((prev) => ({
      ...prev,
      [set.key]: { keptId: prev[set.key]?.keptId, renameOpen: true, draft },
    }));
  }, []);

  return { choiceFor, keep, toggleRename, setDraft };
}
