/**
 * @module sidepanel/hooks/useUnpinUndo
 * @description Unpin from Home with a short way back.
 *
 * @remarks
 * - The pin is released at once (the rail, the working set and every other surface see it
 *   gone), and for {@link UNDO_WINDOW_MS} the card offers Undo, which puts the same entry back
 *   at the position it held.
 * - Nothing is deferred or held in flight, so closing the panel mid-window loses nothing but
 *   the offer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkingSetRef } from '../../shared/storage/workingSetStore';

/** How long Undo is offered after an unpin. */
export const UNDO_WINDOW_MS = 5000;

/** What {@link useUnpinUndo} reads and writes. */
export interface UnpinTarget {
  /** The org's pins, in order. */
  pinned: WorkingSetRef[];
  /** Release one entity. */
  forget: (kind: WorkingSetRef['kind'], id: string) => void;
  /** Put a released pin back at its position. */
  restorePin: (ref: WorkingSetRef, index: number) => void;
}

/** What {@link useUnpinUndo} returns. */
export interface UnpinUndo {
  /** The pin just released, while Undo is on offer; `null` otherwise. */
  released: WorkingSetRef | null;
  /** Release a pin and offer Undo. */
  unpin: (ref: WorkingSetRef) => void;
  /** Put the released pin back. */
  undo: () => void;
  /** Withdraw the offer. */
  dismiss: () => void;
}

/**
 * Unpin with Undo.
 *
 * @param target - The working set to release from and restore into.
 */
export function useUnpinUndo({ pinned, forget, restorePin }: UnpinTarget): UnpinUndo {
  const [released, setReleased] = useState<{ ref: WorkingSetRef; index: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clearTimer, []);

  const dismiss = useCallback(() => {
    clearTimer();
    setReleased(null);
  }, []);

  const unpin = useCallback(
    (ref: WorkingSetRef) => {
      const index = pinned.findIndex((entry) => entry.kind === ref.kind && entry.id === ref.id);
      if (index < 0) return;
      forget(ref.kind, ref.id);
      clearTimer();
      setReleased({ ref: pinned[index], index });
      timer.current = setTimeout(() => {
        timer.current = null;
        setReleased(null);
      }, UNDO_WINDOW_MS);
    },
    [pinned, forget],
  );

  const undo = useCallback(() => {
    if (!released) return;
    restorePin(released.ref, released.index);
    dismiss();
  }, [released, restorePin, dismiss]);

  return { released: released?.ref ?? null, unpin, undo, dismiss };
}
