/**
 * The title card's invariants. These are not assertions about how the code is
 * written: they are the properties that make the piece read as one physical
 * object and keep it on the right side of the mark's usage rule, and a change
 * that breaks any of them has changed the animation, whatever it looks like in
 * a browser.
 */
import { describe, expect, it } from 'vitest';
import { RING_POSE, U_ORDER, U_POSE } from '../../sidepanel/components/shared/unboundGeometry';
import {
  ARRIVAL_RUN,
  CUES,
  CURL_TELLS,
  CX0,
  CX1,
  CY,
  type KeyPose,
  N,
  P,
  R,
  RUN,
  S,
  UNFURL_TELLS,
  UNIT,
  WORD_X,
  arrivalAt,
  arrivalPoses,
  cameraAt,
  centreAt,
  departurePoses,
  leadOutAt,
  lockupAt,
  passageAt,
  posesAt,
  restCentredAt,
  settledPoses,
  slotOf,
} from './keysGeometry';

/** Every tenth of a tell across the whole run, plus the boundaries. */
const FRAMES = Array.from({ length: RUN * 10 + 1 }, (_, i) => i / 10);

const mod360 = (deg: number): number => ((deg % 360) + 360) % 360;

/**
 * Two angles are the same turn if they differ by a whole number of turns. The
 * branches name the same orientation with different numbers (a spoke at
 * `-270` is a rung at `90`), and the browser cares about neither.
 */
const sameTurn = (a: number, b: number): boolean => {
  const apart = mod360(a - b);
  return Math.min(apart, 360 - apart) < 1e-6;
};

/** Two frames are the same picture: every key in the same place, turn, shape and size. */
function expectSameFrame(a: KeyPose[], b: KeyPose[], digits = 6): void {
  expect(a).toHaveLength(N);
  expect(b).toHaveLength(N);
  for (let id = 0; id < N; id += 1) {
    expect(a[id]!.x).toBeCloseTo(b[id]!.x, digits);
    expect(a[id]!.y).toBeCloseTo(b[id]!.y, digits);
    expect(sameTurn(a[id]!.deg, b[id]!.deg), `key ${id} turns`).toBe(true);
    expect(a[id]!.m).toBeCloseTo(b[id]!.m, digits);
    expect(a[id]!.s).toBeCloseTo(b[id]!.s, digits);
  }
}

/** The panel's U, scaled into the film by hand, about `(cx, CY)`. */
const scaledU = (cx: number): KeyPose[] =>
  Array.from({ length: N }, (_, id) => {
    const u = U_POSE[slotOf(id)]!;
    return { id, x: cx + u.x * S, y: CY + u.y * S, deg: u.deg, m: u.m, s: u.s * S };
  });

/** The closed ring: the arrival with nothing left to roll. */
const closedRing = (cx: number): KeyPose[] => arrivalPoses(0, cx);

/** Whether a frame is the closed ring about `cx`, to rounding. */
const isClosedRing = (poses: KeyPose[], cx: number): boolean =>
  closedRing(cx).every(
    (ring, id) => Math.hypot(poses[id]!.x - ring.x, poses[id]!.y - ring.y) < 1e-6,
  );

describe('keysTitle geometry', () => {
  it('renders exactly 18 keys, with the same ids, in every frame', () => {
    const ids = Array.from({ length: N }, (_, i) => i);
    for (const t of FRAMES) {
      const poses = posesAt(t);
      expect(poses).toHaveLength(N);
      expect(poses.map((pose) => pose.id)).toEqual(ids);
    }
  });

  it('spaces the track at the ring arc pitch', () => {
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

  it('turns no key as it joins the ring or detaches from it', () => {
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

  it("scales the panel's mark into the film by the glyph scale, and no other", () => {
    // The panel's ring and the film's are one ring, so the adapter's factor is
    // the ratio of their radii, which is the roll's own glyph scale.
    expect(UNIT).toBeCloseTo(S, 12);
  });

  it("closes the ring with every key on the panel's ring slot it unfurls from", () => {
    // The film counts its keys one way and the panel another. Each film key on
    // the closed ring has to sit exactly where the panel's ring puts the slot it
    // is mapped to, or the unfurl would start with a jump.
    const ring = closedRing(CX1);
    const slots = new Set<number>();
    for (let id = 0; id < N; id += 1) {
      const slot = slotOf(id);
      slots.add(slot);
      const panel = RING_POSE[slot]!;
      expect(ring[id]!.x).toBeCloseTo(CX1 + panel.x * S, 9);
      expect(ring[id]!.y).toBeCloseTo(CY + panel.y * S, 9);
      expect(sameTurn(ring[id]!.deg, panel.deg)).toBe(true);
    }
    // One key per slot: the mapping is a bijection, so the U has all 18.
    expect(slots.size).toBe(N);
  });

  it("settles on the panel's U, scaled into the film, beside the lockup", () => {
    expectSameFrame(settledPoses(), scaledU(CX1), 9);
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

describe('keysTitle hand-overs between the roll and the tween', () => {
  /** Either side of a cue: a hair before, and on it. */
  const around = (t: number): [KeyPose[], KeyPose[]] => [posesAt(t - 1e-9), posesAt(t)];

  it('closes the ring on the frame the unfurl starts, at the centre', () => {
    const [before, on] = around(CUES.unfurl);
    expectSameFrame(before, closedRing(CX0));
    expectSameFrame(on, closedRing(CX0));
  });

  it('lands the unfurl on the U, still at the centre', () => {
    const [before, on] = around(CUES.unfurl + UNFURL_TELLS);
    expectSameFrame(before, scaledU(CX0));
    expectSameFrame(on, scaledU(CX0));
  });

  it('starts the curl from the settled U, and ends it on the ring the railroad rolls', () => {
    const [beforeCurl, onCurl] = around(CUES.railroad);
    expectSameFrame(beforeCurl, settledPoses());
    expectSameFrame(onCurl, settledPoses());

    const [beforeShed, onShed] = around(CUES.shed);
    expectSameFrame(beforeShed, departurePoses(0));
    expectSameFrame(onShed, closedRing(CX1));
  });

  it('never holds the closed ring: it is only ever the frame of a hand-over', () => {
    // Okta's logo is the closed ring at rest, and the card never rests on it.
    // Sampled every hundredth of a tell, the only frames that are the closed
    // ring are the two hand-overs themselves.
    const fine = Array.from({ length: RUN * 100 + 1 }, (_, i) => i / 100);
    for (const t of [...fine, CUES.unfurl, CUES.shed]) {
      const poses = posesAt(t);
      const ring = isClosedRing(poses, CX0) || isClosedRing(poses, CX1);
      if (!ring) continue;
      const atHandOver = [CUES.unfurl, CUES.shed].some((cue) => Math.abs(t - cue) < 1e-9);
      expect(atHandOver, `closed ring held at ${t}`).toBe(true);
    }
  });

  it('turns no key across a hand-over, and none inside a tween', () => {
    // Small steps through both tweens: no key's rotation jumps between frames.
    const step = 0.005;
    for (const [from, to] of [
      [CUES.unfurl - step, CUES.unfurl + UNFURL_TELLS + step],
      [CUES.railroad - step, CUES.shed + step],
    ] as const) {
      let previous = posesAt(from);
      for (let t = from + step; t <= to; t += step) {
        const poses = posesAt(t);
        for (let id = 0; id < N; id += 1) {
          const apart = mod360(poses[id]!.deg - previous[id]!.deg);
          expect(Math.min(apart, 360 - apart), `key ${id} at ${t}`).toBeLessThan(15);
        }
        previous = poses;
      }
    }
  });
});

describe('keysTitle timeline', () => {
  it("unfurls in the handoff's clockwise wave: 25ms apart, 750ms each, two tells a second", () => {
    // The wave in tells: 0.05 between keys, 1.5 each, 2.35 in all.
    expect(UNFURL_TELLS).toBeCloseTo(2.35, 9);
    for (let slot = 0; slot < N; slot += 1) {
      const id = Array.from({ length: N }, (_, k) => k).find((k) => slotOf(k) === slot)!;
      const start = CUES.unfurl + U_ORDER[slot]! * 0.05;
      const ring = closedRing(CX0)[id]!;
      // Still on its ring slot until its turn in the wave comes up.
      const waiting = posesAt(start - 1e-6)[id]!;
      expect(waiting.x).toBeCloseTo(ring.x, 6);
      expect(waiting.y).toBeCloseTo(ring.y, 6);
      // Moving the moment it does.
      const moving = posesAt(start + 0.05)[id]!;
      expect(Math.hypot(moving.x - ring.x, moving.y - ring.y)).toBeGreaterThan(0.1);
      // Home 1.5 tells later, with nothing left to settle.
      const home = posesAt(start + 1.5)[id]!;
      const u = scaledU(CX0)[id]!;
      expect(home.x).toBeCloseTo(u.x, 6);
      expect(home.y).toBeCloseTo(u.y, 6);
    }
  });

  it('overshoots the U before settling, the back-out the handoff asks for', () => {
    // Somewhere in the wave a key's glyph scale passes its resting size on the
    // way from the ring's: the overshoot is in the pose, not only the curve.
    const rest = scaledU(CX0)[0]!.s;
    let least = Infinity;
    for (let t = CUES.unfurl; t <= CUES.unfurl + UNFURL_TELLS; t += 0.01) {
      least = Math.min(least, posesAt(t)[0]!.s);
    }
    expect(least).toBeLessThan(rest - 1e-3);
  });

  it("curls back to the ring in the handoff's 650ms, then rolls it away", () => {
    expect(CURL_TELLS).toBeCloseTo(1.3, 9);
    expect(CUES.shed - CUES.railroad).toBeCloseTo(CURL_TELLS, 9);
    // The sweep starts on the curl's last frame: the key due to shed first has
    // already moved a hair later, so the ring is not held.
    const ring = closedRing(CX1);
    const after = posesAt(CUES.shed + 0.05);
    expect(after.some((pose, id) => Math.abs(pose.x - ring[id]!.x) > 1e-3)).toBe(true);
  });

  it('holds the mark still while the keys arrive and unfurl, then slides it left once', () => {
    expect(centreAt(0)).toBe(CX0);
    expect(centreAt(CUES.title)).toBe(CX0);
    expect(centreAt(RUN)).toBe(CX1);
    // Monotonic: the mark never doubles back.
    let previous = Infinity;
    for (const t of FRAMES) {
      const cx = centreAt(t);
      expect(cx).toBeLessThanOrEqual(previous + 1e-9);
      previous = cx;
    }
  });

  it('brings the lockup in after the mark has moved, and never takes it away', () => {
    expect(lockupAt(0).opacity).toBe(0);
    expect(lockupAt(CUES.title).opacity).toBe(0);
    expect(lockupAt(CUES.title + 3).opacity).toBe(1);
    // The card resolves rather than clearing: the lockup does not fade out,
    // the byline leaves and the name stays.
    expect(lockupAt(RUN).opacity).toBe(1);
    // It is in place by the time it is legible, so nothing slides under a reader.
    expect(lockupAt(CUES.title + 3).dx).toBeCloseTo(0, 12);
    expect(lockupAt(CUES.title + 0.7).dx).toBeLessThan(0);
  });

  it('sends the byline away with the track and leaves the name standing', () => {
    // Nothing moves until the railroad is under way, and then only one line does.
    expect(leadOutAt(CUES.railroad)).toBeCloseTo(0, 12);
    expect(restCentredAt(CUES.railroad)).toBe(0);
    expect(leadOutAt(RUN - 1)).toBeLessThan(0);
    // The byline is well clear of any frame the card is drawn in by the end.
    expect(leadOutAt(RUN)).toBeLessThan(-1920);
    // The name ends centred, and goes there once.
    expect(restCentredAt(RUN)).toBe(1);
    let previous = -1;
    for (const t of FRAMES) {
      const centred = restCentredAt(t);
      expect(centred).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = centred;
    }
  });

  it('moves neither line of the lockup while any key is still on the ring', () => {
    // Both lines travel left, across the mark's place. The name's drawn width
    // is the browser's to say, so the only safe rule is that nothing in the
    // lockup moves until there is nothing on the ring for it to cross.
    for (const t of FRAMES) {
      const onCircle = posesAt(t).some((pose) => pose.deg !== -180 && pose.deg !== 90);
      if (!onCircle) continue;
      expect(Math.abs(leadOutAt(t)), `byline moved at ${t}`).toBe(0);
      expect(restCentredAt(t), `name moved at ${t}`).toBe(0);
    }
  });

  it('never walks the byline into a key that is still on the ring', () => {
    // The byline sits to the right of the mark's place, so anything moving left
    // crosses it. It may only set off once there is nothing left to cross, and
    // this is the assertion that says so: while any key is still a spoke, the
    // byline's own left edge stays clear of the ring's right rim.
    const rim = CX1 + R;
    for (const t of FRAMES) {
      const onCircle = posesAt(t).some((pose) => pose.deg !== -180 && pose.deg !== 90);
      if (!onCircle) continue;
      expect(WORD_X + leadOutAt(t), `byline has reached the ring at ${t}`).toBeGreaterThan(rim);
    }
  });

  it('holds the passage back until the track has gone and the name has moved', () => {
    expect(passageAt(0)).toBe(0);
    expect(passageAt(CUES.settle)).toBe(0);
    // Not before the railroad has finished and the name has centred.
    expect(restCentredAt(CUES.settle)).toBe(1);
    expect(passageAt(RUN)).toBe(1);
  });

  it('keeps the camera within a hair of 1 and settles it by the railroad', () => {
    expect(cameraAt(0)).toBeCloseTo(1.012, 6);
    expect(cameraAt(CUES.railroad)).toBe(1);
    for (const t of FRAMES) {
      expect(cameraAt(t)).toBeGreaterThanOrEqual(1);
      expect(cameraAt(t)).toBeLessThanOrEqual(1.012);
    }
  });

  it("gives the narrow mark the card's own arrival and unfurl, at the settled centre", () => {
    // `show/KeysMark` is the card's first two scenes and nothing else, so what
    // it draws at `t` has to be what the card draws at `t`, minus the slide left
    // that only exists because a lockup is coming. Same sweep, same cue, same
    // easing, same wave: one object at two aspect ratios.
    expect(ARRIVAL_RUN).toBe(CUES.title);
    for (const t of FRAMES.filter((frame) => frame <= ARRIVAL_RUN)) {
      const mark = arrivalAt(t);
      const card = posesAt(t).map((pose) => ({ ...pose, x: pose.x - centreAt(t) + CX1 }));
      expectSameFrame(mark, card);
    }
  });

  it('leaves the narrow mark as the U when its run is spent', () => {
    // The mark has no second half to resolve into: at `ARRIVAL_RUN` the U is
    // built, and that pose is the settled one it then holds.
    expectSameFrame(arrivalAt(ARRIVAL_RUN), settledPoses(), 9);
  });

  it('runs for whole tells, so the card can be timed from the motion scale alone', () => {
    expect(RUN).toBe(24);
    expect(Number.isInteger(RUN)).toBe(true);
    expect(
      Object.values(CUES)
        .filter((cue) => cue !== CUES.shed)
        .every(Number.isInteger),
    ).toBe(true);
  });
});
