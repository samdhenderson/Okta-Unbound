/**
 * @module guide/show/keysFrame
 * @description Where the title card's frame goes, and how large it is drawn.
 *
 * `keysGeometry` is the handoff's arithmetic: where each key is at a given
 * moment, in the film's own 1920x1080 space. This is the other half, and it is
 * the guide's own decision rather than the handoff's: which part of that space a
 * given browser window sees, and the ceiling on how many screen pixels one film
 * unit may take.
 *
 * A module of its own, so the component file stays a component file and so the
 * ceiling can be pinned without a browser (`keysFrame.test.ts`). None of it needs
 * layout, and a runner that loads no stylesheet could not see it anyway.
 */

import { type KeyPose, PX, PY, R, S } from './keysGeometry';

/**
 * A key's transform: to its place, turned, then scaled about its own pivot.
 *
 * Both the card and the mark draw the same glyph from the same poses, so the one
 * string that turns a pose into an attribute lives here rather than twice.
 */
export const transformOf = (pose: KeyPose): string =>
  `translate(${pose.x.toFixed(2)} ${pose.y.toFixed(2)}) rotate(${pose.deg.toFixed(3)}) scale(${S}) translate(${-PX} ${-PY})`;

/**
 * The settled title's own bounds in the film's coordinate space: from the mark's
 * left rim at 460 to the end of the sentence at 1568, on the logo's centre line.
 * The frame is built around this, so the card is centred on what it draws.
 */
export const TITLE_CX = 1014;
export const TITLE_CY = 540;

/**
 * The smallest frame the title is willing to sit in. Wider than the title
 * itself, so it is never flush to an edge, and a film frame tall.
 */
const FRAME_MIN_W = 1180;
const FRAME_MIN_H = 1080;

/**
 * The largest the card is drawn: how many screen pixels one film unit may take.
 *
 * The frame has the box's proportions, so without a ceiling the drawn size is
 * the box's height over a film frame, and it grows for as long as the window
 * does. On a 4K monitor that is twice what the same card is at 1080p: a sentence
 * set at 104 film units comes out over 200px tall, and everything placed
 * relative to it in screen units, the passage included, is left behind.
 *
 * Past the ceiling the frame grows instead of the picture, so the extra room a
 * tall window has becomes air around the title rather than a bigger title. The
 * value is a little over a film frame, so an ordinary window (where the card is
 * drawn below 1:1) is untouched and a large one still reads as larger.
 */
export const MAX_UNIT = 1.25;

/**
 * The frame for a box of this shape and size, as a `viewBox`: the smallest one
 * that holds the title, has the box's own proportions so it fills the box
 * exactly, and draws no film unit larger than {@link MAX_UNIT}. The card meets
 * all four edges of the window, which is the point of it. The keys descend from
 * above the top edge and the track runs out through the left one, and both of
 * those are edges of the screen rather than of a column.
 *
 * Whichever axis has slack takes it. On an ordinary landscape window that is the
 * width, and the extra goes mostly to the left, where the railroad runs.
 *
 * `drawnHeight` is the box's height in screen pixels, and is what the ceiling is
 * measured against. Without it the frame is a film frame tall, which is the
 * first paint, before anything has been measured.
 */
export function frameFor(aspect: number, drawnHeight?: number): string {
  const { w, h } = frameSize(aspect, drawnHeight);
  return `${TITLE_CX - w / 2} ${TITLE_CY - h / 2} ${w} ${h}`;
}

/** The frame's extent. Separate so the drawn unit can be read off the height. */
function frameSize(aspect: number, drawnHeight?: number): { w: number; h: number } {
  const ceiling = drawnHeight && drawnHeight > 0 ? drawnHeight / MAX_UNIT : 0;
  let h = Math.max(FRAME_MIN_H, ceiling);
  let w = h * aspect;
  // A box too narrow to hold the title at that height widens instead, and takes
  // the height the box's proportions then ask for.
  if (w < FRAME_MIN_W) {
    w = FRAME_MIN_W;
    h = w / aspect;
  }
  return { w, h };
}

/**
 * Screen pixels per film unit, for the box this frame was built for. The
 * stylesheet needs it: the passage sits under a sentence drawn in film units, so
 * its offset is that sentence's own size converted here, never a constant in
 * `rem` that a tall window leaves behind.
 */
export function drawnUnit(aspect: number, drawnHeight: number): number {
  return drawnHeight / frameSize(aspect, drawnHeight).h;
}

/**
 * How far below the title's centre line the card's lowest ink reaches, in film
 * units, with the air the passage should keep under it.
 *
 * The lowest ink is the mark, not the sentence: the settled logo is a ring of
 * keys centred on the same line the sentence is set on, and it hangs about three
 * times further below it than a descender does. Measuring the sentence alone is
 * what put the passage's first line through the bottom of the mark at every wide
 * size. `R` is the rim and a key standing on it reaches about 45 further out,
 * which is the same pair of numbers `show/KeysMark.tsx` frames itself with.
 */
const INK_BELOW_CENTRE = R + 45;

/**
 * The air between the card's lowest ink and the passage, in screen pixels.
 *
 * Page units, not film ones, because this is the space above a paragraph and a
 * paragraph is read at the page's scale whatever the title above it is doing. In
 * film units it would shrink with the card exactly where the card is smallest and
 * the gap is already tightest.
 */
const PASSAGE_AIR = 28;

/** The floor, for a window that draws the card small. Matches the old constant. */
const PASSAGE_FLOOR = 96;

/**
 * How far under the drawn centre line the passage sits, in screen pixels.
 *
 * The card is drawn in film units and the passage is set in the page's, so this
 * is the conversion: whatever the window does to the size of the title, the
 * paragraph under it keeps the same air. A constant in `rem` is what let a tall
 * window draw the title straight through it.
 */
export function passageDrop(aspect: number, drawnHeight: number): number {
  const unit = drawnUnit(aspect, drawnHeight);
  return Math.max(PASSAGE_FLOOR, unit * INK_BELOW_CENTRE + PASSAGE_AIR);
}
