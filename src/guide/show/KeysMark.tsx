/**
 * @module guide/show/KeysMark
 * @description The overture's title, in portrait: the mark building itself
 * above the headline.
 *
 * `show/KeysTitle` is a landscape composition, the mark with the sentence set
 * beside it, and a phone cannot hold that at a legible size. What does not need
 * the landscape is the part a reader actually watches: eighteen keys descending
 * a track and taken up one at a time by the rolling circle until the logo is
 * whole. So narrow keeps the arrival and drops what the sentence needed, the
 * slide left and the wordmark and the railroad that cleared the stage for it.
 * The headline underneath stays the plain display type it has always been, and
 * this is what now sits above it.
 *
 * It is the same arithmetic, not a second animation: {@link arrivalAt} is the
 * wide card's own first phase at a fixed centre, so the sweep, the cue and the
 * easing are shared and `keysGeometry.test.ts` pins them once for both.
 *
 * Its first frame is the pose the build starts from where a clock is coming, and
 * the settled logo where none is (`willAnimate`, the same one answer the card
 * reads). The settled logo in both cases is what made the mark arrive whole and
 * then come apart to assemble itself.
 *
 * Which of the two appears is a stylesheet decision (`guide.css`, the 64rem
 * boundary the card already used), so the breakpoint is stated once. Mounting
 * the one that is not shown costs nothing: its clock starts from an
 * `IntersectionObserver`, and a `display: none` element never intersects. This
 * component also measures nothing at all, which is the other half of why that
 * is safe here (`KeysTitle` had to be taught the same lesson; see its
 * `measure`).
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { transformOf } from './keysFrame';
import { readDurToken, willAnimate } from './motion';
import { ARRIVAL_RUN, CX1, CY, KEY_PATH, N, R, arrivalAt, settledPoses } from './keysGeometry';

/**
 * Half the frame, measured from the logo's centre. The rim sits at `R`, and a
 * key standing on it reaches about `4.5` glyph units further out, which is
 * `45` on screen; the remainder is air. The track the keys descend stands at
 * `CX1 + R`, inside this, and runs off the top edge, which is where they are
 * meant to come from.
 */
const REACH = R + 45 + 23;

/** A square frame centred on the logo, not on the wide card's composition. */
const FRAME = `${CX1 - REACH} ${CY - REACH} ${REACH * 2} ${REACH * 2}`;

/** Fraction on screen before it plays. Matches `useShowPlayer` and the wide card. */
const START_RATIO = 0.5;

const KeysMark: React.FC = () => {
  const reduced = useReducedMotion();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const keyRefs = useRef<Array<SVGPathElement | null>>([]);

  /** Put the mark at `t` tells into the arrival, or settled for `null`. */
  const paint = useCallback((t: number | null) => {
    (t === null ? settledPoses() : arrivalAt(t)).forEach((pose, index) => {
      keyRefs.current[index]?.setAttribute('transform', transformOf(pose));
    });
  }, []);

  const settle = useCallback(() => paint(null), [paint]);

  /**
   * The first frame, and which of the two it is. A clock that is going to run
   * starts at `0`, so that is what the mark holds until it is scrolled to: paint
   * the settled logo here instead and a reader watches it arrive whole and then
   * come apart to build itself. Where nothing is going to run, the settled logo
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
     * disagree. They did: where the scale arrived late the card was left holding
     * the finished picture with a clock armed behind it, and a reader who scrolled
     * to it watched the logo vanish and build itself. The layout effect's paint is
     * only a first guess, to keep the untransformed markup off the screen.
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
    // and back does not take the logo apart again.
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
    // first frame, and there is no finished logo to take apart first.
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
