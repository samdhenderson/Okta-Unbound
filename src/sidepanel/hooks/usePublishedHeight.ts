/**
 * @module sidepanel/hooks/usePublishedHeight
 * @description Publish an element's measured height as a CSS custom property on an ancestor,
 * so the band next to it can offset itself by exactly that height.
 *
 * @remarks
 * - Bands compete for the edges of the one shared scroller. Each band measures itself and
 *   publishes its height, and its neighbour consumes that variable in its own `top` or
 *   `padding-bottom`. One owner per variable, always measured, so it cannot drift when
 *   padding, font size or wrapping changes. The side panel's sticky stack and the bottom
 *   reserve the docked activity bar needs both use it.
 * - Every tab stays mounted, so all page headers exist at once, and one publishing to a
 *   shared root would be overwritten by whichever hidden tab measured last.
 *   `scopeSelector` lets a per-tab band publish to its own `TabPanel`. Singletons pass no
 *   selector and publish to the document root.
 * - Within one tab several rungs stay mounted too, each with its own action strip, so a strip
 *   publishing to its `TabPanel` shares the variable with the hidden rungs' strips. `shared`
 *   makes them take turns (see {@link UsePublishedHeightOptions.shared}).
 */
import { useEffect, type RefObject } from 'react';

/** Options for {@link usePublishedHeight}. */
export interface UsePublishedHeightOptions {
  /**
   * CSS selector for the ancestor to publish onto, e.g. `'[data-header-scope]'`. Omit to
   * publish on the document root, which is correct only for a band there is exactly one of.
   */
  scopeSelector?: string;
  /**
   * Whether to measure at all. Defaults to `true`. Pass the tab's `isActive` (or a feature
   * flag) to keep a hidden panel from attaching an observer it cannot usefully feed.
   */
  enabled?: boolean;
  /**
   * Several bands in one scope publish the same variable, only one of them on screen,
   * as with the action strips of a tab's mounted rungs. Defaults to `false`.
   *
   * When set, a band publishes only while it has a box, and a band that loses its box
   * or unmounts removes the variable only if it was the last to publish it. Without
   * this, a hidden rung's strip, measuring zero, would overwrite the visible one's
   * height, and a strip leaving the screen would leave its height behind on a rung
   * with no strip.
   */
  shared?: boolean;
}

/** Per scope and variable, the band that last published it. Only read in `shared` mode. */
const publishers = new WeakMap<HTMLElement, Map<string, HTMLElement>>();

/**
 * Measure `ref`'s height and keep `variable` in sync with it on an ancestor element. The
 * property is removed on cleanup, so a band that unmounts leaves no stale offset behind.
 *
 * @param variable - Custom property name to write, including the leading `--`.
 *
 * @example
 * ```tsx
 * usePublishedHeight(barRef, '--activity-h'); // singleton: document root
 * usePublishedHeight(headerRef, '--header-h', { scopeSelector: '[data-header-scope]' });
 * usePublishedHeight(bandRef, '--strip-h', { scopeSelector: '[data-header-scope]', shared: true });
 * ```
 */
export function usePublishedHeight(
  ref: RefObject<HTMLElement | null>,
  variable: string,
  options: UsePublishedHeightOptions = {},
): void {
  const { scopeSelector, enabled = true, shared = false } = options;

  useEffect(() => {
    const node = ref.current;
    // jsdom has no ResizeObserver, and a disabled band should cost nothing. In both cases
    // the variable simply stays unset and every consumer falls back to its own default.
    if (!node || !enabled || typeof ResizeObserver !== 'function') return;

    const scope = scopeSelector
      ? (node.closest(scopeSelector) as HTMLElement | null)
      : document.documentElement;
    if (!scope) return;

    let owners = publishers.get(scope);
    if (!owners) {
      owners = new Map();
      publishers.set(scope, owners);
    }
    const byScope = owners;

    /** Withdraw the variable; in `shared` mode, only if this band holds it. */
    const release = () => {
      if (shared && byScope.get(variable) !== node) return;
      byScope.delete(variable);
      scope.style.removeProperty(variable);
    };

    const publish = () => {
      if (shared) {
        // A band on a hidden rung has no box. It says nothing, and gives the variable up
        // if it was the one that set it.
        if (node.getClientRects().length === 0) {
          release();
          return;
        }
        byScope.set(variable, node);
      }
      scope.style.setProperty(variable, `${Math.round(node.getBoundingClientRect().height)}px`);
    };

    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(node);

    return () => {
      observer.disconnect();
      release();
    };
  }, [ref, variable, scopeSelector, enabled, shared]);
}
