/**
 * @module guide/shell/sectionSteps
 * @description Which section a gesture should move to, as arithmetic.
 *
 * @remarks
 * - Wide, the guide is a stack of one-screen sections and the browser snaps between them. Its
 *   own rule snaps to the nearest point when a gesture ends, which measures out badly when the
 *   points are a whole viewport apart: a gesture would have to cross half a screen to move on.
 * - So the direction of the gesture decides, not its size. A gesture with nowhere left to
 *   scroll inside its own section moves to the next one, however small it was.
 * - A section taller than the screen keeps its own scrolling until its far edge is reached.
 * - Everything here is pure and takes measurements rather than reading the DOM, so it is
 *   testable without layout, which jsdom has none of. The hook that calls it
 *   (`useSectionStepping`) is the part that touches the page.
 *
 * @see docs/guide.md
 */

/** Which way the reader is going. */
export type StepDirection = 'forward' | 'back';

/**
 * A section, measured. `top` is in page coordinates (the element's own
 * `getBoundingClientRect().top` plus the current scroll), `margin` is its
 * `scroll-margin-top`, and `height` its full height.
 */
export interface SectionBox {
  top: number;
  height: number;
  margin: number;
}

/**
 * Sub-pixel slack. Scroll positions are fractional on a scaled display and a
 * section resting at its own snap point routinely reads a third of a pixel off
 * it, so every comparison here is "within a pixel" rather than exact. Without
 * this a reader at rest is repeatedly judged to be mid section.
 */
const SLACK = 1;

/**
 * Where the page comes to rest on a section: its top, less the scroll margin the
 * stylesheet gives it. This is the same position the browser's own snapping
 * would choose for `scroll-snap-align: start`, so the two never disagree about
 * where a section sits.
 */
export function restPosition(section: SectionBox): number {
  return section.top - section.margin;
}

/**
 * Every rest position, in page order.
 *
 * Sorted rather than trusted: the sections are read from the document in DOM
 * order, which is their visual order today, but the ordering is what the step
 * arithmetic relies on and it costs nothing to make it true by construction.
 */
export function restPositions(sections: readonly SectionBox[]): number[] {
  return sections.map(restPosition).sort((a, b) => a - b);
}

/**
 * The section the reader is on: the last one whose rest position is at or above
 * the current scroll. Returns `-1` above the first.
 */
export function currentIndex(positions: readonly number[], scrollY: number): number {
  let index = -1;
  for (let i = 0; i < positions.length; i += 1) {
    const position = positions[i];
    if (position === undefined || position > scrollY + SLACK) break;
    index = i;
  }
  return index;
}

/**
 * Where a step in this direction lands, or `null` when there is nowhere to go
 * and the gesture should be left to the browser.
 *
 * The adjacent position, never the nearest: that is the whole point. A reader
 * part way down a tall section steps to the next section's top going forward,
 * and back to their own section's top going back, which is why `back` looks at
 * the current index rather than the one before it when the page is not already
 * resting on it.
 */
export function stepTarget(
  positions: readonly number[],
  scrollY: number,
  direction: StepDirection,
): number | null {
  if (!positions.length) return null;
  const index = currentIndex(positions, scrollY);

  if (direction === 'forward') {
    const next = positions[index + 1];
    return next === undefined ? null : next;
  }

  // Going back from somewhere below a section's own top returns to that top
  // first. Only a reader already resting there goes to the one before it.
  const current = positions[index];
  if (index >= 0 && current !== undefined && scrollY > current + SLACK) return current;
  const previous = positions[index - 1];
  return previous === undefined ? null : previous;
}

/**
 * Whether this section still has content off screen in the gesture's direction,
 * in which case the gesture is its own to scroll and no step happens.
 *
 * This is the rule the stepping is built around: a section is left only once it
 * has been seen to its edge. Most sections are one screen and are always at both
 * edges at once, so every gesture on them steps; the roadmap chapter is a single
 * band several screens tall and scrolls a line at a time until its foot.
 */
export function hasRoomToScroll(
  section: SectionBox,
  scrollY: number,
  viewportHeight: number,
  direction: StepDirection,
): boolean {
  if (direction === 'forward') {
    const bottom = section.top + section.height;
    return bottom > scrollY + viewportHeight + SLACK;
  }
  return section.top < scrollY - SLACK;
}
