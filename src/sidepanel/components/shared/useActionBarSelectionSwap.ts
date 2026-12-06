/**
 * @module sidepanel/components/shared/useActionBarSelectionSwap
 * @description The state an `ActionBar` keeps while its action row crossfades into a selection
 * bar: the held count and note, the selection tier's open state, and focus hand-over.
 *
 * @see docs/action-bars.md
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { ActionSelectionBar } from './ActionBarSelection';

export function useActionBarSelectionSwap(
  selectionBar: ActionSelectionBar | undefined,
  tierId: string,
  selectionTierId: string,
) {
  const pageLayerRef = useRef<HTMLDivElement>(null);
  const selectionLayerRef = useRef<HTMLDivElement>(null);
  const selecting = selectionBar?.active ?? false;
  const [selectionTierOpen, setSelectionTierOpen] = useState(false);
  /*
    The count and note the bar shows, held at their last values while it leaves:
    the fade is of the bar the reader was looking at, not of "0 selected".
    Derived during render, not in an effect.
  */
  const [held, setHeld] = useState({ count: selectionBar?.count ?? 0, note: selectionBar?.note });
  if (
    selecting &&
    selectionBar &&
    (held.count !== selectionBar.count || held.note !== selectionBar.note)
  ) {
    setHeld({ count: selectionBar.count, note: selectionBar.note });
  }
  // The bar's tier closes when the bar leaves, so it never reopens on a later tick.
  if (!selecting && selectionTierOpen) setSelectionTierOpen(false);

  /*
    Focus never stays on a control that just went `inert`. Whichever layer is
    leaving, if it (or its tier) held focus, the first control of the arriving
    layer takes it. Layout effect: before paint, so no frame shows focus lost.
  */
  const wasSelecting = useRef(selecting);
  useLayoutEffect(() => {
    if (wasSelecting.current === selecting) return;
    wasSelecting.current = selecting;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return;
    const leaving = selecting ? pageLayerRef.current : selectionLayerRef.current;
    const leavingTier = document.getElementById(selecting ? tierId : selectionTierId);
    if (!leaving?.contains(active) && !leavingTier?.contains(active)) return;
    const arriving = selecting ? selectionLayerRef.current : pageLayerRef.current;
    arriving?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
  }, [selecting, tierId, selectionTierId]);

  return {
    pageLayerRef,
    selectionLayerRef,
    selecting,
    selectionTierOpen,
    setSelectionTierOpen,
    held,
  };
}
