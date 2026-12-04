/**
 * @module sidepanel/hooks/usePinFloor
 * @description Keep a pinned page header's collapse from shortening the page out from
 * under itself.
 *
 * A sticky `PageHeader` collapses its facts when it pins, and the page loses that height.
 * On a page that overflows the scroller by less than the collapse, the scroller's range
 * shrinks below the line the header pinned at: the browser clamps `scrollTop` back above
 * that line, the header un-pins and re-expands, the page grows again, and the next wheel
 * tick repeats it. Measured in Chrome at 360px on a group's Rules pane (47px of overflow,
 * a 94px collapse): eight flips in one short scroll, after which the header stayed
 * expanded at `scrollTop: 0` and the page's last 47px could not be scrolled into view.
 *
 * So while the header is pinned its scope (the tab's `[data-header-scope]` panel) gets a
 * **floor**: at least one scrollport tall, plus the scroll distance the pinned state needs
 * — past the header's own pin line, and far enough for the action strip below it to park.
 * A page already that tall is untouched, so the floor only ever adds what the collapse
 * would otherwise have taken away. It is released the moment the header un-pins, and
 * when the rung changes under a pinned header (see {@link UsePinFloorOptions.rung}).
 *
 * The floor is `calc(100% + reach)`, where `100%` resolves against the root scroller's
 * content box — the scroller is a flex column and the panel its flex item — so it needs
 * no reference to the scroller and follows a resized panel for free. `flex-shrink: 0`
 * goes with it: a flex item with an explicit `min-height` would otherwise shrink to it.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Geometry read in one frame, every value in px from the top of the header's scope. */
export interface PinGeometry {
  /** The header's sentinel: the header pins once the scroll passes this line. */
  pinLine: number;
  /** The header's height in the same frame. */
  headerHeight: number;
  /**
   * The undocked top of each band that parks under the header — the action strip's
   * sentinel plus its `--dock-offset`. A band parks when its top meets the header's
   * bottom, so it needs the scroll to reach `top − headerHeight`.
   */
  dockTops: readonly number[];
}

/**
 * How far past the top of its scope the page must be able to scroll while the header
 * is pinned: past the pin line, and to the docking line of every band below it.
 *
 * `top − headerHeight` is the same number before, during and after the collapse —
 * the band sits below the header, so it moves up by exactly what the header loses —
 * which is why it can be read in whatever frame the header pins on.
 *
 * @returns Whole pixels, never less than one past the pin line.
 */
export function pinReach({ pinLine, headerHeight, dockTops }: PinGeometry): number {
  let reach = pinLine + 1;
  for (const top of dockTops) reach = Math.max(reach, top - headerHeight);
  return Math.ceil(reach);
}

/** The strip's undocked top: its sentinel plus the rung step published as `--dock-offset`. */
function dockTop(sentinel: HTMLElement, scopeTop: number): number {
  const offset = Number.parseFloat(
    window.getComputedStyle(sentinel).getPropertyValue('--dock-offset'),
  );
  return sentinel.getBoundingClientRect().top - scopeTop + (Number.isFinite(offset) ? offset : 0);
}

/** Options for {@link usePinFloor}. */
export interface UsePinFloorOptions {
  /** Whether the header is pinned now. The floor exists only while it is. */
  pinned: boolean;
  /**
   * Identifies the rung the header is describing. The floor belongs to the rung it was
   * pinned on: a push, a pop or a new entity swaps the page underneath, and that swap
   * must be free to scroll the panel back to the top exactly as it did before the
   * floor existed. So a change of rung drops the floor until the header next pins.
   */
  rung: string;
  /** The ancestor to floor, e.g. `'[data-header-scope]'`. */
  scopeSelector: string;
}

/**
 * Floor the header's scope while it is pinned. See the module header.
 *
 * @param sentinelRef - The header's zero-height pin sentinel (see `useStuck`).
 * @param headerRef - The sticky header.
 *
 * @example
 * ```tsx
 * const pinned = useStuck(sentinelRef, headerRef, sticky);
 * usePinFloor(sentinelRef, headerRef, { pinned, rung, scopeSelector: '[data-header-scope]' });
 * ```
 */
export function usePinFloor(
  sentinelRef: RefObject<HTMLElement | null>,
  headerRef: RefObject<HTMLElement | null>,
  { pinned, rung, scopeSelector }: UsePinFloorOptions,
): void {
  // The rung this pin started on; `null` while un-pinned.
  const pinnedOn = useRef<string | null>(null);

  // A layout effect, so the floor lands in the same commit as the collapse: there is
  // no frame in which the header has started to shut and the page has nothing under it.
  useLayoutEffect(() => {
    if (!pinned) {
      pinnedOn.current = null;
      return;
    }
    pinnedOn.current ??= rung;
    if (pinnedOn.current !== rung) return;

    const sentinel = sentinelRef.current;
    const header = headerRef.current;
    const scope = header?.closest<HTMLElement>(scopeSelector);
    if (!sentinel || !header || !scope) return;

    const apply = () => {
      const scopeTop = scope.getBoundingClientRect().top;
      // `.dock-sentinel` is the strip's own docking marker (`ActionBar`). A hidden rung's
      // strip has no box, so it is not counted.
      const dockTops = Array.from(scope.querySelectorAll<HTMLElement>('.dock-sentinel'))
        .filter((node) => node.getClientRects().length > 0)
        .map((node) => dockTop(node, scopeTop));
      const reach = pinReach({
        pinLine: sentinel.getBoundingClientRect().top - scopeTop,
        headerHeight: header.getBoundingClientRect().height,
        dockTops,
      });
      scope.style.setProperty('min-height', `calc(100% + ${reach}px)`);
      scope.style.setProperty('flex-shrink', '0');
    };

    apply();
    // The strip's distance from the header changes only when the rung rewraps.
    window.addEventListener('resize', apply);
    return () => {
      window.removeEventListener('resize', apply);
      scope.style.removeProperty('min-height');
      scope.style.removeProperty('flex-shrink');
    };
  }, [sentinelRef, headerRef, pinned, rung, scopeSelector]);
}
