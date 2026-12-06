/**
 * @module sidepanel/components/shared/keyMarkSprings
 * @description One key's live state and the springs that move it: polar (angle and radius, for
 * ring-to-ring moves, so the mark never collapses through its centre) and Cartesian
 * (everything else), plus the snap and the at-rest test the engine's idle check reads.
 *
 * @see docs/components.md
 */
import type { Formation, FormationParams, KeyTarget, Spring } from './keyGeometry';
import { near } from './unboundGeometry';

const D2R = Math.PI / 180;

/** Below these, a spring counts as at rest (logo units, and units per second). */
export const EPS_POS = 0.004;
export const EPS_VEL = 0.01;

/** A formation a key will switch to at time `at` (ms): the travel stagger. */
export interface Pending {
  form: Formation;
  params: FormationParams;
  at: number;
}

/** One key's live state. */
export interface KeyState {
  x: number;
  y: number;
  deg: number;
  /** Shape morph, `0` angled → `1` squared. Only the tween moves it off `0`. */
  m: number;
  /** Scale. Only the tween moves it off `1`. */
  s: number;
  /** Polar position, valid while `polar`. */
  pa: number;
  pr: number;
  va: number;
  vr: number;
  vx: number;
  vy: number;
  vd: number;
  polar: boolean;
  form: Formation;
  params: FormationParams;
  pend: Pending | null;
  snapNext: boolean;
}

/** Spring a key's angle and radius toward a ring target. */
export function springPolar(k: KeyState, q: KeyTarget, m: Spring, dt: number): void {
  if (!k.polar) {
    k.pa = near(Math.atan2(k.x, -k.y) / D2R, k.deg);
    k.pr = Math.hypot(k.x, k.y);
    k.va = 0;
    k.vr = 0;
    k.polar = true;
  }
  const ta = near(q.a ?? 0, k.pa);
  const tr = q.r ?? 0;
  k.va += (m.k * (ta - k.pa) - m.c * k.va) * dt;
  k.pa += k.va * dt;
  k.vr += (m.k * (tr - k.pr) - m.c * k.vr) * dt;
  k.pr += k.vr * dt;
  k.x = k.pr * Math.sin(k.pa * D2R);
  k.y = -k.pr * Math.cos(k.pa * D2R);
  k.deg = k.pa;
  k.vd = k.va;
}

/** Spring a key's x, y and rotation toward an off-ring target. */
export function springCartesian(k: KeyState, q: KeyTarget, m: Spring, dt: number): void {
  k.polar = false;
  const tdeg = near(q.deg, k.deg);
  k.vx += (m.k * (q.x - k.x) - m.c * k.vx) * dt;
  k.x += k.vx * dt;
  k.vy += (m.k * (q.y - k.y) - m.c * k.vy) * dt;
  k.y += k.vy * dt;
  k.vd += (m.k * (tdeg - k.deg) - m.c * k.vd) * dt;
  k.deg += k.vd * dt;
}

/** Put a key exactly on its target, at rest. */
export function snapTo(k: KeyState, q: KeyTarget): void {
  const tdeg = near(q.deg, k.deg);
  Object.assign(k, { x: q.x, y: q.y, deg: tdeg, vx: 0, vy: 0, vd: 0, va: 0, vr: 0 });
  k.m = q.m ?? 0;
  k.s = q.s ?? 1;
  k.polar = q.a != null;
  if (k.polar) {
    k.pa = tdeg;
    k.pr = q.r ?? 0;
  }
}

/** True when a key is still and on its target. */
export function atRest(k: KeyState, q: KeyTarget): boolean {
  const moving =
    Math.abs(k.vx) > EPS_VEL ||
    Math.abs(k.vy) > EPS_VEL ||
    Math.abs(k.vd) > EPS_VEL ||
    Math.abs(k.va) > EPS_VEL ||
    Math.abs(k.vr) > EPS_VEL;
  if (moving) return false;
  return (
    Math.abs(q.x - k.x) < EPS_POS &&
    Math.abs(q.y - k.y) < EPS_POS &&
    Math.abs(near(q.deg, k.deg) - k.deg) < EPS_POS * 10
  );
}
