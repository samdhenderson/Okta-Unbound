/**
 * @module sidepanel/hooks/useUndoConfirm
 * @description The confirm flow around an undo, shared by every surface that
 * offers one — the History tab and the rule builder's Undo after a save.
 *
 * One contract, written once: a drift refusal keeps the dialog open (the
 * explanation is the dialog), a failure shows in it as `danger`, and a finished
 * undo closes it and states the outcome once as a notice. The sentence is the
 * caller's: it passes an outcome-to-notice function, so each surface keeps its
 * own copy while the state machine cannot diverge. Logs nothing.
 */
import { useCallback, useState } from 'react';
import type { UndoAction } from '../../shared/undoTypes';
import type { AlertMessageData } from '../components/shared';
import type { AuditLogUndoModalProps } from '../components/AuditLogUndoModal';
import type { UndoOutcome, UseUndoActionReturn } from './useUndoAction';

/** An undo that ran to a conclusion — neither refused for drift nor failed. */
export type SettledUndoOutcome = Exclude<UndoOutcome, { kind: 'drifted' | 'failed' }>;

/** Options for {@link useUndoConfirm}. */
export interface UseUndoConfirmOptions {
  /** The executor, from `useUndoAction`. */
  undo: UseUndoActionReturn['undo'];
  /** The id of the entry being undone right now, from `useUndoAction`; `null` when idle. */
  undoingActionId: UseUndoActionReturn['undoingActionId'];
  /** The sentence a settled undo leaves behind. The caller's copy, not the hook's. */
  toNotice: (outcome: SettledUndoOutcome) => AlertMessageData;
  /** Called once the dialog has closed on a settled undo, e.g. to reload what it changed. */
  onSettled?: (outcome: SettledUndoOutcome) => void;
}

/** What {@link useUndoConfirm} returns. */
export interface UndoConfirm {
  /** Open the confirm over a recorded entry. */
  open: (entry: UndoAction) => void;
  /** Spread onto `AuditLogUndoModal`. */
  modal: AuditLogUndoModalProps;
  /** The finished undo's outcome, stated once; `null` when there is none. */
  notice: AlertMessageData | null;
  /** Dismiss {@link UndoConfirm.notice}. */
  dismissNotice: () => void;
}

/**
 * Drive an undo's confirm dialog: state, callbacks and the modal's props.
 *
 * @param options - See {@link UseUndoConfirmOptions}.
 */
export function useUndoConfirm({
  undo,
  undoingActionId,
  toNotice,
  onSettled,
}: UseUndoConfirmOptions): UndoConfirm {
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
    // A refusal is not an error the admin caused, so only `failed` is `danger`.
    // Drift keeps the dialog open, because the explanation *is* the dialog.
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
    setNotice(toNotice(outcome));
    onSettled?.(outcome);
  }, [pending, undo, close, toNotice, onSettled]);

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
