/**
 * @module sidepanel/components/rules/builder/useRuleConditionUndo
 * @description The builder's **Undo** after a save: the history's own confirm
 * (`AuditLogUndoModal`) over the entry the save recorded, run through `useUndoAction` exactly
 * as the History tab runs it.
 *
 * @remarks
 * - There is one path for every undo of a rule definition, so the confirm the builder shows is
 *   the one the History tab shows. It states the definition going back and that memberships
 *   already granted are not recalled.
 * - A drift refusal keeps the dialog open, because the explanation is the dialog. A failure
 *   shows in it as `danger`.
 * - A finished undo closes the dialog, reloads the rules and states the outcome once.
 * - It logs nothing.
 *
 * @see docs/rule-builder.md
 */
import type { UndoAction } from '../../../../shared/undoTypes';
import { useUndoAction } from '../../../hooks/useUndoAction';
import { useUndoConfirm, type SettledUndoOutcome } from '../../../hooks/useUndoConfirm';
import type { AlertMessageData } from '../../shared';
import type { AuditLogUndoModalProps } from '../../AuditLogUndoModal';

/** Options for {@link useRuleConditionUndo}. */
export interface UseRuleConditionUndoOptions {
  /** The connected Okta tab the restoring write is scoped to. */
  targetTabId: number | null;
  /** Called once an undo wrote something, so the loaded rules are re-read. */
  onUndone: () => void;
}

/** What {@link useRuleConditionUndo} returns. */
export interface RuleConditionUndo {
  /** Open the confirm over a recorded entry. */
  open: (entry: UndoAction) => void;
  /** Spread onto `AuditLogUndoModal`. */
  modal: AuditLogUndoModalProps;
  /** The finished undo's outcome, stated once; `null` when there is none. */
  notice: AlertMessageData | null;
  /** Dismiss {@link RuleConditionUndo.notice}. */
  dismissNotice: () => void;
}

/** The sentence a settled, non-refused undo leaves behind. */
function noticeOf(outcome: SettledUndoOutcome): AlertMessageData {
  switch (outcome.kind) {
    case 'undone':
      if (outcome.ruleStatus === 'paused') {
        return {
          type: 'warning',
          text: 'The previous definition is back. Activating the rule again was rejected, so it is inactive and adds no one until it is activated.',
        };
      }
      if (outcome.ruleStatus === 'unknown') {
        return {
          type: 'warning',
          text: 'The previous definition is back. Activating the rule again was not confirmed. Reload the rule to check whether it is active.',
        };
      }
      return { type: 'success', text: 'The previous definition is back.' };
    case 'already-undone':
      return { type: 'info', text: 'This save has already been undone. Nothing was written.' };
    case 'not-undoable':
      return { type: 'info', text: outcome.reason };
  }
}

/**
 * Drive the builder's undo confirm.
 *
 * @param options - See {@link UseRuleConditionUndoOptions}.
 */
export function useRuleConditionUndo({
  targetTabId,
  onUndone,
}: UseRuleConditionUndoOptions): RuleConditionUndo {
  const { undo, undoingActionId } = useUndoAction({ targetTabId });
  return useUndoConfirm({
    undo,
    undoingActionId,
    toNotice: noticeOf,
    onSettled: (outcome) => {
      if (outcome.kind === 'undone') onUndone();
    },
  });
}
