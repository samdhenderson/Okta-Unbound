/**
 * @module guide/shell/useSceneSteps
 * @description Which step of a scene is being read, and which half of the scene holds still
 * while the other scrolls past it.
 *
 * @remarks
 * - Which half pins is decided from measurements, with no breakpoint.
 * - `both`: side by side, the frame fits at a readable scale and the rail (heading, intro,
 *   steps, outro) fits the screen too. Both hold still, centred, and the scene is given a
 *   stretch of scroll per step: how far the page is through that track is the step being
 *   read. Nothing the reader is reading leaves the screen while the frame is held.
 * - `figure`: the frame fits the screen at a readable scale, so it pins and the steps scroll
 *   past it. The step whose sentence has crossed the reading line is the one being read.
 * - `steps`: wide, the frame is too tall to pin at a readable scale, so the steps pin beside
 *   it and the frame scrolls past them. The step whose spot has crossed the reading line is
 *   the one being read.
 * - `none`: one step, no motion, or narrow with a frame too tall to pin. The scene flows, and
 *   the first step is read until the pointer says otherwise.
 * - The pointer and focus win over the scroll while they are on a step.
 * - Every listener is passive (`useScrollProgress`). Nothing here moves the page.
 *
 * @see docs/guide.md
 */
import { useCallback, useEffect, useState } from 'react';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { trackProgress, useScrollProgress } from './useScrollProgress';

/** Which half of the scene holds still. */
export type PinMode = 'both' | 'figure' | 'steps' | 'none';

/** The smallest scale a pinned frame may be drawn at and still be read. */
const READABLE = 0.72;

/** Where the reading line sits, as a fraction of the room it is placed in. */
const LINE = 0.6;

export interface SceneSteps {
  /** The step being read, 1-based, or `null` before any. */
  active: number | null;
  /** Which half pins. */
  mode: PinMode;
  /** For the legend: the pointer or focus is on a step. */
  onPoint: (n: number | null) => void;
}

/** The length a custom property on the root resolves to, in pixels. */
function rootLength(name: string): number {
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const value = parseFloat(raw);
  return Number.isFinite(value) ? value : 0;
}

/**
 * Read a scene's steps.
 *
 * @param section - The scene.
 * @param figure - The box the frame stands in.
 * @param count - How many steps the legend has.
 */
export function useSceneSteps(
  section: HTMLElement | null,
  figure: HTMLElement | null,
  count: number,
): SceneSteps {
  const reduced = useReducedMotion();
  const [scrolled, setScrolled] = useState<number | null>(null);
  const [pointed, setPointed] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const [measured, setMode] = useState<PinMode>('none');
  const told = count > 1 && !reduced;
  // Only a scene told by scrolling pins; the measurement is kept for when it is.
  const mode: PinMode = told ? measured : 'none';

  // Which half pins: the frame's natural height against the room a pinned
  // frame would have, re-asked whenever either changes.
  useEffect(() => {
    if (!told || !section || !figure) return;
    const stage = figure.querySelector<HTMLElement>('.guide-stage');
    if (!stage) return;
    const decide = () => {
      const wide = sideBySide(section);
      const viewport = window.innerHeight;
      const top = rootLength('--guide-top');
      // Narrow, a pinned frame shares the screen with the steps under it.
      const room = wide
        ? viewport - top - 64
        : (viewport - rootLength('--guide-dock-reserve')) * 0.55 - top;
      const fits = stage.offsetHeight * READABLE <= room;
      setMode(
        fits ? (wide && railFits(section, room) ? 'both' : 'figure') : wide ? 'steps' : 'none',
      );
    };
    decide();
    window.addEventListener('resize', decide);
    // The frame changes height when the reader works it (a row opens, a list
    // clears). Re-deciding then would re-lay the scene out under them, so a
    // change of the frame's own size is only acted on while the scene is off
    // screen. A window resize always re-decides.
    const offScreen = () => {
      const box = section.getBoundingClientRect();
      return box.bottom < 0 || box.top > window.innerHeight;
    };
    const observer =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            if (offScreen()) decide();
          })
        : null;
    observer?.observe(stage);
    return () => {
      window.removeEventListener('resize', decide);
      observer?.disconnect();
    };
  }, [told, section, figure]);

  useEffect(() => {
    section?.setAttribute('data-pin', mode);
  }, [section, mode]);

  useScrollProgress(
    section,
    ({ viewport }) => {
      if (!section || !figure) return;
      const top = rootLength('--guide-top');
      if (mode === 'both') {
        const body = section.querySelector<HTMLElement>('.guide-scene-body');
        if (!body) return;
        const box = body.getBoundingClientRect();
        const room = viewport - top - rootLength('--guide-dock-reserve');
        const progress = trackProgress(box.top - top, box.height, room);
        setScrolled(Math.min(count, Math.floor(progress * count) + 1));
        setPointed(null);
        return;
      }
      const figureBox = figure.getBoundingClientRect();
      // Stacked and pinned, the steps are read in the room under the frame.
      const stacked = mode === 'figure' && !sideBySide(section);
      const line = stacked
        ? figureBox.bottom + (viewport - figureBox.bottom) * 0.45
        : top + (viewport - top) * LINE;
      const marks =
        mode === 'steps'
          ? [...figure.querySelectorAll<HTMLElement>('[data-guide-spot]')]
          : [...section.querySelectorAll<HTMLElement>('.guide-step-text')];
      let reading: number | null = null;
      marks.forEach((mark, index) => {
        const box = mark.getBoundingClientRect();
        const n = mode === 'steps' ? Number(mark.dataset.guideSpot) : index + 1;
        if (box.top + Math.min(box.height, 48) / 2 <= line) reading = n;
      });
      // A scene in view is always reading something: its first step until the
      // reader passes it. Scrolling hands the step back to the scroll from a
      // pointer that has stopped moving.
      setScrolled(reading ?? 1);
      setPointed(null);
    },
    mode !== 'none',
  );

  const onPoint = useCallback((n: number | null) => setPointed(n), []);

  // Keyboard focus inside the frame lights the spot it lands in, so a focused
  // control is never left under the dim.
  useEffect(() => {
    if (!figure) return;
    const focusIn = (event: globalThis.FocusEvent) => {
      const spot = (event.target as Element | null)?.closest<HTMLElement>('[data-guide-spot]');
      setFocused(spot ? Number(spot.dataset.guideSpot) : null);
    };
    const focusOut = () => setFocused(null);
    figure.addEventListener('focusin', focusIn);
    figure.addEventListener('focusout', focusOut);
    return () => {
      figure.removeEventListener('focusin', focusIn);
      figure.removeEventListener('focusout', focusOut);
    };
  }, [figure]);

  const active = focused ?? pointed ?? (mode === 'none' ? (told ? 1 : null) : scrolled);
  return { active, mode, onPoint };
}

/** Gaps in the rail the text heights below leave out: between steps, and around the outro. */
const RAIL_GAPS = 20;

/**
 * Whether the rail fits the room when pinned. Measured from the text itself
 * rather than the rail's box, which the `figure` mode stretches with scroll
 * room, so the answer never depends on the mode it decides.
 */
function railFits(section: HTMLElement, room: number): boolean {
  const height = (selector: string) =>
    [...section.querySelectorAll<HTMLElement>(selector)].reduce(
      (sum, node) => sum + node.offsetHeight,
      0,
    );
  const steps = section.querySelectorAll('.guide-step').length;
  const need =
    height('.guide-scene-head') +
    height('.guide-step-text') +
    height('.guide-scene-outro') +
    RAIL_GAPS * (steps + 3);
  return need <= room;
}

/**
 * Whether the scene stands its frame beside its steps. The stylesheet decides
 * that from the column's width (a container query), so it is read off the
 * layout rather than restated as a breakpoint here.
 */
function sideBySide(section: HTMLElement): boolean {
  const body = section.querySelector<HTMLElement>('.guide-scene-body');
  if (!body) return false;
  return window.getComputedStyle(body).gridTemplateColumns.trim().split(/\s+/).length > 1;
}
