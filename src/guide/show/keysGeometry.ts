/**
 * @module guide/show/keysGeometry
 * @description The overture's title card, as arithmetic: where each of the 18
 * keys is at a given moment, and what the lockup is doing.
 *
 * Two handoffs meet here. The roll (the keys descending a track and taken up
 * by a rolling ring, and the ring shedding them as a railroad) is transcribed
 * from `designDocs/Animation Title`, whose `KeysTitlePiece.jsx` is its source
 * of truth. The mark itself, the **U** the keys rest as and the scripted
 * U↔ring tween between it and the ring, is the side panel's own
 * (`sidepanel/components/shared/unboundGeometry`, from
 * `design_handoff_unbound_mark`), and this module only adapts it: the U pose,
 * the ring-slot mapping, the polar blend, the key-shape morph and the two
 * easings are imported, never restated.
 *
 * The beats: the keys roll in and close the ring; on the frame it closes, the
 * ring unfurls into the U in the handoff's clockwise wave; the U slides left
 * and the lockup lands beside it; the U curls back to the ring and the ring
 * departs as a railroad, taking "for Okta" with it; "Unbound" moves to the
 * middle and the passage rises under it.
 *
 * The usage rule behind that order: the closed ring is Okta's logo, so it is
 * never a resting pose. It exists only in motion, for the single frame where
 * the arrival hands over to the unfurl and the single frame where the curl
 * hands over to the railroad. The settled pose, the still and the
 * reduced-motion frame are all the U.
 *
 * Four invariants, and the tests beside this file pin each one:
 *
 * 1. Exactly 18 keys exist in every frame, with stable identities. No key is
 *    created, destroyed, or faded. Every piece of motion is those 18 changing
 *    formation.
 * 2. The track pitch equals the ring's arc pitch (`2 * PI * R / 18`). A track
 *    is the ring unrolled with arc length preserved, which is why the roll
 *    reads as a roll rather than a slide.
 * 3. There is no rotation discontinuity anywhere: not where a key joins the
 *    ring or detaches from it, and not at the four hand-overs between the roll
 *    and the tween (ring closed → unfurl, unfurl → U, U → curl, curl →
 *    railroad). A tie's orientation at detach is its spoke orientation, and a
 *    tween starts from exactly the pose the roll left.
 * 4. The settled pose is the panel's U pose, scaled into the film by
 *    {@link UNIT}, and the closed ring is never held.
 *
 * The coordinate space is the film's, `0 0 1920 1080`, kept rather than
 * rescaled: every roll constant below is then the handoff's own number. The
 * mark's 46-unit box is scaled up into it by {@link toFilm}, the one adapter.
 *
 * Time is in `--dur-tell` units, never seconds, so the card obeys the motion
 * scale like everything else in the guide. The roll's scene lengths are whole
 * multiples of a tell and each scene's internal cues stay fractions of their
 * own scene. The tween is timed in the panel's seconds, and
 * {@link TELLS_PER_HANDOFF_SECOND} is the one conversion.
 */
import {
  type KeyPose as MarkPose,
  N as MARK_N,
  PITCH,
  PIVOT_X,
  PIVOT_Y,
  R as MARK_R,
  RING_POSE,
  TWEEN_DURATION,
  U_FIT,
  U_POSE,
  near,
  tweenFrame,
} from '../../sidepanel/components/shared/unboundGeometry';

/** The key glyph, from the side panel's mark so there is one key path in the repo. */
export { KEY_PATH } from '../../sidepanel/components/shared/unboundGeometry';

/** How many keys: the mark's own 18. */
export const N = MARK_N;

/** Screen scale applied to the 36x36 glyph while it rolls. */
export const S = 10;

/** The key's own pivot, in glyph coordinates. Its tip points up. */
export const PX = PIVOT_X;
export const PY = PIVOT_Y;

/** Spoke radius: ring centre to key centre, on screen. */
export const R = (PX - PY) * S;

/**
 * Film units per mark unit: the film's ring radius over the mark's. The
 * mark's ring and the film's are the same ring, so this is the glyph scale
 * {@link S} by construction, and it is the only scaling the adapter applies.
 */
export const UNIT = R / MARK_R;

/**
 * How far the mark's ink can reach from its centre, in film units: half the
 * box the panel fits the U into. The U is the taller of the two formations
 * (the ring's keys reach `R + 45`), so this bounds both.
 */
export const MARK_REACH = (U_FIT / 2) * UNIT;

/** Track pitch. Equal to the ring's arc pitch, by construction. */
export const P = (2 * Math.PI * R) / N;

/** Mark centre. `CX0` while the keys arrive and unfurl, `CX1` once the lockup is beside it. */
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
 * The roll's curves, as JS. `useCountUp` sets the precedent for a numeric
 * easing outside the stylesheet: its `easeOut` is documented as the JS analogue
 * of `--ease-standard`. These four are analogues in the same sense, each named
 * for the token role it stands in for, and they are deliberately not the
 * `--ease-*` tokens: a roll that has to read as one physical object needs
 * curves that pair, an accelerating exit against a decelerating entrance, and
 * the design settled which. The tween's two curves (back-out for the unfurl,
 * smoothstep for the curl) are the panel's and arrive inside `tweenFrame`.
 */

/** Decelerating. The keys arriving, in the role of `--ease-entrance`. */
const easeOutQuad = (t: number): number => 1 - (1 - t) * (1 - t);

/** Accelerating, and it pulls away like a train. The role of `--ease-exit`. */
const easeInQuad = (t: number): number => t * t;

/** Both ends eased. The mark's slide to its place, in the role of `--ease-standard`. */
const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Decelerating, gentler than the quad. The lockup landing and the camera settling. */
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

/* ------------------------------------------------------------------------ */
/* The tween's clock                                                         */
/* ------------------------------------------------------------------------ */

/**
 * Tells per second of the panel's tween. The handoff times the U↔ring tween
 * in seconds (`TWEEN_TIMING`: a 25ms stagger and 750ms per key for the
 * unfurl, about 650ms for the curl). Two tells to the second is the ratio the
 * shipped motion scale draws (`--dur-tell` is 500ms), so on a default scale
 * the wave plays at exactly the handoff's pace, and a slower or faster scale
 * stretches it with everything else on the page. A ratio, not a mirror of the
 * token: no duration is ever read from it.
 */
export const TELLS_PER_HANDOFF_SECOND = 2;

/** The unfurl, ring → U, in tells: the handoff's ~1.18s, which is 2.35. */
export const UNFURL_TELLS = TWEEN_DURATION.toU * TELLS_PER_HANDOFF_SECOND;

/** The curl, U → ring, in tells: the handoff's 0.65s, which is 1.3. */
export const CURL_TELLS = TWEEN_DURATION.toRing * TELLS_PER_HANDOFF_SECOND;

/* ------------------------------------------------------------------------ */
/* The timeline                                                              */
/* ------------------------------------------------------------------------ */

/**
 * Scene lengths, in tells. The roll handoff's seconds were 4.0, 2.6 and 4.0
 * for arrive, title and railroad; these are the nearest whole tells that keep
 * those proportions. Arrive is 7 because `--guide-overture` in `guide.css` is
 * already seven tells, declared as how long the overture's assembly takes
 * before the dock is allowed in, so the two agree by construction rather than
 * by coincidence.
 */
const ARRIVE = 7;

/**
 * The ring becoming the U, which the roll handoff does not have. Three whole
 * tells: the {@link UNFURL_TELLS} wave from the scene's first frame, then the
 * U holds alone at the centre for the rest before it slides.
 */
const UNFURL = 3;
const TITLE = 4;

/**
 * The railroad, with the curl in front of it. The roll handoff's six tells of
 * railroad, plus one for the U to become the ring again before the ring can
 * roll away: the curl ({@link CURL_TELLS}) starts on the scene's first frame
 * and the sweep starts on the frame it ends.
 */
const RAILROAD = 7;

/**
 * The scene the film does not have. It ends on an empty frame and loops; here
 * the card resolves into the page instead, so the last scene is the one where
 * the passage arrives under the word that stayed.
 */
const SETTLE = 3;

/** When each scene starts, in tells. */
const AT_UNFURL = ARRIVE;
const AT_TITLE = AT_UNFURL + UNFURL;
const AT_RAILROAD = AT_TITLE + TITLE;
const AT_SETTLE = AT_RAILROAD + RAILROAD;

/** Where the curl ends and the ring starts to roll away, in tells. */
const AT_SHED = AT_RAILROAD + CURL_TELLS;

/** The whole card, in tells. It plays once and holds, like every other show here. */
export const RUN = AT_SETTLE + SETTLE;

/** When each beat starts, in tells: the scene starts, and the frame the curl ends. */
export const CUES = {
  unfurl: AT_UNFURL,
  title: AT_TITLE,
  railroad: AT_RAILROAD,
  shed: AT_SHED,
  settle: AT_SETTLE,
} as const;

/** A cue inside a scene: `[start, end]` in tells, from fractions of that scene. */
const cue = (at: number, length: number, from: number, to: number): [number, number] => [
  at + from * length,
  at + to * length,
];

/*
 * Every fraction below is the roll handoff's own cue divided by its scene's
 * length, with one change at each end of the ring's life. The film holds the
 * closed ring for its arrival's last 0.3s and again for its railroad's first
 * 0.2s; this card never rests on the closed ring, so the arrival runs to the
 * end of its scene (the frame the unfurl starts) and the sweep starts on the
 * frame the curl ends.
 */
const BETA_IN = cue(0, ARRIVE, 0.1 / 4.0, 1);
const SHIFT = cue(AT_TITLE, TITLE, 0, 0.9 / 2.6);
const WORD_IN = cue(AT_TITLE, TITLE, 0.45 / 2.6, 1.2 / 2.6);
const BETA_OUT: [number, number] = [AT_SHED, AT_RAILROAD + RAILROAD * (3.8 / 4.0)];

/*
 * The departure, which is this card's rather than the film's. The film fades the
 * whole wordmark out with the track. Here the lockup comes apart: "for Okta"
 * leaves on the train, and "Unbound" is what is left, which is the one word the
 * passage underneath then explains.
 */

/** The roll angle at which the last key leaves the ring: the largest shed angle. */
const LAST_SHED = Math.max(...Array.from({ length: N }, (_, id) => mod360(baseAngle(id) - 90)));

/**
 * The frame the ring is empty, in tells: the sweep's ease-in, inverted at the
 * last key's shed angle. Both lines of the lockup move left, across the mark's
 * place, so neither moves before this. Derived rather than tuned, so a change
 * to the sweep cannot walk a word into a key.
 */
const RING_EMPTY = BETA_OUT[0] + (BETA_OUT[1] - BETA_OUT[0]) * Math.sqrt(LAST_SHED / SWEEP);

const LEAD_OUT: [number, number] = [RING_EMPTY, AT_SETTLE];
const REST_CENTRE: [number, number] = [RING_EMPTY, AT_SETTLE];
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

/**
 * Where one key is, how it is turned, what shape it has and how large it is
 * drawn. `id` is the key, stable for the whole card.
 */
export interface KeyPose {
  id: number;
  x: number;
  y: number;
  deg: number;
  /** The key's shape morph, `0` the angled Okta key → `1` squared (`keyPath`). */
  m: number;
  /** The glyph's scale on screen: {@link S} while it rolls, a little less in the U. */
  s: number;
}

/** A degree value brought into `[0, 360)`. A declaration, so the timeline above can use it. */
function mod360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** The base angle of key `j` on the ring, in degrees. */
function baseAngle(j: number): number {
  return (j - 8.5) * 20;
}

/**
 * Which of the mark's ring slots film key `id` occupies when the ring is
 * closed. The film measures a key's angle anticlockwise from the left (`phi`)
 * and the mark clockwise from the top, so the slot is the film's spoke
 * bearing, `-90 - phi`, read in the mark's 20 degree steps. Every closed-ring
 * key lands exactly on a slot, so the U each key unfurls to is the mark's own.
 */
export function slotOf(id: number): number {
  return Math.round(mod360(-90 - baseAngle(id)) / PITCH) % N;
}

/**
 * The adapter: a pose in the mark's 46-unit box, centred on the origin, as
 * film key `id` drawn about a centre at `(cx, CY)`. Position and scale grow by
 * {@link UNIT}; rotation and shape carry over as they are.
 */
export function toFilm(pose: MarkPose, id: number, cx: number): KeyPose {
  return {
    id,
    x: cx + pose.x * UNIT,
    y: CY + pose.y * UNIT,
    deg: pose.deg,
    m: pose.m,
    s: pose.s * UNIT,
  };
}

/** A key's place on the ring at angle `phi` degrees, pointing radially outward. */
function onCircle(id: number, phi: number, cx: number): KeyPose {
  const rad = phi * D2R;
  return { id, x: cx - R * Math.cos(rad), y: CY + R * Math.sin(rad), deg: -90 - phi, m: 0, s: S };
}

/** A key off the ring, on a track: the angled key at rolling size. */
const onTrack = (id: number, x: number, y: number, deg: number): KeyPose => ({
  id,
  x,
  y,
  deg,
  m: 0,
  s: S,
});

/**
 * The arrival: a vertical track of rungs descends the right side of the mark's
 * place, and the right spoke (`phi = 180`) takes one up on every step of the
 * roll. `beta` runs down from `SWEEP` to 0; at 0 the ring has just closed.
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
    // so joining the ring costs no rotation.
    else poses.push(onTrack(id, cx + R, CY - (beta - joins) * D2R * R, 90));
  }
  return poses;
}

/**
 * The departure: the ring rolls and whichever key reaches the bottom spoke
 * (`phi = 90`) detaches as a tie of a horizontal track, laying out leftward at
 * the rim's own tangential speed. `beta` runs up from 0, and the ring empties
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
    else poses.push(onTrack(id, CX1 - (beta - sheds) * D2R * R, CY + R, -180));
  }
  return poses;
}

/**
 * How many whole turns separate film key `id`'s closed-ring rotation from its
 * slot's in the mark: `onCircle` names a spoke `-90 - phi`, the mark names it
 * `slot * 20`, and the two are the same turn by a different count.
 */
const turnOffset = (id: number): number => -90 - baseAngle(id) - RING_POSE[slotOf(id)].deg;

/**
 * The panel's tween, `tells` into it, as film keys about `(cx, CY)`. Each
 * key's rotation is carried onto the roll's count by a constant whole number
 * of turns ({@link turnOffset}), so the unfurl starts on exactly the number the
 * arrival ended on, and no frame inside the tween jumps.
 */
function tweenPoses(dir: 'toU' | 'toRing', tells: number, cx: number): KeyPose[] {
  const frame = tweenFrame(dir, tells / TELLS_PER_HANDOFF_SECOND);
  return Array.from({ length: N }, (_, id) => {
    const pose = toFilm(frame[slotOf(id)], id, cx);
    return { ...pose, deg: pose.deg + turnOffset(id) };
  });
}

/**
 * The resting U about `(cx, CY)`: the mark's {@link U_POSE} through the
 * adapter, each rotation counted the way the unfurl's last frame counts it.
 */
function uPoses(cx: number): KeyPose[] {
  return Array.from({ length: N }, (_, id) => {
    const slot = slotOf(id);
    const pose = toFilm(U_POSE[slot], id, cx);
    return { ...pose, deg: near(pose.deg, RING_POSE[slot].deg) + turnOffset(id) };
  });
}

/** Where the mark's centre is at `t`: it slides left to make room for the lockup. */
export function centreAt(t: number): number {
  return CX0 + (CX1 - CX0) * ramp(t, SHIFT, easeInOutCubic);
}

/** The arrival and the unfurl about a centre: the part of the card both treatments share. */
function buildAt(t: number, cx: number): KeyPose[] {
  if (t < AT_UNFURL) return arrivalPoses(SWEEP * (1 - ramp(t, BETA_IN, easeOutQuad)), cx);
  if (t < AT_UNFURL + UNFURL_TELLS) return tweenPoses('toU', t - AT_UNFURL, cx);
  return uPoses(cx);
}

/** All 18 keys at `t` tells into the card. Always 18, always the same ids. */
export function posesAt(t: number): KeyPose[] {
  if (t < AT_RAILROAD) return buildAt(t, centreAt(t));
  if (t < AT_SHED) return tweenPoses('toRing', t - AT_RAILROAD, CX1);
  return departurePoses(SWEEP * ramp(t, BETA_OUT, easeInQuad));
}

/** The settled mark: the U, the pose the card holds under reduced motion, and its still. */
export function settledPoses(): KeyPose[] {
  return uPoses(CX1);
}

/** Tells the arrival and the unfurl take. The narrow mark is spent after this. */
export const ARRIVAL_RUN = AT_TITLE;

/**
 * The arrival and the unfurl alone, centred where the mark settles: the whole
 * of the narrow treatment (`show/KeysMark`).
 *
 * Same sweep, same cue, same easing, same wave as the wide card's first two
 * scenes, so the two are one object at two aspect ratios rather than two
 * animations. What portrait drops is everything the lockup needed: the slide
 * left ({@link centreAt}), the words, and the railroad that cleared the stage
 * for them. What it keeps is the part that says the mark builds itself.
 */
export function arrivalAt(t: number): KeyPose[] {
  return buildAt(t, CX1);
}

/** How far the lockup has arrived at `t`: 1 once it is in place and opaque. */
export function lockupAt(t: number): { opacity: number; dx: number } {
  const landed = ramp(t, WORD_IN, easeOutCubic);
  return { opacity: landed, dx: (1 - landed) * -28 };
}

/**
 * How far "for Okta" has left, in the frame's units. It goes the way the track
 * goes, on the track's own curve, so it reads as leaving with it rather than as
 * a second thing that happens to move at the same time.
 */
export function leadOutAt(t: number): number {
  return -LEAD_TRAVEL * ramp(t, LEAD_OUT, easeInQuad);
}

/** How far "for Okta" travels before it is well clear of any frame the card is drawn in. */
const LEAD_TRAVEL = 2600;

/**
 * How far "Unbound" has moved to the middle: 0 where the lockup set it, 1
 * centred on the card. It never fades and it never changes size. It is the
 * same word in the same setting, standing where the lockup left it.
 */
export function restCentredAt(t: number): number {
  return ramp(t, REST_CENTRE, easeInOutCubic);
}

/** How far the passage has arrived: 0 before it is due, 1 once it is fully in. */
export function passageAt(t: number): number {
  return ramp(t, PASSAGE_IN, easeOutCubic);
}

/**
 * Where the lockup sits: clear of the mark's rim by a fixed margin. The U is
 * no wider than the ring (both reach about `R + 45` sideways), so the margin
 * the roll handoff set against the ring holds against the U.
 */
export const WORD_X = CX1 + R + 150;

/**
 * The lockup the card draws, per the mark's handoff: the name in semibold, and
 * the byline under it at half the size in neutral-600. A brand setting rather
 * than a sentence, so it is the card's own and not the chapter registry's.
 */
export const LOCKUP = { name: 'Unbound', byline: 'for Okta' } as const;

/** "Unbound" in the film's units, and its baseline: the lockup's block is centred on `CY`. */
export const WORD_SIZE = 104;
export const WORD_Y = CY + 8;

/** "for Okta", at half the name's size per the lockup, on its own line below it. */
export const BYLINE_SIZE = WORD_SIZE / 2;
export const BYLINE_Y = WORD_Y + 60;

/**
 * The camera's scale at `t`. It eases in barely perceptibly across the arrival
 * and the unfurl and holds at 1 from the railroad on, so the card settles
 * rather than stops.
 */
export function cameraAt(t: number): number {
  return 1.012 + (1 - 1.012) * ramp(t, [0, AT_RAILROAD], easeOutCubic);
}
