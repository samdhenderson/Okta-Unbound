/**
 * @module sidepanel/hooks/usePublishedHeight
 * @description Publish an element's measured height as a CSS custom property on an ancestor.
 *
 * The mechanism behind the side panel's sticky stack and the bottom reserve the docked
 * activity bar needs. Bands compete for the edges of the one shared scroller, and
 * whatever sits next to one has to clear it exactly: rather than hard-code an offset,
 * each band measures itself and publishes its height, and its neighbour consumes that
 * variable in its own `top` or `padding-bottom`. One owner per variable, always measured,
 * so it cannot drift when padding, font size or wrapping changes.
 *
 * Every tab stays mounted, so all page headers exist at once and one publishing to a
 * shared root would be overwritten by whichever hidden tab measured last. `scopeSelector`
 * lets a per-tab band publish to its own `TabPanel`; singletons like the rail pass no
 * selector and publish to the document root.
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
}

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
 * ```
 */
export function usePublishedHeight(
  ref: RefObject<HTMLElement | null>,
  variable: string,
  options: UsePublishedHeightOptions = {},
): void {
  const { scopeSelector, enabled = true } = options;

  useEffect(() => {
    const node = ref.current;
    // jsdom has no ResizeObserver, and a disabled band should cost nothing. In both cases
    // the variable simply stays unset and every consumer falls back to its own default.
    if (!node || !enabled || typeof ResizeObserver !== 'function') return;

    const scope = scopeSelector
      ? (node.closest(scopeSelector) as HTMLElement | null)
      : document.documentElement;
    if (!scope) return;

    const publish = () => {
      scope.style.setProperty(variable, `${Math.round(node.getBoundingClientRect().height)}px`);
    };

    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(node);

    return () => {
      observer.disconnect();
      scope.style.removeProperty(variable);
    };
  }, [ref, variable, scopeSelector, enabled]);
}
