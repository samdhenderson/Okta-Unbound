/**
 * @module docsite/internals/useTocVisibility
 * @description Keeps Storybook's "On this page" rail in step with the private and internal toggle.
 * @see docs/docs-site.md
 */
import { useEffect } from 'react';

/**
 * Hide the rail's links to `anchors` while `show` is off. The rail is built once by
 * tocbot when the page mounts and Storybook offers no refresh, so hidden entries stay
 * in the page (with `hidden`) for tocbot to list, and their rail items are hidden here.
 */
export function useTocVisibility(anchors: string[], show: boolean): void {
  useEffect(() => {
    if (!anchors.length) return;
    const wanted = new Set(anchors.map((a) => `#${a}`));
    const apply = () => {
      document.querySelectorAll('.toc-wrapper a').forEach((a) => {
        if (!wanted.has(a.getAttribute('href') ?? '')) return;
        const item = a.closest('li');
        if (item && item.hidden !== !show) item.hidden = !show;
      });
    };
    apply();
    // tocbot fills the rail about 100ms after mount, and again if the page remounts.
    const observer = new window.MutationObserver(apply);
    document
      .querySelectorAll('.toc-wrapper')
      .forEach((el) => observer.observe(el, { childList: true, subtree: true }));
    const late = window.setTimeout(() => {
      apply();
      document
        .querySelectorAll('.toc-wrapper')
        .forEach((el) => observer.observe(el, { childList: true, subtree: true }));
    }, 300);
    return () => {
      observer.disconnect();
      window.clearTimeout(late);
    };
  }, [anchors, show]);
}
