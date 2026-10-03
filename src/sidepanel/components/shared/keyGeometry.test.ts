import { describe, expect, it } from 'vitest';
import {
  DOT_R,
  ROLL_SPEED,
  dotTargets,
  logoTargets,
  rollCoast,
  rollExitOffset,
} from './keyGeometry';
import { N, PITCH, R, near } from './unboundGeometry';
import { createEngine, stepEngine } from './keyMarkEngine';

describe('ring targets', () => {
  it('places 18 keys on radius R, key i at i·20°, each pointing outward', () => {
    const keys = logoTargets();
    expect(keys).toHaveLength(N);
    keys.forEach((k, i) => {
      expect(k.a).toBe(i * 20);
      expect(k.deg).toBe(i * 20);
      expect(k.r).toBe(R);
      expect(Math.hypot(k.x, k.y)).toBeCloseTo(R, 9);
    });
    // Key 0 is the top spoke: straight up from the centre.
    expect(keys[0].x).toBeCloseTo(0, 9);
    expect(keys[0].y).toBeCloseTo(-R, 9);
  });

  it('pulls every key to the dot radius in the dot formation', () => {
    dotTargets().forEach((k) => {
      expect(k.r).toBe(DOT_R);
      expect(Math.hypot(k.x, k.y)).toBeCloseTo(DOT_R, 9);
    });
  });
});

describe('near', () => {
  it('unwraps a target angle to the equivalent nearest the current one', () => {
    expect(near(0, 350)).toBe(360);
    expect(near(10, 725)).toBe(730);
    expect(near(340, 0)).toBe(-20);
    expect(near(90, 90)).toBe(90);
  });
});

describe('leaving the wheel', () => {
  /** Where key 0 lands, in degrees, once the ring re-seats on `off`. */
  const restAngle = (off: number, angle0: number) => near((off % N) * PITCH, angle0);

  it('advances the slot offset so key 0 settles ahead of where it is, never behind', () => {
    for (let angle = 0; angle < 720; angle += 7) {
      const next = rollExitOffset(0, angle, ROLL_SPEED);
      const rest = restAngle(next, angle);
      // The ring must turn forward (or stay within a hair of a spoke it already sits on).
      expect(rest - angle).toBeGreaterThanOrEqual(-PITCH * 0.05);
    }
  });

  it('coasts further for a faster wheel', () => {
    expect(rollCoast(320)).toBeGreaterThan(rollCoast(120));
    expect(rollCoast(30)).toBe(0);
    const slow = rollExitOffset(0, 45, 30);
    const fast = rollExitOffset(0, 45, 320);
    expect((fast - slow + N) % N).toBe(rollCoast(320) - rollCoast(30));
  });

  it('turns forward through the engine: key 0 never springs back after a roll', () => {
    const S = createEngine('roll', { speed: ROLL_SPEED });
    let now = 0;
    const step = (form: 'roll' | 'logo') => {
      now += 1000 / 60;
      return stepEngine(
        S,
        { formation: form, params: form === 'roll' ? { speed: 120 } : {}, snap: false },
        now,
        1 / 60,
      );
    };
    for (let f = 0; f < 50; f += 1) step('roll');
    let prev = S.keys[0].pa;
    let settled = false;
    for (let f = 0; f < 600 && !settled; f += 1) {
      settled = step('logo').settled;
      // An underdamped spring may overshoot a hair; it must never head back a spoke.
      expect(S.keys[0].pa).toBeGreaterThan(prev - PITCH / 4);
      prev = Math.max(prev, S.keys[0].pa);
    }
    expect(settled).toBe(true);
  });
});

describe('the engine idles', () => {
  it('reports settled once a static formation is at rest, and never while rolling', () => {
    const S = createEngine('logo', {});
    expect(stepEngine(S, { formation: 'logo', params: {}, snap: false }, 16, 1 / 60).settled).toBe(
      true,
    );
    const rolling = createEngine('roll', { speed: 120 });
    let now = 0;
    for (let f = 0; f < 120; f += 1) {
      now += 16;
      expect(
        stepEngine(rolling, { formation: 'roll', params: { speed: 120 }, snap: false }, now, 1 / 60)
          .settled,
      ).toBe(false);
    }
  });

  it('closes the clip onto the dot and opens it fully away from it', () => {
    const S = createEngine('logo', {});
    let now = 0;
    let result = stepEngine(S, { formation: 'logo', params: {}, snap: false }, now, 1 / 60);
    expect(result.clipR).toBeGreaterThan(1000);
    result = { ...result, settled: false };
    for (let f = 0; f < 600 && !result.settled; f += 1) {
      now += 16;
      result = stepEngine(S, { formation: 'dot', params: {}, snap: false }, now, 1 / 30);
    }
    expect(result.settled).toBe(true);
    expect(result.clipR).toBeCloseTo(6, 1);
    S.keys.forEach((k) => expect(Math.hypot(k.x, k.y)).toBeCloseTo(DOT_R, 2));
  });
});
