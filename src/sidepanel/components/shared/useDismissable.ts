/**
 * @module sidepanel/components/shared/useDismissable
 * @description The three ways a non-modal overlay (`Popover`, `Menu`) closes:
 * Escape, a pointer-down outside it, and focus leaving it.
 *
 * It owns closing only. Where focus goes afterwards is
 * {@link module:sidepanel/components/shared/useFocusReturn}'s job, so a close
 * from any of the three paths hands focus back by the same rule.
 *
 * The trigger counts as inside: a pointer-down on the button that toggles the
 * overlay must not close it a moment before the click reopens it.
 */
import type React from 'react';
import { useCallback, useEffect, useEffectEvent } from 'react';

/** Options for {@link useDismissable}. */
export interface UseDismissableOptions {
  /** The overlay's own element. */
  containerRef: React.RefObject<HTMLElement | null>;
  /** The control that opened the overlay; treated as part of it. */
  triggerRef?: React.RefObject<HTMLElement | null>;
  /** Close the overlay. */
  onDismiss: () => void;
}

/** Handlers to spread on the overlay's container. */
export interface DismissableHandlers {
  /** Closes on Escape, and keeps the Escape from reaching an enclosing `Modal`. */
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
  /** Closes when focus moves to an element outside the overlay and its trigger. */
  onBlur: (event: React.FocusEvent<HTMLElement>) => void;
}

/** Whether `node` sits inside the overlay or its trigger. */
function isInside(
  node: Node | null,
  containerRef: React.RefObject<HTMLElement | null>,
  triggerRef: React.RefObject<HTMLElement | null> | undefined,
): boolean {
  if (!node) return false;
  return Boolean(containerRef.current?.contains(node) || triggerRef?.current?.contains(node));
}

/**
 * Close a non-modal overlay on Escape, an outside pointer-down, or focus leaving.
 *
 * Focus moving to nothing (`relatedTarget` is `null` — the window lost focus, or
 * a click landed on inert page) is not a dismissal; the pointer-down listener
 * already covers the click.
 *
 * @param open - Whether the overlay is open; the document listener exists only while it is.
 * @param options - See {@link UseDismissableOptions}.
 * @returns Handlers to spread on the overlay's container.
 */
export function useDismissable(open: boolean, options: UseDismissableOptions): DismissableHandlers {
  const { containerRef, triggerRef, onDismiss } = options;

  const dismissOutside = useEffectEvent((target: Node | null) => {
    if (!isInside(target, containerRef, triggerRef)) onDismiss();
  });

  useEffect(() => {
    if (!open) return;
    const handle = (event: PointerEvent) => dismissOutside(event.target as Node | null);
    // Capture, so a child that stops propagation cannot keep the overlay open.
    document.addEventListener('pointerdown', handle, true);
    return () => document.removeEventListener('pointerdown', handle, true);
  }, [open]);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onDismiss();
    },
    [onDismiss],
  );

  const onBlur = useCallback(
    (event: React.FocusEvent<HTMLElement>) => {
      const next = event.relatedTarget as Node | null;
      if (next && !isInside(next, containerRef, triggerRef)) onDismiss();
    },
    [containerRef, triggerRef, onDismiss],
  );

  return { onKeyDown, onBlur };
}
