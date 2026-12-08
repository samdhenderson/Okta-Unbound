/**
 * @module sidepanel/app/scrollInsets
 * @description Where the scroll root's overlay scrollbar may run: below the visible tab's
 * pinned header and strip, above the activity bar and any bottom-sticky footer.
 *
 * @see docs/page-shell.md
 */
import type { ScrollInsets } from '../components/shared';

const px = (style: globalThis.CSSStyleDeclaration, variable: string): number =>
  parseFloat(style.getPropertyValue(variable)) || 0;

/** The condensed activity bar's height: `--activity-h`'s fallback in `App`. */
const ACTIVITY_FALLBACK = 36;

/**
 * Reads the heights the sticky bands publish (`--header-h`, `--strip-h`, `--export-footer-h`
 * on the shown tab's `[data-header-scope]`, `--activity-h` on the root).
 */
export function scrollRootInsets(scroller: HTMLElement): ScrollInsets {
  const scope = [...scroller.querySelectorAll<HTMLElement>('[data-header-scope]')].find(
    (panel) => panel.getClientRects().length > 0,
  );
  const tab = scope ? window.getComputedStyle(scope) : null;
  const root = window.getComputedStyle(document.documentElement);
  return {
    top: tab ? px(tab, '--header-h') + px(tab, '--strip-h') : 0,
    bottom:
      (px(root, '--activity-h') || ACTIVITY_FALLBACK) + (tab ? px(tab, '--export-footer-h') : 0),
  };
}
