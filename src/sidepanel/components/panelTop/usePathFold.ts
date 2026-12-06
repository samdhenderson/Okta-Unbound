/**
 * @module sidepanel/components/panelTop/usePathFold
 * @description How many intermediate levels the path field keeps on show.
 *
 * @remarks
 * - One level by default. Past it, the rest fold into the "N more levels" control.
 * - When the entity's name is still cut at its end with that one level showing, the level folds
 *   too, so the name gets the room. This is measured, because whether the name is cut depends on
 *   the panel's width and the name's own length.
 * - Widening the panel measures again, starting from one level.
 * - jsdom has no `ResizeObserver`, so there the path keeps one level.
 *
 * @see docs/page-shell.md
 */
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';

/** What {@link usePathFold} returns. */
export interface PathFold {
  /**
   * How many intermediate levels to show before the fold: `1`, or `0` when the name needs
   * the room.
   */
  keep: number;
  /** The crumb list. Its width is what is watched. */
  listRef: RefObject<ComponentRef<'ol'> | null>;
  /** The entity's name, measured for a cut. */
  currentRef: RefObject<ComponentRef<'span'> | null>;
}

/**
 * Decide the path field's fold.
 *
 * @param crumbCount - How many intermediate levels the path has.
 * @param name - The entity's name; the fold is measured afresh when it changes.
 * @returns See {@link PathFold}.
 */
export function usePathFold(crumbCount: number, name: string | undefined): PathFold {
  const listRef = useRef<ComponentRef<'ol'>>(null);
  const currentRef = useRef<ComponentRef<'span'>>(null);
  const path = `${crumbCount}:${name ?? ''}`;
  // The path the name was found cut on; a new path starts from one level again.
  const [tightFor, setTightFor] = useState<string | null>(null);
  const keep = tightFor === path ? 0 : 1;

  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver !== 'function' || crumbCount === 0) return;
    let width = list.clientWidth;
    // The observer reports once on `observe`, so that is the first measurement too.
    const observer = new ResizeObserver(() => {
      if (list.clientWidth > width && keep === 0) setTightFor(null);
      width = list.clientWidth;
      const current = currentRef.current;
      if (keep === 1 && current && current.scrollWidth > current.clientWidth) setTightFor(path);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [path, keep, crumbCount]);

  return { keep, listRef, currentRef };
}
