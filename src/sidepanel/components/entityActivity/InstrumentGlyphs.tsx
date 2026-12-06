/**
 * @module sidepanel/components/entityActivity/InstrumentGlyphs
 * @description How the Activity instrument draws what can be selected: one
 * glyph per stop (a mark, or a stack for a cluster), the rings that say a stop
 * is hovered, pointed at from the list, or selected, and the legend that names
 * every shape in words.
 *
 * @remarks
 * - "Several" is carried by shape (the lane's glyph drawn twice, offset) and by a count where
 *   there is room, never by colour alone.
 * - Rings differ by line (dashed for hover and pointed, solid for selected) as well as colour.
 *
 * @see docs/activity.md
 */
import React from 'react';
import {
  INSTRUMENT_MARK_H as MARK_H,
  type InstrumentMark,
  type MarkTone,
} from '../../activity/instrument';
import type { InstrumentStop } from '../../activity/instrumentStops';
import { INSTRUMENT_TONE_PAINT } from '../../theme/chartPalette';

/** One mark: a bar for a span, a dot for a moment, a tick for a failure, a diamond for a change. */
export const InstrumentMarkShape: React.FC<{
  mark: InstrumentMark;
  xOf: (at: number) => number;
  mid: number;
  /** Draw at this x instead of the mark's own (a stack's back layer). */
  dx?: number;
  dy?: number;
  outline?: boolean;
}> = ({ mark, xOf, mid, dx = 0, dy = 0, outline = false }) => {
  const fill = INSTRUMENT_TONE_PAINT[mark.tone];
  const stroke = outline ? { stroke: 'var(--color-white)', strokeWidth: 1 } : {};
  if (mark.kind === 'span') {
    return (
      <rect
        x={xOf(mark.from)}
        y={mid - MARK_H / 2 + 2}
        width={Math.max(2, xOf(mark.to) - xOf(mark.from))}
        height={MARK_H - 4}
        rx={2}
        fill={fill}
      />
    );
  }
  const x = xOf(mark.at) + dx;
  const y = mid + dy;
  if (mark.kind === 'tick') {
    return (
      <rect x={x - 1.5} y={y - MARK_H / 2} width={3} height={MARK_H} fill={fill} {...stroke} />
    );
  }
  if (mark.kind === 'change') {
    return (
      <rect
        x={x - 4}
        y={y - 4}
        width={8}
        height={8}
        transform={`rotate(45 ${x} ${y})`}
        fill={fill}
        {...stroke}
      />
    );
  }
  return <circle cx={x} cy={y} r={mark.strong ? 6 : 4} fill={fill} {...stroke} />;
};

/** Room a count numeral needs beside a stack, px. */
const NUMERAL_PX = 16;

/**
 * One stop's glyph. A single mark draws as itself. A cluster draws its newest
 * mark twice, offset 2px, with the back layer in the other tone present (so a
 * cluster mixing adds and removes shows both), and its count to the right when
 * the next glyph leaves room.
 */
export const InstrumentStopGlyph: React.FC<{
  stop: InstrumentStop;
  xOf: (at: number) => number;
  mid: number;
  /** Where the next stop on this lane starts, px; `null` for the last. */
  nextX0: number | null;
}> = ({ stop, xOf, mid, nextX0 }) => {
  const newest = stop.marks[stop.marks.length - 1];
  if (stop.marks.length === 1) return <InstrumentMarkShape mark={newest} xOf={xOf} mid={mid} />;
  const other = stop.marks.find((mark) => mark.tone !== newest.tone) ?? newest;
  const back: InstrumentMark = { ...newest, tone: other.tone };
  const room = nextX0 === null || nextX0 - stop.cx > NUMERAL_PX + 6;
  return (
    <g>
      <InstrumentMarkShape mark={back} xOf={xOf} mid={mid} dx={-2} dy={2} />
      <InstrumentMarkShape mark={newest} xOf={xOf} mid={mid} outline />
      {room && (
        <text
          x={stop.cx + 8}
          y={mid + 4}
          fontSize="11"
          fontWeight="600"
          fill="var(--color-neutral-900)"
          style={{ paintOrder: 'stroke', stroke: 'var(--color-white)', strokeWidth: 4 }}
        >
          {stop.itemIds.length > stop.marks.length
            ? stop.itemIds.length.toLocaleString()
            : stop.marks.length.toLocaleString()}
        </text>
      )}
    </g>
  );
};

/** What a ring around a stop says. */
export type StopRingKind = 'selected' | 'hovered' | 'pointed';

const RING: Record<StopRingKind, { stroke: string; width: number; dash?: string }> = {
  selected: { stroke: 'var(--color-primary)', width: 2 },
  hovered: { stroke: 'var(--color-neutral-700)', width: 1.5, dash: '3 2' },
  pointed: { stroke: 'var(--color-neutral-700)', width: 1.5, dash: '3 2' },
};

/** A ring round a stop's glyph, as wide as the glyph's extent. */
export const InstrumentStopRing: React.FC<{
  stop: InstrumentStop;
  mid: number;
  kind: StopRingKind;
}> = ({ stop, mid, kind }) => {
  const { stroke, width, dash } = RING[kind];
  const pad = 4;
  const left = stop.x0 - pad;
  const right = stop.x1 + pad;
  return (
    <rect
      x={left}
      y={mid - MARK_H / 2 - pad + 1}
      width={Math.max(right - left, 2 * (MARK_H / 2 + pad))}
      height={MARK_H + 2 * pad - 2}
      rx={MARK_H / 2 + pad}
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeDasharray={dash}
      className="transition-opacity duration-(--dur-instant) ease-(--ease-standard)"
    />
  );
};

/** One legend entry: a shape, its tone, and what it means in words. */
export interface LegendEntry {
  shape: 'span' | 'point' | 'strong-point' | 'tick' | 'change' | 'stack';
  tone: MarkTone;
  words: string;
}

/** One legend glyph, 12px. */
const LegendGlyph: React.FC<{ entry: LegendEntry }> = ({ entry }) => {
  const fill = INSTRUMENT_TONE_PAINT[entry.tone];
  switch (entry.shape) {
    case 'span':
      return <rect x={0} y={3} width={12} height={6} rx={2} fill={fill} />;
    case 'point':
      return <circle cx={6} cy={6} r={3.5} fill={fill} />;
    case 'strong-point':
      return <circle cx={6} cy={6} r={5} fill={fill} />;
    case 'tick':
      return <rect x={4.5} y={0} width={3} height={12} fill={fill} />;
    case 'change':
      return <rect x={3} y={3} width={6} height={6} transform="rotate(45 6 6)" fill={fill} />;
    case 'stack':
      return (
        <>
          <rect x={2} y={4} width={5} height={5} transform="rotate(45 4.5 6.5)" fill={fill} />
          <rect
            x={5}
            y={2}
            width={5}
            height={5}
            transform="rotate(45 7.5 4.5)"
            fill={fill}
            stroke="var(--color-white)"
          />
        </>
      );
  }
};

/** What the shapes and colours stand for, in words beside each glyph. */
export const InstrumentLegend: React.FC<{ entries: readonly LegendEntry[] }> = ({ entries }) => (
  <ul className="flex flex-wrap gap-x-(--sp-field) gap-y-(--sp-inline) text-xs text-neutral-600">
    {entries.map((entry) => (
      <li
        key={`${entry.shape}-${entry.tone}-${entry.words}`}
        className="inline-flex items-center gap-1"
      >
        <svg width={12} height={12} aria-hidden="true" className="shrink-0">
          <LegendGlyph entry={entry} />
        </svg>
        {entry.words}
      </li>
    ))}
  </ul>
);
