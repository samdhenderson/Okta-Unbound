/**
 * @module sidepanel/components/shared/keyMarkTween
 * @description The scripted half of the key engine: the U↔ring tween, as a per-frame step
 * over live key state.
 *
 * @remarks
 * - Springs carry the keys between ring formations. This carries them between the ring and
 *   the U, on fixed timing and easing (polar blend, shape morph, per-key stagger). It has no
 *   physics, so it always takes the same time.
 * - A tween starts from each key's live pose, so an interrupted tween reverses without a
 *   jump.
 *
 * @see docs/motion.md
 */
import {
  type KeyPose,
  type TweenDir,
  N,
  TWEEN_DURATION,
  blendPolar,
  near,
  tweenProgress,
  tweenTarget,
} from './unboundGeometry';

/** The pose and velocity fields of a key the tween reads and writes. */
export interface TweenKey extends KeyPose {
  vx: number;
  vy: number;
  vd: number;
  va: number;
  vr: number;
  polar: boolean;
}

/** A tween in flight. */
export interface ActiveTween {
  dir: TweenDir;
  /** Start time, seconds. */
  t0: number;
  /** Each key's pose when the tween started, by key index. */
  from: KeyPose[];
}

/** Begin a tween in `dir` from every key's live pose. Velocities are dropped. */
export function startTween(keys: TweenKey[], dir: TweenDir, t: number): ActiveTween {
  const from = keys.map((k) => ({ x: k.x, y: k.y, deg: k.deg, m: k.m, s: k.s }));
  keys.forEach((k) => {
    Object.assign(k, { vx: 0, vy: 0, vd: 0, va: 0, vr: 0, polar: false });
  });
  return { dir, t0: t, from };
}

/**
 * Pose every key for time `t`. Key `i` heads for the endpoint of ring slot
 * `(i + off) % N`. Returns `true` once the tween's full length has run, with
 * every key exactly on its endpoint.
 */
export function stepTween(tw: ActiveTween, keys: TweenKey[], off: number, t: number): boolean {
  const elapsed = t - tw.t0;
  const done = elapsed >= TWEEN_DURATION[tw.dir];
  keys.forEach((k, i) => {
    const slot = (i + off) % N;
    const to = tweenTarget(tw.dir, slot);
    const p = done ? to : blendPolar(tw.from[i], to, tweenProgress(tw.dir, slot, elapsed));
    k.x = p.x;
    k.y = p.y;
    // Keep the unwrapped angle continuous with where the key came from.
    k.deg = done ? near(to.deg, tw.from[i].deg) : p.deg;
    k.m = p.m;
    k.s = p.s;
  });
  return done;
}
