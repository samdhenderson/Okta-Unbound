/**
 * @module sidepanel/components/shared/KeyMark
 * @description The 18-key mark as a live system: one SVG path per key, carried to a formation.
 * Product code renders `BrandMark`; reach for `KeyMark` directly only to pass a formation resolved
 * by your own table (the panel top) or to show a formation by name (the gallery).
 *
 * @remarks
 * - This is the engine, with no rules. The resting `u` is reached by the scripted U↔ring tween;
 *   the ring formations (`logo`, `bloom`, `roll`, `ripple`, `dot`, `shed`) by springs.
 *   `BrandMark` picks the formation, tone and size from a `role` and `state`.
 * - The rAF loop runs only while something moves. It stops once the keys are at rest in a static
 *   formation (`u`, `logo`, `bloom`, `dot`) and restarts when the formation changes; `roll`,
 *   `ripple` and `shed` keep it running. A key's `d` is rewritten only when its shape morph
 *   changes.
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { type Formation, type FormationParams, OPEN_CLIP } from './keyGeometry';
import { MARK_VIEWBOX, N, keyPath, keyTransform } from './unboundGeometry';
import { type EngineState, createEngine, formationSig, stepEngine } from './keyMarkEngine';

interface KeyMarkProps {
  /** The formation the keys head for: `u` by the tween, ring formations by springs. */
  formation: Formation;
  /** Per-formation tuning (wheel speed, settle spring, railroad run). */
  params?: FormationParams;
  /**
   * How many keys, clockwise from the top, take the mark colour; the rest are
   * neutral. Omit for all 18 (determinate progress only).
   */
  lit?: number | null;
  /** Jump to each new formation instead of springing (reduced motion). */
  snap?: boolean;
  /**
   * Classes for the mark colour (via `text-*`; keys fill with `currentColor`)
   * and its size (via `size-*`). Defaults to an ink mark at 32px.
   */
  className?: string;
}

const EMPTY_PARAMS: FormationParams = {};

/** Seconds; the integrator never takes a bigger step than this. */
const MAX_DT = 1 / 30;

/** Shape-morph steps per unit: a key's `d` is rewritten only when this quantised value moves. */
const MORPH_STEPS = 200;

const hasRaf = (): boolean =>
  typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function';

/**
 * The key mark engine. Renders an `aria-hidden` SVG that overflows its box, so
 * spoke tips are never clipped during `bloom` or `ripple`.
 */
const KeyMark: React.FC<KeyMarkProps> = ({
  formation,
  params = EMPTY_PARAMS,
  lit = null,
  snap = false,
  className = 'size-8 text-neutral-900',
}) => {
  const clipId = `km-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);
  const morphs = useRef<number[]>([]);
  const clipRef = useRef<SVGCircleElement | null>(null);
  const engineRef = useRef<EngineState | null>(null);
  engineRef.current ??= createEngine(formation, params);
  // The slot offset moves when a wheel is released; lit keys follow the slot, not the key.
  const [off, setOff] = useState(0);
  const offRef = useRef(0);

  const live = useRef({ formation, params, snap });
  live.current = { formation, params, snap };
  const raf = useRef<number | null>(null);
  const last = useRef(0);

  const frame = useCallback((now: number) => {
    const S = engineRef.current;
    if (!S) return;
    const dt = Math.min(MAX_DT, Math.max(0, (now - last.current) / 1000));
    last.current = now;
    const { clipR, settled } = stepEngine(S, live.current, now, dt);
    clipRef.current?.setAttribute('r', String(clipR));
    S.keys.forEach((k, i) => {
      const el = pathRefs.current[i];
      if (!el) return;
      el.setAttribute('transform', keyTransform(k.x, k.y, k.deg, k.s));
      const q = Math.round(k.m * MORPH_STEPS);
      if (morphs.current[i] !== q) {
        morphs.current[i] = q;
        el.setAttribute('d', keyPath(k.m));
      }
    });
    if (S.off !== offRef.current) {
      offRef.current = S.off;
      setOff(S.off);
    }
    raf.current = settled ? null : window.requestAnimationFrame(frame);
  }, []);

  const sig = formationSig(formation, params);
  useEffect(() => {
    if (raf.current != null || !hasRaf()) return;
    last.current = window.performance.now();
    raf.current = window.requestAnimationFrame(frame);
  }, [sig, snap, frame]);

  useEffect(
    () => () => {
      if (raf.current != null) window.cancelAnimationFrame(raf.current);
      raf.current = null;
    },
    [],
  );

  const S = engineRef.current;
  const initialClip = S.clip > OPEN_CLIP - 0.4 && formation !== 'dot' ? 1e5 : S.clip;
  return (
    <svg
      viewBox={MARK_VIEWBOX}
      aria-hidden="true"
      focusable="false"
      className={`block shrink-0 overflow-visible pointer-events-none ${className}`}
    >
      <defs>
        <clipPath id={clipId}>
          <circle ref={clipRef} cx={0} cy={0} r={initialClip} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {S.keys.map((k, i) => {
          const isLit = lit == null || (i + off) % N < lit;
          return (
            <path
              key={i}
              ref={(el) => {
                pathRefs.current[i] = el;
              }}
              d={keyPath(k.m)}
              transform={keyTransform(k.x, k.y, k.deg, k.s)}
              className={`fill-current transition-colors duration-(--dur-move) ease-(--ease-standard) ${isLit ? '' : 'text-neutral-300'}`}
            />
          );
        })}
      </g>
    </svg>
  );
};

export type { KeyMarkProps };
export default KeyMark;
