/**
 * @module sidepanel/components/shared/useFocusReturn
 * @description The focus half of every overlay's contract: move focus in when
 * it opens, and hand it back to whatever opened it when it closes.
 *
 * Shared by `Modal`, `Popover` and `Menu` so the three cannot drift apart. The
 * return is skipped in exactly one case — focus has already moved somewhere
 * else on purpose (the reader tabbed out of a popover), and yanking it back
 * would undo their move. Focus that died with the overlay (it lands on `<body>`
 * when the focused node unmounts) or still sits inside it is returned.
 */
import type React from 'react';
import { useEffect, useEffectEvent } from 'react';

/** Options for {@link useFocusReturn}. */
export interface UseFocusReturnOptions {
  /** The overlay's own element. Focus inside it at close time is returned. */
  containerRef: React.RefObject<HTMLElement | null>;
  /**
   * Where focus goes back to. Omitted, it is whatever held focus when the
   * overlay opened — `Modal`'s behaviour.
   */
  returnTo?: React.RefObject<HTMLElement | null>;
  /**
   * The element to focus on open. Called once, after the overlay's first
   * commit, so it may read the overlay's refs. Returning nothing leaves focus
   * where it was.
   */
  initialFocus?: () => HTMLElement | null | undefined;
}

/**
 * Focus into an overlay on open, and back to its opener on close.
 *
 * Keyed on `active` alone: the open transition records the opener and focuses
 * in, the close transition (or an unmount while open) returns.
 *
 * @param active - Whether the overlay is open.
 * @param options - See {@link UseFocusReturnOptions}.
 */
export function useFocusReturn(active: boolean, options: UseFocusReturnOptions): void {
  const open = useEffectEvent((): HTMLElement | null => {
    const opener = options.returnTo?.current ?? (document.activeElement as HTMLElement | null);
    options.initialFocus?.()?.focus();
    return opener;
  });

  const close = useEffectEvent((opener: HTMLElement | null): void => {
    const now = document.activeElement;
    const container = options.containerRef.current;
    // The reader moved focus elsewhere themselves — leave it there.
    if (now && now !== document.body && !container?.contains(now)) return;
    opener?.focus?.();
  });

  useEffect(() => {
    if (!active) return;
    const opener = open();
    return () => close(opener);
  }, [active]);
}
