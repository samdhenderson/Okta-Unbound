import { describe, expect, it } from 'vitest';
import {
  type KeyPose,
  KEY_PATH,
  N,
  Q1,
  R,
  RING_POSE,
  TWEEN_DURATION,
  U_ORDER,
  U_POSE,
  backOut,
  blendPolar,
  keyPath,
  ringSlotOf,
  smoothstep,
  stillMarkKeys,
  tweenFrame,
  tweenProgress,
} from './unboundGeometry';

/** Half a key's diagonal reach from its pivot, in glyph units (the handoff's ±5 box). */
const KEY_REACH = 5;

describe('the U pose', () => {
  it('has 18 keys, every one inside the 46-unit box', () => {
    expect(U_POSE).toHaveLength(N);
    U_POSE.forEach((k) => {
      expect(Math.abs(k.x) + KEY_REACH * k.s).toBeLessThanOrEqual(23);
      expect(Math.abs(k.y) + KEY_REACH * k.s).toBeLessThanOrEqual(23);
    });
  });

  it('fits the U to the 40-unit box, centred', () => {
    const xs = U_POSE.flatMap((k) => [k.x - KEY_REACH * k.s, k.x + KEY_REACH * k.s]);
    const ys = U_POSE.flatMap((k) => [k.y - KEY_REACH * k.s, k.y + KEY_REACH * k.s]);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    expect(Math.max(w, h)).toBeCloseTo(40, 6);
    expect(Math.max(...ys) + Math.min(...ys)).toBeCloseTo(0, 6);
  });

  it('keeps every shape morph in [0, 1], squarest at the arm tips and angled at the base', () => {
    U_POSE.forEach((k) => {
      expect(k.m).toBeGreaterThanOrEqual(0);
      expect(k.m).toBeLessThanOrEqual(1);
    });
    const byWalk = (n: number) => U_POSE[ringSlotOf(n)];
    expect(byWalk(0).m).toBe(1); // the right arm's tipped top key
    expect(byWalk(0).deg).toBe(104);
    expect(byWalk(9).m).toBeCloseTo(0.08 + (0.3 * 10) / 90, 9); // the arc's bottom (190°)
    expect(byWalk(17).m).toBeCloseTo(1, 9); // the left arm's top
  });
});

describe('ring slots', () => {
  it('maps walk positions to ring slots one to one', () => {
    const slots = Array.from({ length: N }, (_, n) => ringSlotOf(n));
    expect(new Set(slots).size).toBe(N);
    slots.forEach((s) => expect(U_ORDER[s]).toBe(slots.indexOf(s)));
  });

  it('keeps neighbours neighbours, so no key crosses another', () => {
    for (let n = 0; n < N - 1; n += 1) {
      expect((ringSlotOf(n + 1) - ringSlotOf(n) + N) % N).toBe(1);
    }
  });

  it('places the ring on radius R, slot i at i·20°, angled and unscaled', () => {
    RING_POSE.forEach((k, i) => {
      expect(Math.hypot(k.x, k.y)).toBeCloseTo(R, 9);
      expect(k.deg).toBe(i * 20);
      expect(k.m).toBe(0);
      expect(k.s).toBe(1);
    });
  });
});

describe('the key morph', () => {
  it('draws the exact Okta key at 0 and the squared outline at 1', () => {
    expect(keyPath(0)).toBe(KEY_PATH);
    expect(keyPath(-1)).toBe(KEY_PATH);
    const squared = keyPath(1);
    expect(squared.startsWith(`M${Q1[0][0].toFixed(3)} ${Q1[0][1].toFixed(3)}`)).toBe(true);
    expect(keyPath(2)).toBe(squared);
  });
});

describe('easing', () => {
  it('runs smoothstep and back-out from 0 to 1, back-out overshooting on the way', () => {
    expect(smoothstep(0)).toBe(0);
    expect(smoothstep(1)).toBe(1);
    expect(smoothstep(0.5)).toBe(0.5);
    expect(backOut(0)).toBe(0);
    expect(backOut(1)).toBe(1);
    const peak = Math.max(...Array.from({ length: 99 }, (_, i) => backOut((i + 1) / 100)));
    expect(peak).toBeGreaterThan(1);
  });
});

describe('the tween', () => {
  /** Rotation compares modulo a turn: the blend unwraps angles the short way round. */
  const turn = (deg: number) => (((Math.round(deg * 1e6) / 1e6) % 360) + 360) % 360;
  const expectPoses = (a: ReadonlyArray<KeyPose>, b: ReadonlyArray<KeyPose>) =>
    a.forEach((p, i) => {
      expect(p.x).toBeCloseTo(b[i].x, 6);
      expect(p.y).toBeCloseTo(b[i].y, 6);
      expect(turn(p.deg)).toBeCloseTo(turn(b[i].deg), 6);
      expect(p.m).toBeCloseTo(b[i].m, 6);
      expect(p.s).toBeCloseTo(b[i].s, 6);
    });

  it('starts on the ring and ends on the U, ring → U', () => {
    expectPoses(tweenFrame('toU', 0), RING_POSE);
    expectPoses(tweenFrame('toU', TWEEN_DURATION.toU), U_POSE);
  });

  it('starts on the U and ends on the ring, U → ring', () => {
    expectPoses(tweenFrame('toRing', 0), U_POSE);
    expectPoses(tweenFrame('toRing', TWEEN_DURATION.toRing), RING_POSE);
  });

  it('takes about 1.18s to the U and 0.65s to the ring', () => {
    expect(TWEEN_DURATION.toU).toBeCloseTo(1.175, 9);
    expect(TWEEN_DURATION.toRing).toBeCloseTo(0.65, 9);
  });

  it('sends the U one clockwise wave: each key starts 25ms after the one before it', () => {
    const first = ringSlotOf(0);
    const second = ringSlotOf(1);
    expect(tweenProgress('toU', first, 0.025)).toBeGreaterThan(0);
    expect(tweenProgress('toU', second, 0.025)).toBe(0);
  });

  it('curls the lead group first on the way to the ring', () => {
    const lead = ringSlotOf(0);
    const rest = ringSlotOf(10);
    expect(tweenProgress('toRing', lead, 0.1)).toBeGreaterThan(0);
    expect(tweenProgress('toRing', rest, 0.1)).toBe(0);
  });

  it('blends in polar coordinates: halfway between two ring keys stays on the ring', () => {
    const mid = blendPolar(RING_POSE[0], RING_POSE[1], 0.5);
    expect(Math.hypot(mid.x, mid.y)).toBeCloseTo(R, 9);
  });
});

describe('still marks', () => {
  it('draws 18 keys for either shape', () => {
    expect(stillMarkKeys('u')).toHaveLength(N);
    expect(stillMarkKeys('ring')).toHaveLength(N);
    expect(stillMarkKeys('ring').every((k) => k.d === KEY_PATH)).toBe(true);
  });
});
