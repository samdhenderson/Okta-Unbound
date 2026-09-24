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
 * Which of the two appears is a stylesheet decision (`guide.css`, the 64rem
 * boundary the card already used), so the breakpoint is stated once. Mounting
 * the one that is not shown costs nothing: its clock starts from an
 * `IntersectionObserver`, and a `display: none` element never intersects. This
 * component also measures nothing at all, which is the other half of why that
 * is safe here (`KeysTitle` had to be taught the same lesson; see its
 * `measure`).
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { motionAvailable, readDurToken } from './motion';
import {
  ARRIVAL_RUN,
  CX1,
  CY,
  KEY_PATH,
  type KeyPose,
  N,
  PX,
  PY,
  R,
  S,
  arrivalAt,
  settledPoses,
} from './keysGeometry';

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

/** A key's transform: to its place, turned, then scaled about its own pivot. */
const transformOf = (pose: KeyPose): string =>
  `translate(${pose.x.toFixed(2)} ${pose.y.toFixed(2)}) rotate(${pose.deg.toFixed(3)}) scale(${S}) translate(${-PX} ${-PY})`;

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

  // The still, painted before anything is asked about motion, so no path can
  // leave the mark scattered or blank.
  useEffect(() => {
    settle();
  }, [settle]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (reduced || !motionAvailable() || typeof IntersectionObserver !== 'function') return;
    const tell = readDurToken('--dur-tell');
    if (tell <= 0) return;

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

    const stop = () => {
      if (!raf) return;
      window.cancelAnimationFrame(raf);
      raf = 0;
      origin = 0;
      settle();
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
    return () => {
      observer.disconnect();
      stop();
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
