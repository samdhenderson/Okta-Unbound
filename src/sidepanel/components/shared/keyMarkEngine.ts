/**
 * @module sidepanel/components/shared/keyMarkEngine
 * @description The key mark's per-frame motion: a damped spring per key, polar interpolation
 * between ring formations, the slot offset that makes a released wheel coast forward, and the
 * `dot` clip's own spring. Between the ring and the resting `u` it runs the scripted tween
 * from `keyMarkTween` instead of springs.
 *
 * @remarks
 * - Leaving `u` tweens to the plain ring, then hands the keys to the springs for whatever ring
 *   formation was asked for. Leaving `roll` for `u` first springs forward onto the next ring
 *   slot (the coast), then tweens.
 * - Framework-free, so `KeyMark` stays a thin rAF shell.
 * - {@link stepEngine} advances the state by one frame and reports whether the mark has come
 *   to rest in a static formation, which lets `KeyMark` stop its loop.
 *
 * @see docs/components.md
 */

import {
  type Formation,
  type FormationParams,
  type KeyTarget,
  DOT_CLIP,
  OPEN_CLIP,
  RING_FORMATIONS,
  ROLL_SPEED,
  STATIC_FORMATIONS,
  clipSpringFor,
  formationTargets,
  rollExitOffset,
  springFor,
} from './keyGeometry';
import { N, PITCH, near } from './unboundGeometry';
import { type ActiveTween, startTween, stepTween } from './keyMarkTween';
import {
  type KeyState,
  EPS_POS,
  EPS_VEL,
  atRest,
  snapTo,
  springCartesian,
  springPolar,
} from './keyMarkSprings';

/** Per-key stagger for Cartesian transitions, ms. */
const STAGGER_MS = 18;

/** A coasting wheel counts as on its slot within this angle (deg) and speed (deg/s). */
const COAST_DEG = 1.5;
const COAST_VEL = 60;

const LOGO_SIG = 'logo{}';

/** The whole mark's live state. */
export interface EngineState {
  keys: KeyState[];
  /** Slot offset: key `i` targets slot `(i + off) % N`. */
  off: number;
  rollT0: number;
  rollSpeed: number;
  u: number;
  prevForm: Formation;
  sig: string;
  clip: number;
  vclip: number;
  /** The U↔ring tween in flight, or `null` while the springs drive. */
  tween: ActiveTween | null;
  /** `u` was asked for while a released wheel coasts onto its slot; the tween starts once it lands. */
  awaitU: boolean;
}

/** What the engine is asked to show this frame. */
export interface EngineInput {
  formation: Formation;
  params: FormationParams;
  /** Jump to every new target instead of springing (reduced motion). */
  snap: boolean;
}

/** The signature that identifies a formation request; a change starts a transition. */
export const formationSig = (form: Formation, params: FormationParams): string =>
  form + JSON.stringify(params);

/**
 * A fresh engine already sitting in `form`, so the first paint is the settled
 * picture and no frame is spent snapping (the first render does not animate).
 */
export function createEngine(form: Formation, params: FormationParams): EngineState {
  const targets = formationTargets(form, params, { t: 0, rollT0: 0, u: 1 });
  return {
    keys: targets.map((q) => ({
      x: q.x,
      y: q.y,
      deg: q.deg,
      m: q.m ?? 0,
      s: q.s ?? 1,
      pa: q.a ?? 0,
      pr: q.r ?? 0,
      va: 0,
      vr: 0,
      vx: 0,
      vy: 0,
      vd: 0,
      polar: q.a != null,
      form,
      params,
      pend: null,
      snapNext: false,
    })),
    off: 0,
    rollT0: 0,
    rollSpeed: params.speed ?? ROLL_SPEED,
    u: 1,
    prevForm: form,
    sig: formationSig(form, params),
    clip: form === 'dot' ? DOT_CLIP : OPEN_CLIP,
    vclip: 0,
    tween: null,
    awaitU: false,
  };
}

/** Queue a new formation on every key: no stagger ring→ring, ~18ms along travel otherwise. */
function retarget(S: EngineState, input: EngineInput, now: number, t: number): void {
  const { formation: form, params } = input;
  const prev = S.prevForm;
  S.sig = formationSig(form, params);
  S.prevForm = form;
  if (form === 'roll' && prev !== 'roll') S.rollT0 = t;
  if (form === 'shed') S.u = 1;
  if (prev === 'roll' && form !== 'roll') {
    S.off = rollExitOffset(S.off, S.keys[0].pa, S.rollSpeed);
  }
  if (form === 'roll') S.rollSpeed = params.speed ?? ROLL_SPEED;

  const ringToRing = RING_FORMATIONS.has(form) && RING_FORMATIONS.has(prev);
  const stagger = input.snap || ringToRing || form === 'shed' ? 0 : STAGGER_MS;
  const raw = formationTargets(form, params, { t, rollT0: S.rollT0, u: S.u });
  let vx = 0;
  let vy = 0;
  S.keys.forEach((k, i) => {
    const q = raw[(i + S.off) % N];
    vx += q.x - k.x;
    vy += q.y - k.y;
  });
  S.keys
    .map((_k, i) => {
      const q = raw[(i + S.off) % N];
      return { i, d: -(q.x * vx + q.y * vy) };
    })
    .sort((a, b) => a.d - b.d)
    .forEach((o, rank) => {
      S.keys[o.i].pend = { form, params, at: now + rank * stagger };
    });
}

/** Snap every key onto `form`'s targets at once and drop any tween (reduced motion). */
function snapAll(S: EngineState, form: Formation, params: FormationParams, t: number): void {
  const targets = formationTargets(form, params, { t, rollT0: S.rollT0, u: S.u });
  S.keys.forEach((k, i) => {
    snapTo(k, targets[(i + S.off) % N]);
    Object.assign(k, { form, params, pend: null, snapNext: false });
  });
}

/** True once every key of a coasting wheel sits on its ring slot. */
function coasted(S: EngineState): boolean {
  return S.keys.every((k, i) => {
    if (k.pend || !k.polar) return false;
    const slot = ((i + S.off) % N) * PITCH;
    return Math.abs(near(slot, k.pa) - k.pa) < COAST_DEG && Math.abs(k.va) < COAST_VEL;
  });
}

/**
 * A new formation was asked for. Moves into or out of `u` run the tween; moves
 * between ring formations go to the springs ({@link retarget}).
 */
function request(S: EngineState, input: EngineInput, now: number, t: number): void {
  const { formation: form, params, snap } = input;
  const sig = formationSig(form, params);
  const prev = S.prevForm;
  const wasAwaiting = S.awaitU;
  S.awaitU = false;

  if (form === 'u') {
    if (snap) {
      S.tween = null;
      S.sig = sig;
      S.prevForm = 'u';
      snapAll(S, 'u', params, t);
      return;
    }
    if (S.tween?.dir === 'toU' || wasAwaiting) {
      S.awaitU = wasAwaiting;
    } else if (S.tween) {
      S.tween = startTween(S.keys, 'toU', t);
    } else if (prev === 'roll') {
      // Coast forward onto the next slot first; the tween starts once it lands.
      retarget(S, { formation: 'logo', params: {}, snap: false }, now, t);
      S.awaitU = true;
    } else {
      S.tween = startTween(S.keys, 'toU', t);
    }
    S.sig = sig;
    S.prevForm = 'u';
    return;
  }

  if (wasAwaiting) {
    // The keys never left the ring: hand them straight to the springs.
    S.prevForm = 'logo';
  } else if (S.tween?.dir === 'toRing') {
    // Still unrolling the U: the springs take the new formation when it lands.
    S.sig = sig;
    S.prevForm = form;
    return;
  } else if (prev === 'u') {
    if (snap) {
      S.tween = null;
      snapAll(S, 'logo', {}, t);
      S.prevForm = 'logo';
    } else {
      S.tween = startTween(S.keys, 'toRing', t);
      S.sig = sig;
      S.prevForm = form;
      return;
    }
  }
  retarget(S, input, now, t);
}

/** The tween has landed. On the ring, the springs take over for the requested formation. */
function land(S: EngineState, input: EngineInput, now: number, t: number): void {
  const dir = S.tween?.dir;
  S.tween = null;
  if (dir === 'toU') {
    snapAll(S, 'u', {}, t);
    return;
  }
  snapAll(S, 'logo', {}, t);
  S.prevForm = 'logo';
  S.sig = LOGO_SIG;
  if (formationSig(input.formation, input.params) !== LOGO_SIG) retarget(S, input, now, t);
}

/** What one frame produced. */
export interface FrameResult {
  /** The clip circle's radius; a very large value when nothing should be clipped. */
  clipR: number;
  /** True when every key and the clip are at rest in a static formation. */
  settled: boolean;
}

/**
 * Advance the mark by one frame.
 *
 * @param S - Engine state, mutated in place.
 * @param input - The formation requested this frame.
 * @param now - Frame time, ms (the rAF timestamp).
 * @param dt - Seconds since the last frame, already capped by the caller.
 */
export function stepEngine(
  S: EngineState,
  input: EngineInput,
  now: number,
  dt: number,
): FrameResult {
  const t = now / 1000;
  const { formation: form, params } = input;
  if (formationSig(form, params) !== S.sig) request(S, input, now, t);
  if (form === 'shed') S.u = Math.max(0, S.u - dt / (params.dur ?? 0.9));
  if (S.awaitU && coasted(S)) {
    S.awaitU = false;
    S.tween = startTween(S.keys, 'toU', t);
  }

  // The clip stays open until the keys are back on the ring.
  const scripted = S.tween != null || S.awaitU;
  const ct = form === 'dot' && !scripted ? DOT_CLIP : OPEN_CLIP;
  if (input.snap) {
    S.clip = ct;
    S.vclip = 0;
  } else {
    const cm = clipSpringFor(form);
    S.vclip += (cm.k * (ct - S.clip) - cm.c * S.vclip) * dt;
    S.clip += S.vclip * dt;
  }
  const open = ct === OPEN_CLIP && S.clip > OPEN_CLIP - 0.4;
  const clipR = open ? 1e5 : Math.max(0, S.clip);

  if (S.tween) {
    if (!stepTween(S.tween, S.keys, S.off, t)) return { clipR, settled: false };
    land(S, input, now, t);
    if (S.tween) return { clipR, settled: false };
  }
  // At rest in the U: nothing springs, so the loop can stop once the clip is open.
  if (form === 'u' && !S.awaitU) {
    return { clipR, settled: Math.abs(S.clip - ct) < EPS_POS && Math.abs(S.vclip) < EPS_VEL };
  }

  const cache = new Map<string, KeyTarget[]>();
  let settled =
    !S.awaitU &&
    STATIC_FORMATIONS.has(form) &&
    Math.abs(S.clip - ct) < EPS_POS &&
    Math.abs(S.vclip) < EPS_VEL;
  S.keys.forEach((k, i) => {
    if (k.pend && now >= k.pend.at) {
      k.form = k.pend.form;
      k.params = k.pend.params;
      k.pend = null;
      k.snapNext = input.snap;
    }
    if (k.pend) settled = false;
    const sig = formationSig(k.form, k.params);
    let targets = cache.get(sig);
    if (!targets) {
      targets = formationTargets(k.form, k.params, { t, rollT0: S.rollT0, u: S.u });
      cache.set(sig, targets);
    }
    const q = targets[(i + S.off) % N];
    if (k.snapNext) {
      snapTo(k, q);
      k.snapNext = false;
    } else if (q.a != null && RING_FORMATIONS.has(k.form)) {
      springPolar(k, q, springFor(k.form, k.params), dt);
    } else {
      springCartesian(k, q, springFor(k.form, k.params), dt);
    }
    if (settled && !atRest(k, q)) settled = false;
  });

  if (settled) {
    const targets = formationTargets(form, params, { t, rollT0: S.rollT0, u: S.u });
    S.keys.forEach((k, i) => snapTo(k, targets[(i + S.off) % N]));
    S.clip = ct;
  }
  return { clipR, settled };
}
