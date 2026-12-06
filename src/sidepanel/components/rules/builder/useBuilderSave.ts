/**
 * @module sidepanel/components/rules/builder/useBuilderSave
 * @description The builder rung's save wiring: the verb run ({@link useRuleConditionRun}), the
 * "not connected" fact the rung's alert states once, and the Condition section's description,
 * which carries the save gate's reason when there is one to say.
 *
 * @remarks
 * - A saved text becomes the new baseline and clears the draft's undo history, so a save is a
 *   clean break the admin cannot step back across.
 *
 * @see docs/rule-builder.md
 */
import { useMemo } from 'react';
import {
  useRuleConditionRun,
  type RuleConditionRun,
  type UseRuleConditionRunOptions,
} from './useRuleConditionRun';

/** Options for {@link useBuilderSave}. */
export interface UseBuilderSaveOptions extends Omit<UseRuleConditionRunOptions, 'onSaved'> {
  /** Record the saved text as the rule's new baseline. */
  noteSaved: (expression: string) => void;
  /** Clear the draft's undo history, after a save. */
  clearHistory: () => void;
}

/** What {@link useBuilderSave} hands the rung. */
export interface BuilderSave {
  /** The verb run: gate, verbs, basket, undo. */
  saving: RuleConditionRun;
  /** Whether Save is withheld only because no Okta tab is connected. */
  disconnected: boolean;
  /** The Condition section's description, with the gate's reason when it is not `disconnected`. */
  description: string;
}

/**
 * Wire Save and Create for the rung.
 *
 * @param options - See {@link UseBuilderSaveOptions}.
 * @returns The run, the disconnected fact and the section description.
 */
export function useBuilderSave({
  noteSaved,
  clearHistory,
  ...options
}: UseBuilderSaveOptions): BuilderSave {
  const saving = useRuleConditionRun({
    ...options,
    onSaved: (expression) => {
      noteSaved(expression);
      clearHistory();
    },
  });

  // Why Save is not here, said once: it rides the section's own description. Not
  // connected is the rung's alert's to say, so the description leaves it out.
  const disconnected = !saving.gate.offered && saving.gate.reason === 'not-connected';
  const base = options.rule
    ? 'Okta evaluates this against every user in the org.'
    : 'The condition a new rule would evaluate against every user in the org.';
  const description = useMemo(
    () => (saving.notice && !disconnected ? `${base} ${saving.notice}` : base),
    [base, saving.notice, disconnected],
  );
  return { saving, disconnected, description };
}
