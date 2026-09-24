/**
 * @module guide/show/KeysTitle
 * @description The overture's title card: the mark as 18 keys, arriving as a
 * descending track and leaving as a railroad, and the sentence coming apart on
 * its comma so that what is left is the word the passage underneath explains.
 *
 * The geometry and the timeline are in {@link module:guide/show/keysGeometry},
 * transcribed from the design handoff in `designDocs/Animation Title`. This file
 * is only the rendering and the clock.
 *
 * The ending is this card's rather than the handoff's. The film loops: it ends
 * on an empty frame and starts again. A page does not loop, so the card resolves
 * instead. "Okta," leaves on the train it named, "unbound." moves to the middle,
 * and the passage rises under it. The card is then an ordinary opening band, and
 * the animation is how the reader got to it.
 *
 * It is the one clock driven piece in the guide. Everything else here is a CSS
 * entrance on a token delay, or a beat stepped by `useShowPlayer`; a roll has to
 * be sampled continuously, so this one runs a frame loop. Two things keep that
 * honest. The loop exists only while the card is in view, and it stops for good
 * once the card has resolved. And the clock's unit is `--dur-tell`, read from the
 * stylesheet, so the card is timed by the motion scale rather than by numbers of
 * its own.
 *
 * Transforms are written to the nodes directly rather than through state: at 60
 * frames a second, reconciling 20 elements per frame is work with no reader
 * facing benefit, and every pose is derived from one number.
 *
 * Every no-motion path paints the settled logo with the whole sentence beside it
 * and the passage already under it: reduced motion, Storybook's
 * `data-motion="off"`, no `IntersectionObserver`, no motion scale. That is
 * deliberately the title pose and not the resolved one. The rule is that the
 * still should be the finished picture, and the finished picture of this card is
 * its subject, the mark and its whole name. A reader who gets no motion should
 * not be handed the half of the sentence that only reads because they watched
 * the other half leave.
 *
 * The card is a wide screen treatment. Its composition is a logo with a sentence
 * beside it in a landscape frame, which a phone cannot hold at a legible size,
 * so `guide.css` shows it only from the breakpoint where the guide gives each
 * band its own screen. Narrow, the heading beside it is plain display type and
 * the passage simply follows it down the page.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { motionAvailable, readDurToken } from './motion';
import {
  KEY_PATH,
  N,
  PX,
  PY,
  RUN,
  S,
  WORD_X,
  WORD_Y,
  cameraAt,
  leadOutAt,
  passageAt,
  posesAt,
  restCentredAt,
  sentenceAt,
  settledPoses,
  type KeyPose,
} from './keysGeometry';

/**
 * The settled title's own bounds in the film's coordinate space: from the mark's
 * left rim at 460 to the end of the sentence at 1568, on the logo's centre line.
 * The frame is built around this, so the card is centred on what it draws.
 */
const TITLE_CX = 1014;
const TITLE_CY = 540;

/**
 * The smallest frame the title is willing to sit in. Wider than the title
 * itself, so it is never flush to an edge, and a film frame tall.
 */
const FRAME_MIN_W = 1180;
const FRAME_MIN_H = 1080;

/**
 * The frame for a box of this shape: the smallest one that holds the title and
 * has the box's own proportions, so it fills the box exactly. The card meets all
 * four edges of the window, which is the point of it. The keys descend from
 * above the top edge and the track runs out through the left one, and both of
 * those are edges of the screen rather than of a column.
 *
 * Whichever axis has slack takes it. On an ordinary landscape window that is the
 * width, and the extra goes mostly to the left, where the railroad runs.
 */
function frameFor(aspect: number): string {
  const w = Math.max(FRAME_MIN_W, FRAME_MIN_H * aspect);
  const h = w / aspect;
  return `${TITLE_CX - w / 2} ${TITLE_CY - h / 2} ${w} ${h}`;
}

/** Fraction of the card that has to be on screen before it plays. Matches `useShowPlayer`. */
const START_RATIO = 0.5;

/** A key's transform: to its place, turned, then scaled about its own pivot. */
const transformOf = (pose: KeyPose): string =>
  `translate(${pose.x.toFixed(2)} ${pose.y.toFixed(2)}) rotate(${pose.deg.toFixed(3)}) scale(${S}) translate(${-PX} ${-PY})`;

export interface KeysTitleProps {
  /**
   * The sentence. Comes from the chapter registry, never typed in. Everything up
   * to and including the first comma is the lead, set heavier, and it is the
   * half that leaves; the rest is the half that stays.
   */
  text: string;
  /** The passage that arrives under the word that stayed. */
  passage: React.ReactNode;
}

const KeysTitle: React.FC<KeysTitleProps> = ({ text, passage }) => {
  const reduced = useReducedMotion();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const cameraRef = useRef<SVGGElement | null>(null);
  const leadRef = useRef<SVGTextElement | null>(null);
  const restRef = useRef<SVGTextElement | null>(null);
  const refRestRef = useRef<SVGTSpanElement | null>(null);
  const keyRefs = useRef<Array<SVGPathElement | null>>([]);

  const comma = text.indexOf(',');
  const lead = comma === -1 ? text : text.slice(0, comma + 1);
  const rest = (comma === -1 ? '' : text.slice(comma + 1)).trim();

  /**
   * Where the two halves of the sentence sit. The halves are drawn as two
   * elements so one of them can leave, but two elements have no word space
   * between them, and a guessed one shows. So the measurements come off a
   * hidden reference: the same sentence, set as one run, where the browser has
   * put the space itself. Re-measured whenever the box changes, which also
   * covers a face that finished loading after the first paint.
   */
  const places = useRef({ restX: WORD_X, restCentredX: TITLE_CX });

  const measure = useCallback(() => {
    const restEl = refRestRef.current;
    if (!restEl || !rest) return;
    // Only rendered text has metrics. Below 64rem the whole card is
    // `display: none` (`guide.css`), and WebKit answers the two calls below on
    // a subtree with no layout by throwing `IndexSizeError`: an unrendered run
    // has no addressable characters, so index 1 is out of range. Ask whether
    // the browser is drawing this before asking it how wide it is.
    if (!restEl.getClientRects().length) return;
    // Character 0 of the reference run is the word space; the word itself starts
    // at 1, and it is the word that is measured and placed, never the space.
    const width = restEl.getSubStringLength(1, rest.length);
    if (!width) return;
    places.current = {
      restX: restEl.getStartPositionOfChar(1).x,
      restCentredX: TITLE_CX - width / 2,
    };
  }, [rest]);

  /** Put the card at `t` tells into the run, or on its settled pose for `null`. */
  const paint = useCallback((t: number | null) => {
    (t === null ? settledPoses() : posesAt(t)).forEach((pose, index) => {
      keyRefs.current[index]?.setAttribute('transform', transformOf(pose));
    });

    const { opacity, dx } = t === null ? { opacity: 1, dx: 0 } : sentenceAt(t);
    const leadEl = leadRef.current;
    if (leadEl) {
      leadEl.setAttribute('x', String(WORD_X + dx + (t === null ? 0 : leadOutAt(t))));
      leadEl.setAttribute('opacity', opacity.toFixed(3));
    }
    const restEl = restRef.current;
    if (restEl) {
      const { restX, restCentredX } = places.current;
      const centred = t === null ? 0 : restCentredAt(t);
      restEl.setAttribute('x', String(restX + dx + (restCentredX - restX) * centred));
      restEl.setAttribute('opacity', opacity.toFixed(3));
    }

    const camera = cameraRef.current;
    if (camera) {
      const scale = t === null ? 1 : cameraAt(t);
      camera.setAttribute(
        'transform',
        `translate(${TITLE_CX} ${TITLE_CY}) scale(${scale.toFixed(5)}) translate(${-TITLE_CX} ${-TITLE_CY})`,
      );
    }

    const wrap = wrapRef.current;
    if (wrap) {
      wrap.setAttribute('data-passage', (t === null ? 1 : passageAt(t)) > 0 ? 'in' : 'waiting');
      // Once it is standing on its own, the word that stayed takes the full ink.
      // The lighter tone was the second half of a two part wordmark; a title is
      // not a second half of anything.
      const alone = t !== null && restCentredAt(t) > 0.5;
      wrap.setAttribute('data-word', alone ? 'alone' : 'paired');
    }
  }, []);

  const settle = useCallback(() => paint(null), [paint]);

  // The still, painted before anything is asked about motion, so no path can
  // leave the card blank.
  useEffect(() => {
    measure();
    settle();
  }, [measure, settle]);

  // The frame is the window's shape, so it is remeasured when the window
  // changes. `ResizeObserver` fires once on observe, which is the first frame.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry?.contentRect;
      if (!box || box.width <= 0 || box.height <= 0) return;
      svg.setAttribute('viewBox', frameFor(box.width / box.height));
      measure();
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [measure]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (reduced || !motionAvailable() || typeof IntersectionObserver !== 'function') return;
    const tell = readDurToken('--dur-tell');
    if (tell <= 0) return;

    let raf = 0;
    let origin = 0;
    // A show is watched once. Having resolved into the page, the card stays
    // resolved: scrolling away and back does not take the passage off a reader.
    let spent = false;

    const frame = (now: number) => {
      if (!origin) origin = now;
      const t = (now - origin) / tell;
      if (t >= RUN) {
        spent = true;
        raf = 0;
        paint(RUN);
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
    <div ref={wrapRef} className="guide-card" data-passage="in">
      <svg
        ref={svgRef}
        className="guide-keys-title"
        viewBox={frameFor(16 / 9)}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        focusable="false"
      >
        <g ref={cameraRef}>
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
          {/* The reference setting: the whole sentence as one run, drawn but
              never shown, so the two halves below can be placed exactly where
              the browser would have put them. */}
          <text
            y={WORD_Y}
            x={WORD_X}
            fontSize={104}
            letterSpacing={-2.4}
            visibility="hidden"
            aria-hidden="true"
          >
            <tspan fontWeight={600}>{lead}</tspan>
            <tspan ref={refRestRef} fontWeight={400}>
              {` ${rest}`}
            </tspan>
          </text>
          <text
            ref={leadRef}
            y={WORD_Y}
            fontSize={104}
            letterSpacing={-2.4}
            fontWeight={600}
            fill="currentColor"
            className="guide-keys-title-half"
          >
            {lead}
          </text>
          <text
            ref={restRef}
            y={WORD_Y}
            fontSize={104}
            letterSpacing={-2.4}
            fontWeight={400}
            className="guide-keys-title-half guide-keys-title-rest"
          >
            {rest}
          </text>
        </g>
      </svg>
      <div className="guide-card-passage">{passage}</div>
    </div>
  );
};

export default KeysTitle;
