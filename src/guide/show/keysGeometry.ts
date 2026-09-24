/**
 * @module guide/show/keysGeometry
 * @description The overture's title card, as arithmetic: where each of the 18
 * keys is at a given moment, and what the wordmark is doing.
 *
 * Transcribed from the design handoff in `designDocs/Animation Title`, whose
 * README names `KeysTitlePiece.jsx` the single source of truth. Geometry,
 * proportions and easings are that file's; nothing here is an invention. Three
 * invariants come with it and the tests beside this file pin all three:
 *
 * 1. Exactly 18 keys exist in every frame, with stable identities. No key is
 *    created, destroyed, or faded. Every piece of motion is one of those 18
 *    changing formation.
 * 2. The track pitch equals the circle's arc pitch (`2 * PI * R / 18`). A
 *    track is the circle unrolled with arc length preserved, which is why the
 *    roll reads as a roll rather than a slide.
 * 3. There is no rotation discontinuity where a key joins the circle or
 *    detaches from it. A tie's orientation at detach is its spoke orientation,
 *    so it stops rotating and simply travels.
 *
 * The coordinate space is the film's, `0 0 1920 1080`, kept rather than
 * rescaled: every constant below is then the handoff's own number, and the
 * railroad has the width it was drawn to run off into. The guide crops that
 * space to whatever screen it is on.
 *
 * Time is in `--dur-tell` units, never seconds, so the card obeys the motion
 * scale like everything else in the guide. The handoff's scene lengths become
 * whole multiples of a tell and each scene's internal cues stay fractions of
 * their own scene, so retuning a scene's length cannot distort what happens
 * inside it.
 */

/** The key glyph: the mark's top spoke, in the 36x36 logo's coordinates. */
export const KEY_PATH =
  'm19.8.26-.74 9.12c-.35-.04-.7-.06-1.06-.06-.45 0-.89.03-1.32.1L16.26 5c-.01-.14.1-.26.24-.26h.75L16.89.27c-.01-.14.1-.26.23-.26h2.45c.14 0 .25.12.23.26Z';

/** How many keys. The logo is one key rotated about its centre in 20 degree steps. */
export const N = 18;

/** Screen scale applied to the 36x36 glyph. */
export const S = 10;

/** The key's own pivot, in glyph coordinates. Its tip points up. */
export const PX = 18;
export const PY = 4.715;

/** Spoke radius: logo centre to key centre, on screen. */
export const R = (PX - PY) * S;

/** Track pitch. Equal to the circle's arc pitch, by construction. */
export const P = (2 * Math.PI * R) / N;

/** Logo centre. `CX0` while the keys arrive, `CX1` once the wordmark is beside it. */
export const CY = 540;
export const CX0 = 960;
export const CX1 = 640;

const D2R = Math.PI / 180;

/** How far the roll turns, in degrees: enough to feed or shed all 18 keys and clear the frame. */
const SWEEP = 760;

/* ------------------------------------------------------------------------ */
/* Easing                                                                    */
/* ------------------------------------------------------------------------ */

/*
 * The handoff's curves, as JS. `useCountUp` sets the precedent for a
 * numeric easing outside the stylesheet: its `easeOut` is documented as the JS
 * analogue of `--ease-standard`. These five are analogues in the same sense,
 * each named for the token role it stands in for, and they are deliberately
 * not the six `--ease-*` tokens: a roll that has to read as one physical
 * object needs curves that pair, an accelerating exit against a decelerating
 * entrance, and the design settled which.
 */

/** Decelerating. The keys arriving, in the role of `--ease-entrance`. */
const easeOutQuad = (t: number): number => 1 - (1 - t) * (1 - t);

/** Accelerating, and it pulls away like a train. The role of `--ease-exit`. */
const easeInQuad = (t: number): number => t * t;

/** Both ends eased. The logo's slide to its place, in the role of `--ease-standard`. */
const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Decelerating, gentler than the quad. The wordmark landing and the camera settling. */
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

/* ------------------------------------------------------------------------ */
/* The timeline                                                              */
/* ------------------------------------------------------------------------ */

/**
 * Scene lengths, in tells. The handoff's seconds were 4.0, 2.6, 4.0 and 0.5;
 * these are the nearest whole tells that keep those proportions. Arrive is 7
 * because `--guide-overture` in `guide.css` is already seven tells, declared as
 * how long the overture's assembly takes before the dock is allowed in, so the
 * two agree by construction rather than by coincidence.
 */
const ARRIVE = 7;
const TITLE = 4;
const RAILROAD = 6;

/**
 * The scene the film does not have. It ends on an empty frame and loops; here
 * the card resolves into the page instead, so the last scene is the one where
 * the passage arrives under the word that stayed.
 */
const SETTLE = 3;

/** When each scene starts, in tells. */
const AT_TITLE = ARRIVE;
const AT_RAILROAD = AT_TITLE + TITLE;
const AT_SETTLE = AT_RAILROAD + RAILROAD;

/** The whole card, in tells. It plays once and holds, like every other show here. */
export const RUN = ARRIVE + TITLE + RAILROAD + SETTLE;

/** A cue inside a scene: `[start, end]` in tells, from fractions of that scene. */
const cue = (at: number, length: number, from: number, to: number): [number, number] => [
  at + from * length,
  at + to * length,
];

/* Every fraction below is the handoff's own cue divided by its scene's length. */
const BETA_IN = cue(0, ARRIVE, 0.1 / 4.0, 3.7 / 4.0);
const SHIFT = cue(AT_TITLE, TITLE, 0, 0.9 / 2.6);
const WORD_IN = cue(AT_TITLE, TITLE, 0.45 / 2.6, 1.2 / 2.6);
const BETA_OUT = cue(AT_RAILROAD, RAILROAD, 0.2 / 4.0, 3.8 / 4.0);

/*
 * The departure, which is this card's rather than the film's. The film fades the
 * whole wordmark out with the track. Here the sentence comes apart on its comma:
 * "Okta," leaves behind the train it named, and "unbound." is what is left, which
 * is the one word the passage underneath then explains.
 */
/*
 * The lead waits for the circle to be empty before it goes. It sits to the right
 * of the logo's place, so anything moving left crosses it; by 0.6 of the
 * railroad the last key has been shed and there is nothing left to cross. This
 * is the film's own cue for letting the wordmark go, to within a twentieth of
 * the scene.
 */
const LEAD_OUT = cue(AT_RAILROAD, RAILROAD, 0.6, 1);
const REST_CENTRE = cue(AT_RAILROAD, RAILROAD, 0.45, 1);
const PASSAGE_IN = cue(AT_SETTLE, SETTLE, 0, 0.55);

/** How far a ramp has run at `t`, from 0 before it starts to 1 after it ends. */
function ramp(t: number, [start, end]: [number, number], ease: (x: number) => number): number {
  if (t <= start) return 0;
  if (t >= end) return 1;
  return ease((t - start) / (end - start));
}

/* ------------------------------------------------------------------------ */
/* Poses                                                                     */
/* ------------------------------------------------------------------------ */

/** Where one key is, and how it is turned. `id` is the key, stable for the whole card. */
export interface KeyPose {
  id: number;
  x: number;
  y: number;
  deg: number;
}

/** A degree value brought into `[0, 360)`. */
const mod360 = (deg: number): number => ((deg % 360) + 360) % 360;

/** The base angle of key `j` on the circle, in degrees. */
const baseAngle = (j: number): number => (j - 8.5) * 20;

/** A key's place on the circle at angle `phi` degrees, pointing radially outward. */
function onCircle(id: number, phi: number, cx: number): KeyPose {
  const rad = phi * D2R;
  return { id, x: cx - R * Math.cos(rad), y: CY + R * Math.sin(rad), deg: -90 - phi };
}

/**
 * The arrival: a vertical track of rungs descends the right side of the logo's
 * place, and the right spoke (`phi = 180`) takes one up on every step of the
 * roll. `beta` runs down from `SWEEP` to 0; at 0 the logo is whole.
 *
 * This is the railroad reversed and turned 90 degrees, which is why one set of
 * constants serves both.
 */
export function arrivalPoses(beta: number, cx: number): KeyPose[] {
  const poses: KeyPose[] = [];
  for (let id = 0; id < N; id += 1) {
    const phi0 = baseAngle(id);
    const joins = mod360(180 - phi0);
    if (beta < joins) poses.push(onCircle(id, phi0 + beta, cx));
    // A rung: horizontal, tip pointing right, its distance up the track the
    // arc it has yet to travel. Turned 90 degrees from the spoke it becomes,
    // so joining the circle costs no rotation.
    else poses.push({ id, x: cx + R, y: CY - (beta - joins) * D2R * R, deg: 90 });
  }
  return poses;
}

/**
 * The departure: the circle rolls and whichever key reaches the bottom spoke
 * (`phi = 90`) detaches as a tie of a horizontal track, laying out leftward at
 * the rim's own tangential speed. `beta` runs up from 0, and the circle empties
 * completely before the track clears the frame.
 */
export function departurePoses(beta: number): KeyPose[] {
  const poses: KeyPose[] = [];
  for (let id = 0; id < N; id += 1) {
    const phi0 = baseAngle(id);
    const sheds = mod360(phi0 - 90);
    if (beta < sheds) poses.push(onCircle(id, phi0 - beta, CX1));
    // A tie: vertical, tip pointing down, which is exactly the orientation the
    // bottom spoke had. It stops rotating and only travels.
    else poses.push({ id, x: CX1 - (beta - sheds) * D2R * R, y: CY + R, deg: -180 });
  }
  return poses;
}

/** Where the logo's centre is at `t`: it slides left to make room for the wordmark. */
export function centreAt(t: number): number {
  return CX0 + (CX1 - CX0) * ramp(t, SHIFT, easeInOutCubic);
}

/** All 18 keys at `t` tells into the card. Always 18, always the same ids. */
export function posesAt(t: number): KeyPose[] {
  if (t < AT_RAILROAD) {
    return arrivalPoses(SWEEP * (1 - ramp(t, BETA_IN, easeOutQuad)), centreAt(t));
  }
  return departurePoses(SWEEP * ramp(t, BETA_OUT, easeInQuad));
}

/** The settled logo: the pose the card holds under reduced motion, and its still. */
export function settledPoses(): KeyPose[] {
  return arrivalPoses(0, CX1);
}

/** Tells the arrival alone takes. The narrow card is spent after this. */
export const ARRIVAL_RUN = ARRIVE;

/**
 * The arrival alone, centred where the logo settles: the whole of the narrow
 * treatment (`show/KeysMark`).
 *
 * Same sweep, same cue, same easing as the wide card's first phase, so the two
 * are one object at two aspect ratios rather than two animations. What portrait
 * drops is everything the sentence needed: the slide left ({@link centreAt}),
 * the wordmark, and the railroad that cleared the stage for it. What it keeps
 * is the part that says the mark builds itself.
 */
export function arrivalAt(t: number): KeyPose[] {
  return arrivalPoses(SWEEP * (1 - ramp(t, BETA_IN, easeOutQuad)), CX1);
}

/** How far the sentence has arrived at `t`: 1 once it is in place and opaque. */
export function sentenceAt(t: number): { opacity: number; dx: number } {
  const landed = ramp(t, WORD_IN, easeOutCubic);
  return { opacity: landed, dx: (1 - landed) * -28 };
}

/**
 * How far "Okta," has left, in the frame's units. It goes the way the track
 * goes, on the track's own curve, so it reads as leaving with it rather than as
 * a second thing that happens to move at the same time.
 */
export function leadOutAt(t: number): number {
  return -LEAD_TRAVEL * ramp(t, LEAD_OUT, easeInQuad);
}

/** How far "Okta," travels before it is well clear of any frame the card is drawn in. */
const LEAD_TRAVEL = 2600;

/**
 * How far "unbound." has moved to the middle: 0 where the sentence set it, 1
 * centred on the card. It never fades and it never changes size. It is the same
 * word in the same setting, standing where the sentence left it.
 */
export function restCentredAt(t: number): number {
  return ramp(t, REST_CENTRE, easeInOutCubic);
}

/** How far the passage has arrived: 0 before it is due, 1 once it is fully in. */
export function passageAt(t: number): number {
  return ramp(t, PASSAGE_IN, easeOutCubic);
}

/** Where the wordmark sits: clear of the logo's rim by a fixed margin, on the logo's centre line. */
export const WORD_X = CX1 + R + 150;
export const WORD_Y = CY + 34;

/**
 * The camera's scale at `t`. It eases in barely perceptibly across the arrival
 * and holds at 1 from the title on, so the card settles rather than stops.
 */
export function cameraAt(t: number): number {
  return 1.012 + (1 - 1.012) * ramp(t, [0, AT_RAILROAD], easeOutCubic);
}
