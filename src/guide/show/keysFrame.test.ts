/**
 * The card's frame, and the ceiling on how large it is drawn.
 *
 * The frame has the box's own proportions so the card fills it, which means the
 * drawn size of everything in it is the box's height over the frame's height.
 * Unbounded, that grows for as long as the window does: a 4K monitor drew the
 * title at twice the size a 1080p one did, and the passage placed under it in
 * `rem` was left behind and overlapped.
 *
 * So there are two things to hold: below the ceiling the frame is what it always
 * was, and above it the frame grows instead of the picture. Both are arithmetic,
 * which is why they are pinned here rather than in a story: no browser is needed
 * to prove the number stops climbing, and none of this is visible to a runner
 * that loads no stylesheet.
 */
import { describe, expect, it } from 'vitest';
import { MAX_UNIT, drawnUnit, frameFor } from './keysFrame';

/** The `viewBox` string back as numbers. */
const boxOf = (viewBox: string): { x: number; y: number; w: number; h: number } => {
  const [x, y, w, h] = viewBox.split(' ').map(Number);
  return { x: x!, y: y!, w: w!, h: h! };
};

describe('the card frame', () => {
  it('has the box proportions, so the card fills it and is never letterboxed', () => {
    for (const aspect of [16 / 9, 4 / 3, 21 / 9, 1, 0.75]) {
      for (const height of [undefined, 600, 1000, 2000, 4000]) {
        const { w, h } = boxOf(frameFor(aspect, height));
        expect(w / h).toBeCloseTo(aspect, 6);
      }
    }
  });

  it('is centred on the title, whatever shape the box is', () => {
    const { x, y, w, h } = boxOf(frameFor(16 / 9, 2000));
    // The title's own centre in the film's space: the mark's left rim to the
    // end of the name in the lockup beside it.
    expect(x + w / 2).toBeCloseTo(913, 6);
    expect(y + h / 2).toBeCloseTo(540, 6);
  });

  it('is unchanged by a box the card is already drawn smaller than', () => {
    // A film frame is 1080 tall, so anything under 1080 * MAX_UNIT is below the
    // ceiling and asks nothing of it.
    const under = FILM_H * MAX_UNIT - 1;
    expect(frameFor(16 / 9, under)).toBe(frameFor(16 / 9));
    expect(frameFor(16 / 9, 400)).toBe(frameFor(16 / 9));
  });

  it('grows the frame, not the picture, once the ceiling is reached', () => {
    const tall = boxOf(frameFor(16 / 9, 4000));
    expect(tall.h).toBeCloseTo(4000 / MAX_UNIT, 6);
    // Twice the window, the same drawn size: the extra is air.
    expect(boxOf(frameFor(16 / 9, 8000)).h).toBeCloseTo(2 * tall.h, 6);
  });

  it('never draws a film unit larger than the ceiling', () => {
    for (const height of [400, 800, 1000, 1080, 1350, 1440, 2160, 4320]) {
      expect(drawnUnit(16 / 9, height)).toBeLessThanOrEqual(MAX_UNIT + 1e-9);
    }
  });

  it('draws the unit the box asks for while that is under the ceiling', () => {
    // 1080p, where the band is most of the window: the card is drawn below 1:1
    // and the ceiling is not in play.
    expect(drawnUnit(16 / 9, 1000)).toBeCloseTo(1000 / FILM_H, 6);
  });

  it('holds the ceiling on a box too narrow to hold the title at that height', () => {
    // A portrait box widens to the title's minimum and takes the height its own
    // proportions then ask for, which is taller than a film frame. The drawn unit
    // still may not cross the ceiling.
    const aspect = 0.6;
    const { w, h } = boxOf(frameFor(aspect, 3000));
    expect(w).toBeGreaterThanOrEqual(1180);
    expect(w / h).toBeCloseTo(aspect, 6);
    expect(drawnUnit(aspect, 3000)).toBeLessThanOrEqual(MAX_UNIT + 1e-9);
  });
});

/** A film frame's height, the floor every frame is at least as tall as. */
const FILM_H = 1080;
