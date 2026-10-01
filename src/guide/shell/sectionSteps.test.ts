/**
 * The stepping arithmetic.
 *
 * All of it is pure and takes measurements, which is the point: jsdom does no
 * layout, so a rule that had to read the page could not be tested at all. What a
 * real browser is still needed for is the hook that feeds these numbers in, and
 * that is checked by hand against a build.
 *
 * The cases below are the behaviours the browser's own snapping got wrong. It
 * chooses the nearest point when a gesture ends, so a gesture smaller than half
 * a screen was pulled back to the section it started in, and a slow scroll never
 * left at all. These pin the replacement: the direction decides, and a section is
 * left only once it has been seen to its edge.
 */
import { describe, expect, it } from 'vitest';
import {
  type SectionBox,
  currentIndex,
  hasRoomToScroll,
  restPosition,
  restPositions,
  stepTarget,
} from './sectionSteps';

/** A one screen section at `top`, the shape all but the roadmap's band has. */
const screenful = (top: number, height = 1000, margin = 40): SectionBox => ({
  top,
  height,
  margin,
});

/** Three screens in a row, the way a chapter lays out at 1080 tall. */
const CHAPTER = [screenful(40), screenful(1120), screenful(2200)];
const POSITIONS = restPositions(CHAPTER);

describe('where a section comes to rest', () => {
  it('is its top less the margin the stylesheet gives it', () => {
    expect(restPosition(screenful(1120))).toBe(1080);
  });

  it('puts the positions in page order whatever order they arrive in', () => {
    expect(restPositions([screenful(2200), screenful(40), screenful(1120)])).toEqual([
      0, 1080, 2160,
    ]);
  });
});

describe('which section the reader is on', () => {
  it('is the last one at or above the scroll', () => {
    expect(currentIndex(POSITIONS, 0)).toBe(0);
    expect(currentIndex(POSITIONS, 1080)).toBe(1);
    expect(currentIndex(POSITIONS, 2160)).toBe(2);
  });

  it('counts a section the page is part way down as the current one', () => {
    expect(currentIndex(POSITIONS, 1500)).toBe(1);
  });

  it('tolerates a resting position a fraction of a pixel short', () => {
    expect(currentIndex(POSITIONS, 1079.7)).toBe(1);
  });

  it('is nowhere above the first section', () => {
    expect(currentIndex(POSITIONS, -200)).toBe(-1);
  });
});

describe('where a step lands', () => {
  it('goes to the adjacent section, not the nearest one', () => {
    // A single pixel of intent from rest: the browser would have snapped this
    // back to 0, which is the whole defect.
    expect(stepTarget(POSITIONS, 1, 'forward')).toBe(1080);
    // And from just inside a section, still the next one and never the nearer
    // edge behind.
    expect(stepTarget(POSITIONS, 1085, 'forward')).toBe(2160);
  });

  it('returns to the top of the section the reader is part way down, going back', () => {
    expect(stepTarget(POSITIONS, 1500, 'back')).toBe(1080);
  });

  it('goes to the section before, once already resting on one', () => {
    expect(stepTarget(POSITIONS, 1080, 'back')).toBe(0);
  });

  it('has nowhere to go at either end, so the gesture is left alone', () => {
    expect(stepTarget(POSITIONS, 2160, 'forward')).toBeNull();
    expect(stepTarget(POSITIONS, 0, 'back')).toBeNull();
  });

  it('has nowhere to go with no sections at all', () => {
    expect(stepTarget([], 0, 'forward')).toBeNull();
  });
});

describe('whether the section still has scrolling of its own', () => {
  const viewport = 1080;

  it('has none either way when it is one screen, so every gesture steps', () => {
    const one = screenful(1120);
    expect(hasRoomToScroll(one, 1080, viewport, 'forward')).toBe(false);
    expect(hasRoomToScroll(one, 1080, viewport, 'back')).toBe(false);
  });

  it('has room below while a tall band runs past the fold', () => {
    // The roadmap: one band several screens deep.
    const tall: SectionBox = { top: 40, height: 4000, margin: 40 };
    expect(hasRoomToScroll(tall, 0, viewport, 'forward')).toBe(true);
    expect(hasRoomToScroll(tall, 1500, viewport, 'forward')).toBe(true);
  });

  it('runs out of room at the foot of a tall band, and only then steps', () => {
    const tall: SectionBox = { top: 40, height: 4000, margin: 40 };
    // Its foot is at 4040, so the fold reaches it at 4040 - 1080 = 2960, and the
    // slack gives that up a pixel early: 2958 still has a line to go, 2959 does
    // not. The boundary is pinned on both sides so a change to the slack has to
    // be deliberate.
    expect(hasRoomToScroll(tall, 2958, viewport, 'forward')).toBe(true);
    expect(hasRoomToScroll(tall, 2959, viewport, 'forward')).toBe(false);
  });

  it('has room above a tall band once the page is inside it', () => {
    const tall: SectionBox = { top: 40, height: 4000, margin: 40 };
    expect(hasRoomToScroll(tall, 1500, viewport, 'back')).toBe(true);
    expect(hasRoomToScroll(tall, 40, viewport, 'back')).toBe(false);
  });

  it('does not let a sub-pixel resting position read as room', () => {
    const one = screenful(1120);
    expect(hasRoomToScroll(one, 1080.4, viewport, 'forward')).toBe(false);
    expect(hasRoomToScroll(one, 1119.6, viewport, 'back')).toBe(false);
  });
});
