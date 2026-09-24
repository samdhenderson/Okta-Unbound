/**
 * The title card's invariants, as the design handoff states them. These are
 * not assertions about how the code is written: they are the three properties
 * that make the piece read as one physical object, and a change that breaks any
 * of them has changed the animation, whatever it looks like in a browser.
 */
import { describe, expect, it } from 'vitest';
import {
  ARRIVAL_RUN,
  CX1,
  CY,
  N,
  P,
  R,
  RUN,
  WORD_X,
  arrivalAt,
  arrivalPoses,
  cameraAt,
  centreAt,
  departurePoses,
  leadOutAt,
  passageAt,
  posesAt,
  restCentredAt,
  sentenceAt,
  settledPoses,
} from './keysGeometry';

/** Every tenth of a tell across the whole run, plus the boundaries. */
const FRAMES = Array.from({ length: RUN * 10 + 1 }, (_, i) => i / 10);

const mod360 = (deg: number): number => ((deg % 360) + 360) % 360;

/**
 * Two angles are the same turn if they differ by a whole number of turns. The
 * two branches name the same orientation with different numbers (a spoke at
 * `-270` is a rung at `90`), and the browser cares about neither.
 */
const sameTurn = (a: number, b: number): boolean => {
  const apart = mod360(a - b);
  return Math.min(apart, 360 - apart) < 1e-6;
};

describe('keysTitle geometry', () => {
  it('renders exactly 18 keys, with the same ids, in every frame', () => {
    const ids = Array.from({ length: N }, (_, i) => i);
    for (const t of FRAMES) {
      const poses = posesAt(t);
      expect(poses).toHaveLength(N);
      expect(poses.map((pose) => pose.id)).toEqual(ids);
    }
  });

  it('spaces the track at the circle arc pitch', () => {
    // Early in the arrival most keys are still rungs on the vertical track.
    const rungs = posesAt(0.5)
      .filter((pose) => pose.deg === 90)
      .map((pose) => pose.y)
      .sort((a, b) => a - b);
    expect(rungs.length).toBeGreaterThan(2);
    for (let i = 1; i < rungs.length; i += 1) {
      expect(rungs[i]! - rungs[i - 1]!).toBeCloseTo(P, 6);
    }
    // And the pitch is the arc, not a number that happens to look right.
    expect(P).toBeCloseTo((2 * Math.PI * R) / N, 12);
  });

  it('turns no key as it joins the circle or detaches from it', () => {
    // A key's own boundary is the roll angle at which its pose changes branch:
    // where the right spoke takes a rung up, and where the bottom spoke sheds a
    // tie. Both formulas are evaluated exactly there, and both have to agree,
    // because that is what it means for the join to cost no rotation. The
    // handoff's own two lines for the boundary are restated here rather than
    // imported, so the test pins the spec and not the implementation.
    for (let id = 0; id < N; id += 1) {
      const phi0 = (id - 8.5) * 20;

      const joins = mod360(180 - phi0);
      const onCircle = arrivalPoses(joins - 1e-9, CX1)[id]!;
      const asRung = arrivalPoses(joins, CX1)[id]!;
      expect(sameTurn(onCircle.deg, asRung.deg)).toBe(true);
      expect(onCircle.x).toBeCloseTo(asRung.x, 6);
      expect(onCircle.y).toBeCloseTo(asRung.y, 6);

      const sheds = mod360(phi0 - 90);
      const stillSpoke = departurePoses(sheds - 1e-9)[id]!;
      const asTie = departurePoses(sheds)[id]!;
      expect(sameTurn(stillSpoke.deg, asTie.deg)).toBe(true);
      expect(stillSpoke.x).toBeCloseTo(asTie.x, 6);
      expect(stillSpoke.y).toBeCloseTo(asTie.y, 6);
    }
  });

  it('settles on the mark: 18 spokes, 20 degrees apart, all at the spoke radius', () => {
    const poses = settledPoses();
    for (const pose of poses) {
      expect(Math.hypot(pose.x - CX1, pose.y - CY)).toBeCloseTo(R, 9);
    }
    const spokes = poses
      .map((pose) => ((pose.deg % 360) + 360) % 360)
      .sort((a, b) => a - b)
      .map((deg) => Math.round(deg));
    expect(new Set(spokes).size).toBe(N);
    for (let i = 1; i < spokes.length; i += 1) {
      expect(spokes[i]! - spokes[i - 1]!).toBe(20);
    }
  });

  it('opens and ends on a frame with no key in it', () => {
    // Before the first key is due and after the last has left, every key is
    // parked outside any frame the card is drawn in. The opening is empty
    // because the track has not descended yet, the ending because it has gone.
    for (const t of [0, RUN]) {
      for (const pose of posesAt(t)) {
        const inFrame = pose.x > -R && pose.x < 1920 + R && pose.y > -R && pose.y < 1080 + R;
        expect(inFrame).toBe(false);
      }
    }
  });
});

describe('keysTitle timeline', () => {
  it('holds the logo still while the keys arrive, then slides it left once', () => {
    expect(centreAt(0)).toBe(960);
    expect(centreAt(6.9)).toBe(960);
    expect(centreAt(RUN)).toBe(CX1);
    // Monotonic: the logo never doubles back.
    let previous = Infinity;
    for (const t of FRAMES) {
      const cx = centreAt(t);
      expect(cx).toBeLessThanOrEqual(previous + 1e-9);
      previous = cx;
    }
  });

  it('brings the sentence in after the logo has moved, and never takes it away', () => {
    expect(sentenceAt(0).opacity).toBe(0);
    expect(sentenceAt(7).opacity).toBe(0);
    expect(sentenceAt(10).opacity).toBe(1);
    // The card resolves rather than clearing: the sentence does not fade out,
    // half of it leaves and half of it stays.
    expect(sentenceAt(RUN).opacity).toBe(1);
    // It is in place by the time it is legible, so nothing slides under a reader.
    expect(sentenceAt(10).dx).toBeCloseTo(0, 12);
    expect(sentenceAt(7.7).dx).toBeLessThan(0);
  });

  it('sends the lead away with the track and leaves the rest standing', () => {
    // Nothing moves until the railroad is under way, and then only one half does.
    expect(leadOutAt(10)).toBeCloseTo(0, 12);
    expect(restCentredAt(10)).toBe(0);
    expect(leadOutAt(RUN - 1)).toBeLessThan(0);
    // The lead is well clear of any frame the card is drawn in by the end.
    expect(leadOutAt(RUN)).toBeLessThan(-1920);
    // The rest ends centred, and goes there once.
    expect(restCentredAt(RUN)).toBe(1);
    let previous = -1;
    for (const t of FRAMES) {
      const centred = restCentredAt(t);
      expect(centred).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = centred;
    }
  });

  it('never walks the lead into a key that is still on the circle', () => {
    // The lead sits to the right of the logo's place, so anything moving left
    // crosses it. It may only set off once there is nothing left to cross, and
    // this is the assertion that says so: while any key is still a spoke, the
    // lead's own left edge stays clear of the circle's right rim.
    const rim = CX1 + R;
    for (const t of FRAMES) {
      const onCircle = posesAt(t).some((pose) => pose.deg !== -180 && pose.deg !== 90);
      if (!onCircle) continue;
      expect(WORD_X + leadOutAt(t), `lead has reached the circle at ${t}`).toBeGreaterThan(rim);
    }
  });

  it('holds the passage back until the track has gone and the word has moved', () => {
    expect(passageAt(0)).toBe(0);
    expect(passageAt(13)).toBe(0);
    // Not before the railroad has finished and the rest has centred.
    expect(restCentredAt(17)).toBe(1);
    expect(passageAt(RUN)).toBe(1);
  });

  it('keeps the camera within a hair of 1 and settles it by the title', () => {
    expect(cameraAt(0)).toBeCloseTo(1.012, 6);
    expect(cameraAt(11)).toBe(1);
    for (const t of FRAMES) {
      expect(cameraAt(t)).toBeGreaterThanOrEqual(1);
      expect(cameraAt(t)).toBeLessThanOrEqual(1.012);
    }
  });

  it("gives the narrow mark the card's own arrival, at the settled centre", () => {
    // `show/KeysMark` is the card's first scene and nothing else, so what it
    // draws at `t` has to be what the card draws at `t`, minus the slide left
    // that only exists because a sentence is coming. Same sweep, same cue,
    // same easing: one object at two aspect ratios.
    for (const t of FRAMES.filter((frame) => frame <= ARRIVAL_RUN)) {
      const mark = arrivalAt(t);
      const card = arrivalPoses(0, CX1).map((_, id) => posesAt(t)[id]!);
      expect(mark).toHaveLength(N);
      for (let id = 0; id < N; id += 1) {
        // The card's centre at `t`, taken out, leaves the same pose.
        expect(mark[id]!.x - CX1).toBeCloseTo(card[id]!.x - centreAt(t), 6);
        expect(mark[id]!.y).toBeCloseTo(card[id]!.y, 6);
        expect(sameTurn(mark[id]!.deg, card[id]!.deg)).toBe(true);
      }
    }
  });

  it('leaves the narrow mark whole when its run is spent', () => {
    // The mark has no second half to resolve into: at `ARRIVAL_RUN` the logo
    // is built, and that pose is the settled one it then holds.
    const built = arrivalAt(ARRIVAL_RUN);
    const settled = settledPoses();
    for (let id = 0; id < N; id += 1) {
      expect(built[id]!.x).toBeCloseTo(settled[id]!.x, 9);
      expect(built[id]!.y).toBeCloseTo(settled[id]!.y, 9);
      expect(sameTurn(built[id]!.deg, settled[id]!.deg)).toBe(true);
    }
  });

  it('runs for whole tells, so the card can be timed from the motion scale alone', () => {
    expect(RUN).toBe(20);
    expect(Number.isInteger(RUN)).toBe(true);
  });
});
