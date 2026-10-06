/**
 * @module sidepanel/components/rules/builder/useRuleConditionUndo
 * @description The builder's **Undo** after a save: the history's own confirm
 * (`AuditLogUndoModal`) over the entry the save recorded, run through
 * `useUndoAction` exactly as the History tab runs it.
 *
 * One path for every undo of a rule definition, so the confirm the builder shows is
 * the one the History tab shows — it states the definition going back and that
 * memberships already granted are not recalled. A drift refusal keeps the dialog open
 * (the explanation is the dialog); a failure shows in it as `danger`; a finished undo
 * closes it, reloads the rules and states the outcome once. Logs nothing.
 */
import { useCallback, useState } from 'react';
import type { UndoAction } from '../../../../shared/undoTypes';
import { useUndoAction, type UndoOutcome } from '../../../hooks/useUndoAction';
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
function noticeOf(outcome: Exclude<UndoOutcome, { kind: 'drifted' | 'failed' }>): AlertMessageData {
  switch (outcome.kind) {
    case 'undone':
      if (outcome.ruleStatus === 'paused') {
        return {
          type: 'warning',
          text: 'The previous definition is back. Resuming the rule was rejected, so it is paused and adds no one until it is resumed.',
        };
      }
      if (outcome.ruleStatus === 'unknown') {
        return {
          type: 'warning',
          text: 'The previous definition is back. Resuming the rule was not confirmed. Reload the rule to check whether it is active.',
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
  const [pending, setPending] = useState<UndoAction | null>(null);
  const [drifted, setDrifted] = useState<readonly string[] | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<AlertMessageData | null>(null);

  const open = useCallback((entry: UndoAction) => {
    setNotice(null);
    setDrifted(undefined);
    setError(undefined);
    setPending(entry);
  }, []);

  const close = useCallback(() => {
    setPending(null);
    setDrifted(undefined);
    setError(undefined);
  }, []);

  const confirm = useCallback(async () => {
    if (!pending) return;
    const outcome = await undo(pending);
    if (outcome.kind === 'drifted') {
      setError(undefined);
      setDrifted(outcome.attributeNames);
      return;
    }
    if (outcome.kind === 'failed') {
      setError(outcome.error);
      return;
    }
    close();
    setNotice(noticeOf(outcome));
    if (outcome.kind === 'undone') onUndone();
  }, [pending, undo, close, onUndone]);

  const dismissNotice = useCallback(() => setNotice(null), []);

  return {
    open,
    modal: {
      action: pending,
      onClose: close,
      onConfirm: () => void confirm(),
      isUndoing: undoingActionId !== null && undoingActionId === pending?.id,
      drifted,
      error,
    },
    notice,
    dismissNotice,
  };
}
