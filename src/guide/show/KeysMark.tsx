/**
 * @module guide/show/KeysMark
 * @description The overture's title, in portrait: the mark building itself above the headline.
 *
 * @remarks
 * - `KeysTitle` is a landscape composition, the mark with the lockup beside it, which a phone
 *   cannot hold at a legible size. Narrow keeps the arrival (eighteen keys descending a track,
 *   taken up one at a time by the rolling ring) and the unfurl into the U, and drops the slide
 *   left, the words and the railroad. The headline underneath stays the plain display type.
 * - It is the same arithmetic as the card, not a second animation: {@link arrivalAt} is the
 *   wide card's own first two scenes at a fixed centre, so the sweep, the cue, the easing and
 *   the wave are shared, and `keysGeometry.test.ts` pins them once for both.
 * - The first frame is the pose the build starts from where a clock is coming, and the settled
 *   U where none is (`willAnimate`, the one answer the card reads too). The effect that runs
 *   after paint settles the pose again, so the two can never disagree.
 * - The mark is watched once. Having built itself it stays built: scrolling away and back does
 *   not take the U apart again.
 * - Which of the two (card or mark) appears is a stylesheet decision (`guide.css`, the 64rem
 *   boundary the card already used). Mounting the one that is not shown costs nothing: its clock
 *   starts from an `IntersectionObserver`, and a `display: none` element never intersects. This
 *   component also measures nothing, which is the other half of why that is safe.
 *
 * @see docs/guide.md
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { applyPose } from './keysFrame';
import { readDurToken, willAnimate } from './motion';
import {
  ARRIVAL_RUN,
  CX1,
  CY,
  KEY_PATH,
  MARK_REACH,
  N,
  arrivalAt,
  settledPoses,
} from './keysGeometry';

/**
 * Half the frame, measured from the mark's centre: the furthest the mark's ink
 * reaches in either formation, and air. The track the keys descend stands at
 * `CX1 + R`, inside this, and runs off the top edge, which is where they are
 * meant to come from.
 */
const REACH = MARK_REACH + 23;

/** A square frame centred on the mark, not on the wide card's composition. */
const FRAME = `${CX1 - REACH} ${CY - REACH} ${REACH * 2} ${REACH * 2}`;

/** Fraction on screen before it plays. Matches `useShowPlayer` and the wide card. */
const START_RATIO = 0.5;

const KeysMark: React.FC = () => {
  const reduced = useReducedMotion();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const keyRefs = useRef<Array<SVGPathElement | null>>([]);

  /** Put the mark at `t` tells into the build, or settled as the U for `null`. */
  const paint = useCallback((t: number | null) => {
    (t === null ? settledPoses() : arrivalAt(t)).forEach((pose, index) => {
      applyPose(keyRefs.current[index], pose);
    });
  }, []);

  const settle = useCallback(() => paint(null), [paint]);

  /**
   * The first frame, and which of the two it is. A clock that is going to run
   * starts at `0`, so that is what the mark holds until it is scrolled to: paint
   * the settled U here instead and a reader watches it arrive whole and then
   * come apart to build itself. Where nothing is going to run, the settled U
   * is the whole picture and there is no clock to hand it to.
   *
   * A layout effect, so the pose is set before the browser paints. With an
   * ordinary effect the untransformed markup gets a frame of its own, which is
   * all eighteen keys stacked at the glyph's origin.
   */
  useLayoutEffect(() => {
    paint(willAnimate(reduced) ? 0 : null);
  }, [paint, reduced]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    /*
     * This effect runs after the first paint, so it knows more than the layout
     * effect above did: a stylesheet that had not landed when the pose was chosen
     * has landed by now, and the motion scale it carries is what `willAnimate`
     * reads. So the pose is settled here, not there, and the two can never
     * disagree. The layout effect's paint is only a first guess, to keep the
     * untransformed markup off the screen.
     */
    if (!willAnimate(reduced)) {
      settle();
      return;
    }
    const tell = readDurToken('--dur-tell');
    if (tell <= 0) {
      settle();
      return;
    }
    paint(0);

    let raf = 0;
    let origin = 0;
    // Watched once. Having built itself, the mark stays built: scrolling away
    // and back does not take the U apart again.
    let spent = false;

    const frame = (now: number) => {
      if (!origin) origin = now;
      const t = (now - origin) / tell;
      if (t >= ARRIVAL_RUN) {
        spent = true;
        raf = 0;
        settle();
        return;
      }
      paint(t);
      raf = window.requestAnimationFrame(frame);
    };

    /** Drop the clock without touching the picture. */
    const cancel = () => {
      if (!raf) return;
      window.cancelAnimationFrame(raf);
      raf = 0;
      origin = 0;
    };

    // Scrolled away before the arrival was spent. Back to the pose it started
    // from, not the settled one: a reader who comes back gets the build from its
    // first frame, and there is no finished U to take apart first.
    const stop = () => {
      if (!raf) return;
      cancel();
      paint(0);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry || spent) return;
        const visible = entry.isIntersecting && entry.intersectionRatio >= START_RATIO;
        if (visible && !raf) raf = window.requestAnimationFrame(frame);
        else if (!visible) stop();
      },
      { threshold: [0, START_RATIO, 1] },
    );
    observer.observe(svg);
    // Teardown cancels but does not repaint. The pose belongs to the layout
    // effect above, which has already run for the change that tore this down.
    return () => {
      observer.disconnect();
      cancel();
    };
  }, [reduced, paint, settle]);

  return (
    <svg
      ref={svgRef}
      className="guide-keys-mark"
      viewBox={FRAME}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      {Array.from({ length: N }, (_, index) => (
        <path
          key={index}
          ref={(node) => {
            keyRefs.current[index] = node;
          }}
          d={KEY_PATH}
          fill="currentColor"
        />
      ))}
    </svg>
  );
};

export default KeysMark;
