/**
 * @module sidepanel/components/panelTop/useGoToGrid
 * @description State for the launchpad's **Go to** tiles: how many columns the
 * panel's width allows, which tile the shared highlight sits under, and the
 * pointer position the tiles' edge glow reads.
 *
 * The highlight rests on the section on screen and follows the pointer or
 * focus to whichever tile is lit, back again when both leave. Its position and
 * the glow's are written straight to the DOM — the highlight's `transform`, each
 * tile's `--glow-x`/`--glow-y` — so neither a slide nor a pointer move costs a
 * render.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { balancedRows, tilesPerRow } from './goToLayout';

/** What {@link useGoToGrid} hands its grid. */
export interface GoToGrid {
  /** The full-width wrapper whose width sets the column count. */
  frameRef: React.RefObject<HTMLDivElement | null>;
  /** The tile grid itself; the highlight is positioned inside it. */
  gridRef: React.RefObject<HTMLDivElement | null>;
  /** The shared highlight. */
  highlightRef: React.RefObject<HTMLDivElement | null>;
  /** Each row's tile count, top to bottom; one row until the frame is measured. */
  rows: ReadonlyArray<number>;
  /** The tile the highlight sits under. */
  shownId: string;
  /** Light a tile — pointer entered it or focus landed on it. */
  light: (id: string) => void;
  /** Unlight a tile that lost focus, if it is still the lit one. */
  unlight: (id: string) => void;
  /** Grid pointer move: feeds the edge glow. */
  onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => void;
  /** Grid pointer leave: the glow goes out and the highlight returns home. */
  onPointerLeave: (event: React.PointerEvent<HTMLDivElement>) => void;
}

/** Every tile in the grid, by the attribute each one carries. */
const tilesOf = (grid: HTMLElement) =>
  Array.from(grid.querySelectorAll<HTMLElement>('[data-section]'));

/**
 * Drive the Go to grid.
 *
 * @param currentId - The section on screen; the highlight's resting place.
 * @param count - How many tiles there are.
 * @returns Refs, layout and handlers for {@link GoToGrid}.
 */
export function useGoToGrid(currentId: string, count: number): GoToGrid {
  const frameRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const [maxPerRow, setMaxPerRow] = useState<number | null>(null);
  const [litId, setLitId] = useState<string | null>(null);
  const shownId = litId ?? currentId;

  useEffect(() => {
    const node = frameRef.current;
    // jsdom has no ResizeObserver; unmeasured, the grid is one row that wraps.
    if (!node || typeof ResizeObserver !== 'function') return;
    // The observer reports once on `observe`, so that is the first measurement too.
    const observer = new ResizeObserver(() => setMaxPerRow(tilesPerRow(node.clientWidth)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const rows = useMemo(
    () => (maxPerRow === null ? [count] : balancedRows(count, maxPerRow)),
    [count, maxPerRow],
  );

  // Before paint, so the highlight never shows a frame at the old tile. Its first
  // placement lands without a slide: `data-placed`, which turns the transition
  // on, is set only after a reflow has committed the starting position.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const highlight = highlightRef.current;
    if (!grid || !highlight) return;
    const tile = tilesOf(grid).find((node) => node.dataset.section === shownId);
    if (!tile) {
      highlight.hidden = true;
      return;
    }
    highlight.hidden = false;
    highlight.style.transform = `translate(${tile.offsetLeft}px, ${tile.offsetTop}px)`;
    if (!highlight.dataset.placed) {
      void highlight.offsetWidth;
      highlight.dataset.placed = 'true';
    }
  }, [shownId, rows]);

  const light = useCallback((id: string) => setLitId(id), []);
  const unlight = useCallback((id: string) => setLitId((lit) => (lit === id ? null : lit)), []);

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    for (const tile of tilesOf(event.currentTarget)) {
      const box = tile.getBoundingClientRect();
      tile.style.setProperty('--glow-x', `${event.clientX - box.left}px`);
      tile.style.setProperty('--glow-y', `${event.clientY - box.top}px`);
    }
  }, []);

  const onPointerLeave = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    for (const tile of tilesOf(event.currentTarget)) {
      tile.style.removeProperty('--glow-x');
      tile.style.removeProperty('--glow-y');
    }
    setLitId(null);
  }, []);

  return {
    frameRef,
    gridRef,
    highlightRef,
    rows,
    shownId,
    light,
    unlight,
    onPointerMove,
    onPointerLeave,
  };
}
