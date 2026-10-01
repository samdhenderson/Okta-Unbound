/**
 * @module guide/shell/useSectionStepping
 * @description Move between the guide's sections on the direction of a gesture
 * rather than its size.
 *
 * The browser's scroll snapping picks the *nearest* point when a gesture ends.
 * On a page whose points are a whole viewport apart that measures out badly:
 * at 1920x1080 a gesture had to cross 540px in one go to move on, and a slow
 * trackpad scroll never moved on at all, because every tick landed inside the
 * half screen belonging to the section it started in and was pulled back to it.
 * A reader scrolling on was thrown back to the section they were leaving.
 *
 * So the gesture's direction decides. A gesture with nowhere left to scroll
 * inside its own section moves to the next one, however small; a section taller
 * than the screen keeps its own scrolling until its far edge is reached
 * (`sectionSteps.hasRoomToScroll`). The arithmetic is all in `sectionSteps`,
 * which is pure; this is the part that touches the page.
 *
 * **Native snapping stays on.** Every gesture handled here is prevented, so the
 * browser's own choice never runs, and the positions scrolled to are exactly the
 * ones it would have chosen. What it still covers is everything this does not
 * touch: a scrollbar drag, find in page, the dock's feature links, and a resnap
 * when the window changes.
 *
 * **The stylesheet decides where this applies.** The hook reads
 * `scroll-snap-type` off the root and does nothing when it is `none`, so the
 * `64rem`/`44rem` boundary stays stated once, in `guide.css`. Narrow and short
 * windows are excluded for free, and so is Storybook, which never loads
 * `guide.css` and therefore has no snap rule to read.
 *
 * This is the only non passive listener in the app. Every other scroll listener
 * here is `{ passive: true }` and should stay that way; this one has to be able
 * to `preventDefault`, which is the whole mechanism.
 */
import { useEffect } from 'react';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import {
  type SectionBox,
  type StepDirection,
  currentIndex,
  hasRoomToScroll,
  restPositions,
  stepTarget,
} from './sectionSteps';

/** The sections, named the same way `guide.css` names its snap areas. */
const SECTIONS = '.guide-show, .guide-band, .guide-article > footer';

/**
 * How long the page is left alone after a step. A trackpad flick is dozens of
 * wheel events spread over the best part of a second, and without a lock one
 * flick walks several sections. The lock is held until the events stop for this
 * long, so momentum belongs to the step that started it.
 */
const QUIET_MS = 120;

/** A ceiling on the lock, so a step that never arrives cannot wedge the page. */
const LOCK_CEILING_MS = 1200;

/** How far a finger travels before it counts as a swipe rather than a tap. */
const TOUCH_THRESHOLD_PX = 24;

/** Keys that mean "the next section" and "the one before". */
const FORWARD_KEYS = new Set(['PageDown', 'ArrowDown']);
const BACK_KEYS = new Set(['PageUp', 'ArrowUp']);

/**
 * Elements for which Space is a press, not a scroll. The browser fires
 * `keydown` on the focused control before it activates it, so a dock link or a
 * disclosure would be stepped past instead of followed.
 */
const PRESSES_ON_SPACE = new Set(['BUTTON', 'A', 'SUMMARY']);

/**
 * Whether this element takes the gesture for itself. The dock's strip, a
 * scrollable frame inside a stage and a modal's body all scroll, and a reader
 * pointing at one means that one, not the page.
 *
 * Measured rather than listed: the same box scrolls or does not depending on how
 * much is in it (`ScrollableList` renders `overflow-hidden` while it is empty),
 * so a list of selectors would go stale. This is the probe
 * `UserComparisonPanel` already uses, extended to ask whether there is room left
 * in the direction being scrolled.
 */
function claimsGesture(
  target: globalThis.EventTarget | null,
  direction: StepDirection,
  axis: 'y' | 'either',
): boolean {
  let el = target instanceof Element ? target : null;
  for (; el && el !== document.body; el = el.parentElement) {
    const style = window.getComputedStyle(el);
    const scrollsY = style.overflowY === 'auto' || style.overflowY === 'scroll';
    const scrollsX = style.overflowX === 'auto' || style.overflowX === 'scroll';
    if (scrollsX && axis === 'either' && el.scrollWidth > el.clientWidth) return true;
    if (!scrollsY || el.scrollHeight <= el.clientHeight) continue;
    const room =
      direction === 'forward'
        ? el.scrollTop + el.clientHeight < el.scrollHeight - 1
        : el.scrollTop > 1;
    if (room) return true;
  }
  return false;
}

/** Whether a key press belongs to something else on the page. */
function claimsKey(target: globalThis.EventTarget | null, key: string): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return key === ' ' && PRESSES_ON_SPACE.has(tag);
}

/**
 * Step between the guide's sections on gesture direction. Call once, from the
 * page root.
 *
 * @param resetKey - Changes when the page is replaced under the reader (a
 * chapter change), which clears the lock so the first gesture on the new chapter
 * is not swallowed by the last one's momentum.
 */
export function useSectionStepping(resetKey: string): void {
  const reduced = useReducedMotion();

  useEffect(() => {
    let locked = false;
    let quiet = 0;
    let ceiling = 0;

    /** Whether the stylesheet has stepping on for this window. */
    const stepping = (): boolean =>
      window.getComputedStyle(document.documentElement).scrollSnapType.startsWith('y');

    const measure = (): SectionBox[] =>
      [...document.querySelectorAll<HTMLElement>(SECTIONS)].map((el) => {
        const rect = el.getBoundingClientRect();
        const margin = parseFloat(window.getComputedStyle(el).scrollMarginTop);
        return {
          top: rect.top + window.scrollY,
          height: rect.height,
          margin: Number.isFinite(margin) ? margin : 0,
        };
      });

    const unlock = () => {
      locked = false;
      window.clearTimeout(quiet);
      window.clearTimeout(ceiling);
      quiet = 0;
      ceiling = 0;
    };

    /** Hold the page for this gesture, and for whatever momentum follows it. */
    const hold = () => {
      locked = true;
      window.clearTimeout(quiet);
      quiet = window.setTimeout(unlock, QUIET_MS);
      if (!ceiling) ceiling = window.setTimeout(unlock, LOCK_CEILING_MS);
    };

    /**
     * Take one step, if there is one to take. Returns whether the gesture was
     * consumed, which is also whether it should be prevented.
     */
    const step = (direction: StepDirection): boolean => {
      const sections = measure();
      if (!sections.length) return false;
      const positions = restPositions(sections);
      const index = currentIndex(positions, window.scrollY);
      const here = sections[index];

      // The section still has content to show in this direction: the gesture is
      // its own, and the roadmap's one tall band is read a line at a time.
      if (here && hasRoomToScroll(here, window.scrollY, window.innerHeight, direction)) {
        return false;
      }

      const target = stepTarget(positions, window.scrollY, direction);
      if (target === null) return false;

      // The overture's dock forms out of the contents as the reader leaves that
      // screen, and it reconstructs each row's pose from how far the page has
      // travelled, sampled once (`Dock.formFromRail`). A smooth scroll is still
      // moving while the rows fly, so they would chase a target that keeps
      // sliding. That screen is left instantly, which is what the flight was
      // written against.
      const leavingOverture = Boolean(
        document.querySelector('[data-guide-seat]')?.closest('.guide-show'),
      );
      window.scrollTo({
        top: target,
        behavior: reduced || leavingOverture ? 'auto' : 'smooth',
      });
      hold();
      return true;
    };

    /** Jump to the first or last section, for Home and End. */
    const jump = (edge: 'first' | 'last'): boolean => {
      const positions = restPositions(measure());
      const target = edge === 'first' ? positions[0] : positions[positions.length - 1];
      if (target === undefined || Math.abs(window.scrollY - target) <= 1) return false;
      window.scrollTo({ top: target, behavior: reduced ? 'auto' : 'smooth' });
      hold();
      return true;
    };

    const onWheel = (event: globalThis.WheelEvent) => {
      if (!stepping()) return;
      // Browser zoom, not a scroll.
      if (event.ctrlKey || event.metaKey) return;
      if (!event.deltaY) return;
      const direction: StepDirection = event.deltaY > 0 ? 'forward' : 'back';
      if (claimsGesture(event.target, direction, 'either')) return;
      if (locked) {
        // Momentum from the gesture that already stepped. Swallow it, and keep
        // the lock alive so the tail cannot walk another section.
        event.preventDefault();
        hold();
        return;
      }
      if (step(direction)) event.preventDefault();
    };

    let touchY: number | null = null;
    let travelled = 0;

    const onTouchStart = (event: globalThis.TouchEvent) => {
      touchY = event.touches[0]?.clientY ?? null;
      travelled = 0;
    };

    const onTouchMove = (event: globalThis.TouchEvent) => {
      if (!stepping() || touchY === null) return;
      const y = event.touches[0]?.clientY;
      if (y === undefined) return;
      // A finger moving up carries the page forward.
      const delta = touchY - y;
      touchY = y;
      if (!delta) return;
      const direction: StepDirection = delta > 0 ? 'forward' : 'back';
      if (claimsGesture(event.target, direction, 'y')) return;
      if (locked) {
        // The rest of a swipe that has already stepped. Swallowed, and the lock
        // refreshed exactly as a wheel's momentum refreshes it: a flick is one
        // gesture whether it arrives as fourteen touch moves or forty wheel
        // events, and a tail that outlives the quiet period steps twice.
        event.preventDefault();
        travelled = 0;
        hold();
        return;
      }
      travelled += delta;
      if (Math.abs(travelled) < TOUCH_THRESHOLD_PX) {
        // Not yet a swipe, but this section has nothing of its own to scroll, so
        // letting it through would hand the gesture back to the browser's own
        // snapping and undo the point of this.
        const sections = measure();
        const here = sections[currentIndex(restPositions(sections), window.scrollY)];
        if (here && !hasRoomToScroll(here, window.scrollY, window.innerHeight, direction)) {
          event.preventDefault();
        }
        return;
      }
      travelled = 0;
      if (step(direction)) event.preventDefault();
    };

    const onTouchEnd = () => {
      touchY = null;
      travelled = 0;
    };

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!stepping() || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (claimsKey(event.target, event.key)) return;

      if (!event.shiftKey && (event.key === 'Home' || event.key === 'End')) {
        if (locked) event.preventDefault();
        else if (jump(event.key === 'Home' ? 'first' : 'last')) event.preventDefault();
        return;
      }

      const space = event.key === ' ' || event.key === 'Spacebar';
      // Shift belongs to Shift+Space and to nothing else here, so Shift+Arrow and
      // the rest of the browser's own shortcuts are left alone.
      if (event.shiftKey && !space) return;
      let direction: StepDirection | null = null;
      if (FORWARD_KEYS.has(event.key) || (space && !event.shiftKey)) direction = 'forward';
      else if (BACK_KEYS.has(event.key) || (space && event.shiftKey)) direction = 'back';
      if (!direction) return;
      if (claimsGesture(event.target, direction, 'y')) return;
      if (locked) {
        event.preventDefault();
        return;
      }
      if (step(direction)) event.preventDefault();
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    return () => {
      unlock();
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [reduced, resetKey]);
}
