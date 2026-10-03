/**
 * The engine's scripted half: moves into and out of the resting U run the
 * tween, land on the endpoint poses, and let the loop idle afterwards.
 */
import { describe, expect, it } from 'vitest';
import type { Formation, FormationParams } from './keyGeometry';
import { DOT_R } from './keyGeometry';
import { type EngineState, createEngine, stepEngine } from './keyMarkEngine';
import { N, R, TWEEN_DURATION, U_POSE } from './unboundGeometry';

const FRAME_MS = 1000 / 60;

/** Drive `S` towards `form` until it settles (or `maxFrames`); returns frames taken. */
function run(
  S: EngineState,
  clock: { now: number },
  form: Formation,
  params: FormationParams = {},
  maxFrames = 600,
  snap = false,
): number {
  for (let f = 1; f <= maxFrames; f += 1) {
    clock.now += FRAME_MS;
    if (stepEngine(S, { formation: form, params, snap }, clock.now, 1 / 60).settled) return f;
  }
  return -1;
}

/** Step `frames` frames without expecting rest. */
function steps(S: EngineState, clock: { now: number }, form: Formation, frames: number) {
  for (let f = 0; f < frames; f += 1) {
    clock.now += FRAME_MS;
    stepEngine(
      S,
      { formation: form, params: form === 'roll' ? { speed: 120 } : {}, snap: false },
      clock.now,
      1 / 60,
    );
  }
}

const expectOnU = (S: EngineState) =>
  S.keys.forEach((k, i) => {
    const q = U_POSE[(i + S.off) % N];
    expect(k.x).toBeCloseTo(q.x, 6);
    expect(k.y).toBeCloseTo(q.y, 6);
    expect(k.m).toBeCloseTo(q.m, 6);
    expect(k.s).toBeCloseTo(q.s, 6);
  });

describe('the U formation', () => {
  it('is settled on its first frame when the engine starts there', () => {
    const S = createEngine('u', {});
    expectOnU(S);
    expect(run(S, { now: 0 }, 'u')).toBe(1);
  });

  it('runs ring → U in the tween’s length, lands on the U, then idles', () => {
    const S = createEngine('logo', {});
    const clock = { now: 0 };
    const frames = run(S, clock, 'u');
    expect(frames).toBeGreaterThan(0);
    expect((frames * FRAME_MS) / 1000).toBeCloseTo(TWEEN_DURATION.toU, 1);
    expectOnU(S);
    clock.now += FRAME_MS;
    expect(
      stepEngine(S, { formation: 'u', params: {}, snap: false }, clock.now, 1 / 60).settled,
    ).toBe(true);
  });

  it('runs U → ring, then hands the springs a still ring that idles', () => {
    const S = createEngine('u', {});
    const clock = { now: 0 };
    const frames = run(S, clock, 'logo');
    expect(frames).toBeGreaterThan(Math.floor((TWEEN_DURATION.toRing * 1000) / FRAME_MS) - 1);
    S.keys.forEach((k) => {
      expect(Math.hypot(k.x, k.y)).toBeCloseTo(R, 3);
      expect(k.m).toBe(0);
      expect(k.s).toBe(1);
    });
  });

  it('unrolls into the ring before the wheel turns, and never settles while rolling', () => {
    const S = createEngine('u', {});
    const clock = { now: 0 };
    expect(run(S, clock, 'roll', { speed: 120 }, 120)).toBe(-1);
    S.keys.forEach((k) => {
      expect(k.m).toBe(0);
      expect(Math.hypot(k.x, k.y)).toBeCloseTo(R, 0);
    });
  });

  it('coasts a released wheel onto its slot, then tweens to the U and idles', () => {
    const S = createEngine('roll', { speed: 120 });
    const clock = { now: 0 };
    steps(S, clock, 'roll', 40);
    expect(run(S, clock, 'u')).toBeGreaterThan(0);
    expectOnU(S);
  });

  it('reverses a tween that is interrupted, and still lands on the U', () => {
    const S = createEngine('u', {});
    const clock = { now: 0 };
    steps(S, clock, 'logo', 15);
    expect(run(S, clock, 'u')).toBeGreaterThan(0);
    expectOnU(S);
  });

  it('pulls into the dot from the U by way of the ring', () => {
    const S = createEngine('u', {});
    const clock = { now: 0 };
    expect(run(S, clock, 'dot', {}, 900)).toBeGreaterThan(0);
    S.keys.forEach((k) => expect(Math.hypot(k.x, k.y)).toBeCloseTo(DOT_R, 2));
  });

  it('snaps straight to the U, and back to the ring, under reduced motion', () => {
    const S = createEngine('roll', { speed: 120 });
    const clock = { now: 0 };
    expect(run(S, clock, 'u', {}, 600, true)).toBe(1);
    expectOnU(S);
    expect(run(S, clock, 'logo', {}, 600, true)).toBeLessThanOrEqual(2);
    S.keys.forEach((k) => expect(k.m).toBe(0));
  });
});
