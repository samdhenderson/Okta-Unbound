/**
 * @module sidepanel/components/entityActivity/HistogramPlot
 * @description Timeline A's drawing: stacked bars, tier-1 diamonds, the unread hatch, the
 * now rule, the selection and the preview outline, the y labels and the axis. Purely drawn
 * and `aria-hidden`: the slider around it speaks the selection, and a table every bucket.
 *
 * @remarks
 * - Nothing animates, so reduced motion has nothing to turn off.
 * - A refused segment sits at the foot of its bar under a 1px gap, so it reads without
 *   colour. A bucket that touches the unread range has no count and draws no bar.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { GUTTER_PX, pxAtTime, type Histogram } from '../../activity/activityHistogram';
import type { TimeRange } from '../../activity/instrument';
import { INSTRUMENT_TONE_PAINT } from '../../theme/chartPalette';
import { AXIS_ROW_H, GLYPH_ROW_H, LABEL_MIN_PX, PLOT_H, SVG_H } from './histogramLayout';

/** Props for {@link HistogramPlot}. */
export interface HistogramPlotProps {
  histogram: Histogram;
  /** The chart's width, px. */
  width: number;
  /** A selection, snapped to the buckets. Bars outside it fade. */
  selected: TimeRange | null;
  /** The brush, hover or key cursor, outlined. */
  preview: TimeRange | null;
  /** The bucket a list row points at, outlined dashed. */
  pointed?: TimeRange | null;
  /** The id of the hatch pattern, unique per chart. */
  hatchId: string;
  /** The right edge is the moment now. */
  showNow: boolean;
  /** What to say over an empty, fully read plot; `null` when it holds events. */
  emptyText: string | null;
}

const BASE = GLYPH_ROW_H + PLOT_H;
const PRIMARY = INSTRUMENT_TONE_PAINT.primary;
const DANGER = INSTRUMENT_TONE_PAINT.danger;
const OTHER = INSTRUMENT_TONE_PAINT.neutral;

/** The chart's pixels. */
const HistogramPlot: React.FC<HistogramPlotProps> = ({
  histogram: h,
  width,
  selected,
  preview,
  pointed = null,
  hatchId,
  showNow,
  emptyText,
}) => {
  const xOf = (at: number) => GUTTER_PX + pxAtTime(h, at);
  const scale = h.max ?? 1;
  const unreadX0 = h.unread ? xOf(h.unread.from) : 0;
  const unreadW = h.unread ? xOf(h.unread.to) - unreadX0 : 0;
  const fades = (start: number, end: number) =>
    selected !== null && (end <= selected.from || start >= selected.to);

  const outline = (range: TimeRange | null, stroke: string, dash?: string) => {
    if (!range) return null;
    const x0 = xOf(range.from);
    return (
      <rect
        x={x0 - 0.5}
        y={GLYPH_ROW_H - 1}
        width={Math.max(2, xOf(range.to) - x0)}
        height={PLOT_H + 1}
        fill="none"
        stroke={stroke}
        strokeWidth={1.5}
        strokeDasharray={dash}
      />
    );
  };

  return (
    <svg width={width} height={SVG_H} aria-hidden="true" className="block">
      <defs>
        <pattern
          id={hatchId}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="6" height="6" fill="var(--color-neutral-50)" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-neutral-300)" strokeWidth="2" />
        </pattern>
      </defs>

      {/* The gutter holds four characters; a longer maximum is stated whole in the header. */}
      {h.max !== null && h.max.toLocaleString().length <= 4 && (
        <text
          x={GUTTER_PX - 4}
          y={GLYPH_ROW_H + 9}
          textAnchor="end"
          fontSize="11"
          fill="var(--color-neutral-600)"
        >
          {h.max.toLocaleString()}
        </text>
      )}
      <text
        x={GUTTER_PX - 4}
        y={BASE + 3}
        textAnchor="end"
        fontSize="11"
        fill="var(--color-neutral-600)"
      >
        0
      </text>
      <line
        x1={GUTTER_PX}
        x2={width}
        y1={GLYPH_ROW_H + PLOT_H / 2}
        y2={GLYPH_ROW_H + PLOT_H / 2}
        stroke="var(--color-neutral-300)"
        strokeDasharray="1 3"
      />
      <line
        x1={GUTTER_PX}
        x2={width}
        y1={BASE + 0.5}
        y2={BASE + 0.5}
        stroke="var(--color-neutral-300)"
      />

      {h.buckets.map((b) => {
        const x = xOf(b.start);
        const w = Math.max(1.5, xOf(b.end) - x - 1);
        const mid = x + w / 2;
        const opacity = fades(b.start, b.end) ? 0.3 : 1;
        const total = b.landed + b.refused + b.other;
        let bar: React.ReactNode = null;
        if (!b.partial && total > 0) {
          const full = Math.max(2, (total / scale) * PLOT_H);
          const seg = (n: number) => (n > 0 ? Math.max(2, (n / scale) * PLOT_H) : 0);
          const refusedH = Math.min(seg(b.refused), full);
          const otherH = Math.min(seg(b.other), full - refusedH);
          const gap = refusedH > 0 && full - refusedH > 0 ? 1 : 0;
          const landedH = Math.max(0, full - refusedH - otherH - gap);
          let y = BASE;
          const rect = (height: number, fill: string, key: string, skip = 0) => {
            y -= height + skip;
            return height > 0 ? (
              <rect key={key} x={x} y={y} width={w} height={height} fill={fill} />
            ) : null;
          };
          bar = (
            <>
              {rect(refusedH, DANGER, 'refused', 0)}
              {rect(otherH, OTHER, 'other', gap)}
              {rect(landedH, PRIMARY, 'landed')}
            </>
          );
        }
        return (
          <g key={b.start} opacity={opacity}>
            {bar}
            {b.tier1.length > 0 && (
              <path
                d={`M${mid} 1.5 L${mid + 3.5} 5 L${mid} 8.5 L${mid - 3.5} 5 Z`}
                fill={b.tier1Refused ? DANGER : 'var(--color-white)'}
                stroke={b.tier1Refused ? DANGER : 'var(--color-neutral-700)'}
                strokeWidth={1.25}
              />
            )}
          </g>
        );
      })}

      {h.unread && unreadW > 0 && (
        <g>
          <rect
            x={unreadX0}
            y={GLYPH_ROW_H}
            width={unreadW}
            height={PLOT_H}
            fill={`url(#${hatchId})`}
          />
          {unreadW >= LABEL_MIN_PX && (
            <text
              x={unreadX0 + unreadW / 2}
              y={GLYPH_ROW_H + PLOT_H / 2 + 4}
              textAnchor="middle"
              fontSize="11"
              fill="var(--color-neutral-700)"
              stroke="var(--color-neutral-50)"
              strokeWidth={3}
              paintOrder="stroke"
            >
              Not read
            </text>
          )}
        </g>
      )}

      {emptyText && (
        <text
          x={GUTTER_PX + h.plotPx / 2}
          y={GLYPH_ROW_H + PLOT_H / 2 + 4}
          textAnchor="middle"
          fontSize="12"
          fill="var(--color-neutral-600)"
        >
          {emptyText}
        </text>
      )}

      {h.ticks.map((tick) => {
        const x = xOf(tick.at);
        const labelPx = tick.label.length * 6.4;
        const anchor =
          x - labelPx / 2 < GUTTER_PX ? 'start' : x + labelPx / 2 > width ? 'end' : 'middle';
        return (
          <g key={tick.at}>
            <line x1={x} x2={x} y1={BASE} y2={BASE + 4} stroke="var(--color-neutral-400)" />
            {tick.labelled && (
              <text
                x={x}
                y={BASE + AXIS_ROW_H - 3}
                textAnchor={anchor}
                fontSize="11"
                fill="var(--color-neutral-600)"
              >
                {tick.label}
              </text>
            )}
          </g>
        );
      })}

      {showNow && (
        <line
          x1={xOf(h.span.to) - 0.5}
          x2={xOf(h.span.to) - 0.5}
          y1={GLYPH_ROW_H}
          y2={BASE}
          stroke="var(--color-neutral-700)"
        />
      )}

      {selected && (
        <rect
          x={xOf(selected.from) - 0.5}
          y={GLYPH_ROW_H - 1}
          width={Math.max(2, xOf(selected.to) - xOf(selected.from))}
          height={PLOT_H + 1}
          fill="var(--color-primary-highlight)"
          fillOpacity={0.35}
          stroke={PRIMARY}
          strokeWidth={1.5}
        />
      )}
      {outline(pointed, 'var(--color-neutral-700)', '3 3')}
      {outline(preview, 'var(--color-neutral-900)')}
    </svg>
  );
};

export default HistogramPlot;
