/**
 * @module sidepanel/hooks/useUndoConfirm.test
 * @description The undo confirm contract both the History tab and the rule
 * builder rely on: drift keeps the dialog open, a failure shows in it, a
 * settled undo closes it and states the caller's notice once.
 */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { UndoAction } from '../../shared/undoTypes';
import type { UndoOutcome } from './useUndoAction';
import { useUndoConfirm } from './useUndoConfirm';

const entry = { id: 'act-1' } as UndoAction;

const undone: UndoOutcome = {
  kind: 'undone',
  restored: 2,
  skipped: 0,
  unit: 'attribute',
  actionId: 'act-2',
};

function setup(outcome: UndoOutcome) {
  const undo = vi.fn().mockResolvedValue(outcome);
  const onSettled = vi.fn();
  const view = renderHook(() =>
    useUndoConfirm({
      undo,
      undoingActionId: null,
      toNotice: (settled) => ({ type: 'info', text: `settled:${settled.kind}` }),
      onSettled,
    }),
  );
  return { ...view, undo, onSettled };
}

describe('useUndoConfirm', () => {
  it('keeps the dialog open and names the drifted attributes on a refusal', async () => {
    const { result, onSettled } = setup({ kind: 'drifted', attributeNames: ['title'] });
    act(() => result.current.open(entry));
    await act(async () => result.current.modal.onConfirm());

    expect(result.current.modal.action).toBe(entry);
    expect(result.current.modal.drifted).toEqual(['title']);
    expect(result.current.notice).toBeNull();
    expect(onSettled).not.toHaveBeenCalled();
  });

  it('keeps the dialog open and carries the message on a failure', async () => {
    const { result, onSettled } = setup({ kind: 'failed', error: 'Okta said no' });
    act(() => result.current.open(entry));
    await act(async () => result.current.modal.onConfirm());

    expect(result.current.modal.action).toBe(entry);
    expect(result.current.modal.error).toBe('Okta said no');
    expect(onSettled).not.toHaveBeenCalled();
  });

  it('closes the dialog, states the caller notice and reports the outcome on success', async () => {
    const { result, onSettled } = setup(undone);
    act(() => result.current.open(entry));
    await act(async () => result.current.modal.onConfirm());

    expect(result.current.modal.action).toBeNull();
    expect(result.current.notice).toEqual({ type: 'info', text: 'settled:undone' });
    expect(onSettled).toHaveBeenCalledWith(undone);

    act(() => result.current.dismissNotice());
    expect(result.current.notice).toBeNull();
  });

  it('clears a previous notice when a new confirm opens', async () => {
    const { result } = setup(undone);
    act(() => result.current.open(entry));
    await act(async () => result.current.modal.onConfirm());
    act(() => result.current.open(entry));

    expect(result.current.notice).toBeNull();
  });
});
