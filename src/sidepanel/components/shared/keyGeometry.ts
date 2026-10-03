/**
 * @module sidepanel/components/shared/keyGeometry
 * @description The ring formations as arithmetic: where each of the 18 keys
 * sits in every spring-driven formation (`logo`, `bloom`, `roll`, `ripple`,
 * `dot`, `shed`) and in the resting `u`, the springs that carry them there, and
 * the slot offset a released wheel coasts onto.
 *
 * Pure: no React, no DOM, no clock. Time arrives as an argument. The key glyph,
 * the U and the scripted U↔ring tween live in `unboundGeometry`; the role/state
 * rules that pick a formation live in `brandMarkRules`.
 */

import { N, PITCH, R, U_POSE } from './unboundGeometry';

/** Radius the keys collapse to in the `dot` formation. */
export const DOT_R = 2.4;
/** Radius the `dot` clip circle closes to. */
export const DOT_CLIP = 6;
/** Radius the clip circle rests at when open; above this nothing is clipped. */
export const OPEN_CLIP = 24;

/** `bloom`: the pressed ring's radius and its rotation, in degrees. */
export const BLOOM_R = 15.2;
export const BLOOM_ROT = 6;

/** Default wheel speed, degrees per second. */
export const ROLL_SPEED = 120;
/** Wheel speed while throttled, degrees per second. */
export const ROLL_SPEED_THROTTLED = 30;

const D2R = Math.PI / 180;

/** Every formation the production mark can take. */
export type Formation = 'u' | 'logo' | 'bloom' | 'roll' | 'ripple' | 'dot' | 'shed';

/** Per-formation tuning. Only the fields a formation reads are meaningful to it. */
export interface FormationParams {
  /** `roll`: wheel speed in degrees per second. */
  speed?: number;
  /** `logo`: settle with the slow spring after a spin (spec §5). */
  settle?: boolean;
  /** `shed`: total roll in degrees. */
  sweep?: number;
  /** `shed`: duration of the run in seconds. */
  dur?: number;
  /** `shed`: a changed value replays the run. */
  run?: number;
}

/**
 * One key's target. `a`/`r` are present when the target is on a ring, and the
 * engine then springs angle and radius rather than x/y (spec §3).
 */
export interface KeyTarget {
  x: number;
  y: number;
  deg: number;
  a?: number;
  r?: number;
  /** Shape morph, `0` angled → `1` squared. Absent means `0`. */
  m?: number;
  /** Scale. Absent means `1`. */
  s?: number;
}

/** A damped spring: stiffness `k`, damping `c`. */
export interface Spring {
  k: number;
  c: number;
}

/** Formations whose keys stay on a ring, so transitions between them are polar. */
export const RING_FORMATIONS: ReadonlySet<Formation> = new Set<Formation>([
  'logo',
  'bloom',
  'roll',
  'ripple',
  'dot',
]);

/** Formations whose targets do not move with time: the engine may idle in them. */
export const STATIC_FORMATIONS: ReadonlySet<Formation> = new Set<Formation>([
  'u',
  'logo',
  'bloom',
  'dot',
]);

/** A key on a ring at angle `a` (degrees) and radius `r`, pointing outward. */
export function onRing(a: number, r: number = R): KeyTarget {
  return { x: r * Math.sin(a * D2R), y: -r * Math.cos(a * D2R), deg: a, a, r };
}

/** The 18 ring slots at radius `r`, rotated by `rot` degrees. Slot `i` sits at `i·20° + rot`. */
export function ring(r: number = R, rot = 0): KeyTarget[] {
  return Array.from({ length: N }, (_, i) => onRing(i * PITCH + rot, r));
}

/** The resting U, indexed by ring slot. Off the ring, so the engine tweens to it, never springs. */
export const uTargets = (): KeyTarget[] => U_POSE.map((p) => ({ ...p }));

/** The still ring. */
export const logoTargets = (): KeyTarget[] => ring();

/** Pointer down on a clickable mark. */
export const bloomTargets = (): KeyTarget[] => ring(BLOOM_R, BLOOM_ROT);

/** The wheel, `elapsed` seconds after it started at `speed` degrees per second. */
export const rollTargets = (elapsed: number, speed: number = ROLL_SPEED): KeyTarget[] =>
  ring(R, elapsed * speed);

/** Detecting/waiting: a bump travels clockwise round the ring. `t` is absolute seconds. */
export function rippleTargets(t: number): KeyTarget[] {
  return Array.from({ length: N }, (_, i) => {
    const c = Math.max(0, Math.cos((i * PITCH - t * 320) * D2R));
    return onRing(i * PITCH, R + 2.2 * Math.pow(c, 6));
  });
}

/** No Okta tab: every key pulled to the centre (the clip rounds the union into a disc). */
export const dotTargets = (): KeyTarget[] => ring(DOT_R);

/**
 * The railroad, track-in from the left (spec §6). `u` runs from 1 to 0 over the
 * run; each key rides the ring until it reaches the side spoke, then lies as a
 * tie on a straight track at `y = R`.
 */
export function shedTargets(u: number, sweep = 420): KeyTarget[] {
  const beta = sweep * Math.pow(Math.max(0, u), 1.2);
  return Array.from({ length: N }, (_, j) => {
    const a0 = j * PITCH;
    const bs = (((180 - a0) % 360) + 360) % 360;
    if (beta < bs) return onRing(a0 + beta);
    return { x: -(beta - bs) * D2R * R, y: R, deg: 180 };
  });
}

/** Clock inputs a time-varying formation reads. */
export interface FormationClock {
  /** Absolute time, seconds. */
  t: number;
  /** When the current wheel started, seconds. */
  rollT0: number;
  /** Railroad progress, 1 → 0. */
  u: number;
}

/** The 18 slot targets for `form` at the given clock. */
export function formationTargets(
  form: Formation,
  params: FormationParams,
  clock: FormationClock,
): KeyTarget[] {
  switch (form) {
    case 'bloom':
      return bloomTargets();
    case 'roll':
      return rollTargets(clock.t - clock.rollT0, params.speed ?? ROLL_SPEED);
    case 'ripple':
      return rippleTargets(clock.t);
    case 'dot':
      return dotTargets();
    case 'shed':
      return shedTargets(clock.u, params.sweep);
    case 'u':
      return uTargets();
    case 'logo':
      return logoTargets();
  }
}

/** The spring a key uses while heading for `form` (spec §3). */
export function springFor(form: Formation, params: FormationParams): Spring {
  if (form === 'shed') return { k: 1600, c: 80 };
  if (form === 'dot') return { k: 170, c: 20 };
  if (form === 'logo' && params.settle) return { k: 90, c: 19 };
  return { k: 230, c: 21 };
}

/** The clip circle's spring: closing onto the dot, or opening ahead of the keys. */
export function clipSpringFor(form: Formation): Spring {
  return form === 'dot' ? { k: 140, c: 22 } : { k: 520, c: 46 };
}

/** Extra slots a wheel carries after it is released: about a quarter-second of travel. */
export function rollCoast(speed: number): number {
  return Math.round((speed * 0.22) / PITCH);
}

/**
 * The slot offset to re-seat the ring on when leaving `roll` (spec §3): the next
 * spoke position ahead of the wheel's current rotation, plus the coast. The
 * returned offset is always reached by turning forward, never back.
 *
 * @param off - The current offset (key `i` targets slot `(i + off) % N`).
 * @param angle0 - Key 0's current (unwrapped) angle, in degrees.
 * @param speed - The wheel's speed, for the coast.
 */
export function rollExitOffset(off: number, angle0: number, speed: number): number {
  const slot0 = off % N;
  const rot = (((angle0 - slot0 * PITCH) % 360) + 360) % 360;
  return (off + Math.ceil(rot / PITCH - 0.05) + rollCoast(speed)) % N;
}
