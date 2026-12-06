/**
 * @module sidepanel/components/shared/unboundGeometry
 * @description The Unbound mark as arithmetic: the one key glyph and its shape morph, the
 * 18-key **U** the mark rests as, the ring it rolls into, which ring slot feeds which U key,
 * and the scripted U↔ring tween's timing and easing.
 *
 * @remarks
 * - Pure: no React, no DOM, no clock. Time arrives as an argument, in seconds.
 * - Every number is the design handoff's own (`design_handoff_unbound_mark`).
 * - Coordinates are the mark's 46-unit box centred on the origin ({@link MARK_VIEWBOX}). A
 *   ring key sits at `(r·sin a, −r·cos a)` rotated by `a`.
 * - The ring formations' springs live in `keyGeometry`, which builds on this module and never
 *   the other way round.
 *
 * @see docs/components.md
 */

/** The key glyph: the mark's top spoke, tip up, in the 36x36 logo's coordinates. */
export const KEY_PATH =
  'm19.8.26-.74 9.12c-.35-.04-.7-.06-1.06-.06-.45 0-.89.03-1.32.1L16.26 5c-.01-.14.1-.26.24-.26h.75L16.89.27c-.01-.14.1-.26.23-.26h2.45c.14 0 .25.12.23.26Z';

/** How many keys. Keys are never created or destroyed. */
export const N = 18;

/** Ring radius: the centre to a key's own centre. */
export const R = 13.285;

/** Angular pitch between neighbouring ring slots, in degrees. */
export const PITCH = 360 / N;

/** The key's pivot (its own centre) in glyph coordinates. */
export const PIVOT_X = 18;
/** The key's pivot (its own centre) in glyph coordinates. */
export const PIVOT_Y = 4.715;

/** The SVG `viewBox` every mark draws in: the U fits a 40-unit box inside it. */
export const MARK_VIEWBOX = '-23 -23 46 46';

const D2R = Math.PI / 180;

/**
 * Unwrap angle `a` to its equivalent nearest `ref`, so a move never takes the
 * long way round: `a + 360·round((ref − a)/360)`.
 */
export function near(a: number, ref: number): number {
  return a + 360 * Math.round((ref - a) / 360);
}

/* ------------------------------------------------------------------------ */
/* The key outline and its morph                                            */
/* ------------------------------------------------------------------------ */

type Point = readonly [number, number];

/** The key as 12 points: the original angled Okta key. */
export const Q0: ReadonlyArray<Point> = [
  [17.12, 0.01],
  [19.57, 0.01],
  [19.8, 0.26],
  [19.44, 4.74],
  [19.44, 4.74],
  [19.06, 9.38],
  [18, 9.32],
  [16.68, 9.42],
  [16.26, 5],
  [16.5, 4.74],
  [17.25, 4.74],
  [16.89, 0.27],
];

/** The same 12 points squared off, keeping the notch. */
export const Q1: ReadonlyArray<Point> = [
  [17.35, 0],
  [19.45, 0],
  [19.45, 0],
  [19.45, 4.74],
  [19.45, 4.74],
  [19.45, 9.4],
  [18, 9.4],
  [16.55, 9.4],
  [16.55, 4.74],
  [16.55, 4.74],
  [17.35, 4.74],
  [17.35, 0],
];

/** Below this `m` the key draws as the exact {@link KEY_PATH}, curves and all. */
const M_EXACT = 0.005;

/**
 * The key's outline at morph `m`: `0` is the angled Okta key ({@link KEY_PATH}),
 * `1` the squared key. Values outside `[0, 1]` are clamped.
 */
export function keyPath(m: number): string {
  const t = Math.min(1, Math.max(0, m));
  if (t < M_EXACT) return KEY_PATH;
  const pts = Q0.map(([x0, y0], j) => {
    const [x1, y1] = Q1[j];
    return `${(x0 + (x1 - x0) * t).toFixed(3)} ${(y0 + (y1 - y0) * t).toFixed(3)}`;
  });
  return `M${pts.join('L')}Z`;
}

/** The SVG transform that places a key glyph at `(x, y)`, rotated `deg`, scaled `s`. */
export function keyTransform(x: number, y: number, deg: number, s = 1): string {
  const scale = s === 1 ? '' : ` scale(${Math.max(0, s).toFixed(4)})`;
  return `translate(${x.toFixed(3)} ${y.toFixed(3)}) rotate(${deg.toFixed(2)})${scale} translate(${-PIVOT_X} ${-PIVOT_Y})`;
}

/* ------------------------------------------------------------------------ */
/* The two poses                                                            */
/* ------------------------------------------------------------------------ */

/** One key's full pose: position, rotation, shape morph and scale. */
export interface KeyPose {
  x: number;
  y: number;
  deg: number;
  /** Shape morph, `0` angled → `1` squared. */
  m: number;
  /** Scale. */
  s: number;
}

/** Which ring slot U key `n` (in walk order) comes from. Neighbours stay neighbours. */
export const ringSlotOf = (n: number): number => (n + 1) % N;

/** The arms' key spacing and the U's vertical offset (handoff units). */
const ARM_STEP = 4.64;
const U_DROP = 2;

/** The square box, centred on the origin, the whole U (ink included) is scaled to fit. */
export const U_FIT = 40;
/** Walk positions `0..LEAD_COUNT-1` (right arm + first arc key) lead the return to the ring. */
const LEAD_COUNT = 5;

/** The U, walked clockwise from the top of the right arm: right arm 4, arc 10, left arm 4. */
function walkU(): KeyPose[] {
  const k = (x: number, y: number, deg: number, m: number): KeyPose => ({
    x,
    y,
    deg,
    m: Math.min(1, m),
    s: 1,
  });
  const seq: KeyPose[] = [];
  for (let j = 3; j >= 0; j -= 1) {
    // The top key tips outward to 104° and sits 0.3 further out.
    seq.push(
      j === 3
        ? k(R + 0.3, U_DROP - ARM_STEP * 4, 104, 1)
        : k(R, U_DROP - ARM_STEP * (j + 1), 90, 0.5 + 0.17 * j),
    );
  }
  for (let a = 90; a <= 270; a += 20) {
    seq.push(
      k(
        R * Math.sin(a * D2R),
        U_DROP - R * Math.cos(a * D2R),
        a,
        0.08 + (0.3 * Math.abs(a - 180)) / 90,
      ),
    );
  }
  for (let j = 0; j < 4; j += 1) seq.push(k(-R, U_DROP - ARM_STEP * (j + 1), 270, 0.5 + 0.17 * j));
  return seq;
}

/** The U, indexed by ring slot, plus each slot's walk position. */
function buildU(): { pose: KeyPose[]; order: number[] } {
  const seq = walkU();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  seq.forEach((p) => {
    x0 = Math.min(x0, p.x - 5);
    x1 = Math.max(x1, p.x + 5);
    y0 = Math.min(y0, p.y - 5);
    y1 = Math.max(y1, p.y + 5);
  });
  const sc = U_FIT / Math.max(x1 - x0, y1 - y0);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const pose = new Array<KeyPose>(N);
  const order = new Array<number>(N);
  seq.forEach((p, n) => {
    const slot = ringSlotOf(n);
    pose[slot] = { x: (p.x - cx) * sc, y: (p.y - cy) * sc, deg: p.deg, m: p.m, s: sc };
    order[slot] = n;
  });
  return { pose, order };
}

const U = buildU();

/** The U the mark rests as. Entry `i` is where the key from ring slot `i` lands. */
export const U_POSE: ReadonlyArray<KeyPose> = U.pose;

/** Each ring slot's position in the U's clockwise walk (`0` = top of the right arm). */
export const U_ORDER: ReadonlyArray<number> = U.order;

/** The ring the mark rolls in: slot `i` at `i·20°`, the angled key, unscaled. */
export const RING_POSE: ReadonlyArray<KeyPose> = Array.from({ length: N }, (_, i) => ({
  x: R * Math.sin(i * PITCH * D2R),
  y: -R * Math.cos(i * PITCH * D2R),
  deg: i * PITCH,
  m: 0,
  s: 1,
}));

/** True when ring slot `i` is in the lead group that curls first on the way to the ring. */
export const leadsReturn = (slot: number): boolean => U_ORDER[slot] < LEAD_COUNT;

/* ------------------------------------------------------------------------ */
/* The tween                                                                */
/* ------------------------------------------------------------------------ */

/** Which way a scripted tween runs. */
export type TweenDir = 'toU' | 'toRing';

/**
 * The tween's timing, in seconds. Ring → U is one clockwise wave; U → ring
 * curls the lead group first, then the rest together. A scripted move, not a
 * transition, so the motion tokens do not apply (`docs/motion.md`).
 */
export const TWEEN_TIMING = {
  toU: { stagger: 0.025, dur: 0.75 },
  toRing: { leadStagger: 0.03, leadDur: 0.42, restDelay: 0.15, restDur: 0.5 },
} as const;

/** Each direction's total length, in seconds: about 1.18s and 0.65s. */
export const TWEEN_DURATION: Readonly<Record<TweenDir, number>> = {
  toU: (N - 1) * TWEEN_TIMING.toU.stagger + TWEEN_TIMING.toU.dur,
  toRing: TWEEN_TIMING.toRing.restDelay + TWEEN_TIMING.toRing.restDur,
};

/** The back-out curve's overshoot constant. */
export const BACK_OUT_C1 = 1.5;

/** Smoothstep, clamped to `[0, 1]`. */
export function smoothstep(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return u * u * (3 - 2 * u);
}

/** Back-out with a slight overshoot past `1` before settling there. */
export function backOut(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const c3 = BACK_OUT_C1 + 1;
  return 1 + c3 * (u - 1) ** 3 + BACK_OUT_C1 * (u - 1) ** 2;
}

/**
 * Eased progress of the key on ring slot `slot`, `t` seconds into a tween.
 * `toU` can briefly exceed `1` (the overshoot); `toRing` stays in `[0, 1]`.
 */
export function tweenProgress(dir: TweenDir, slot: number, t: number): number {
  if (dir === 'toU') {
    const T = TWEEN_TIMING.toU;
    return backOut((t - U_ORDER[slot] * T.stagger) / T.dur);
  }
  const T = TWEEN_TIMING.toRing;
  return leadsReturn(slot)
    ? smoothstep((t - U_ORDER[slot] * T.leadStagger) / T.leadDur)
    : smoothstep((t - T.restDelay) / T.restDur);
}

/**
 * Blend two poses in polar coordinates around the shared centre, so neighbours
 * stay side by side and no gap opens mid-move. Rotation and scale blend
 * linearly (rotation the short way round); `m` follows clamped progress.
 */
export function blendPolar(a: KeyPose, b: KeyPose, u: number): KeyPose {
  const ar = Math.hypot(a.x, a.y);
  const aa = Math.atan2(a.x, -a.y) / D2R;
  const br = Math.hypot(b.x, b.y);
  const ba = near(Math.atan2(b.x, -b.y) / D2R, aa);
  const r = ar + (br - ar) * u;
  const an = (aa + (ba - aa) * u) * D2R;
  return {
    x: r * Math.sin(an),
    y: -r * Math.cos(an),
    deg: a.deg + (near(b.deg, a.deg) - a.deg) * u,
    m: a.m + (b.m - a.m) * Math.min(1, Math.max(0, u)),
    s: a.s + (b.s - a.s) * u,
  };
}

/** The pose a tween in direction `dir` ends on, for ring slot `slot`. */
export const tweenTarget = (dir: TweenDir, slot: number): KeyPose =>
  dir === 'toU' ? U_POSE[slot] : RING_POSE[slot];

/**
 * The canonical tween frame `t` seconds in, between the resting ring and the
 * resting U: the handoff's own frame, indexed by ring slot.
 */
export function tweenFrame(dir: TweenDir, t: number): KeyPose[] {
  return Array.from({ length: N }, (_, i) => {
    const from = dir === 'toU' ? RING_POSE[i] : U_POSE[i];
    return blendPolar(from, tweenTarget(dir, i), tweenProgress(dir, i, t));
  });
}

/** A still mark's shape. */
export type MarkShape = 'u' | 'ring';

/** One key of a still mark, ready for an SVG `<path>`. */
export interface StillKey {
  d: string;
  transform: string;
}

/** The 18 paths of a still mark: the static U, or the static ring. */
export function stillMarkKeys(shape: MarkShape): StillKey[] {
  const pose = shape === 'u' ? U_POSE : RING_POSE;
  return pose.map((p) => ({ d: keyPath(p.m), transform: keyTransform(p.x, p.y, p.deg, p.s) }));
}
