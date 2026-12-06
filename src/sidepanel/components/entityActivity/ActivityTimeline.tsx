/**
 * @module sidepanel/components/entityActivity/ActivityTimeline
 * @description The Activity timeline: the events read, counted per time bucket
 * in one lane per kind of actor (people, automation, Okta and rules), a rail
 * marking buckets that hold a failure, and a brush that narrows the list to a
 * window.
 *
 * @remarks
 * - Drawn at its real pixel width (a `ResizeObserver`), so bars and labels keep their size in
 *   a narrow panel.
 * - While another page exists, the part of the window older than the oldest event read is
 *   hatched and labelled *Not read*, never drawn as empty.
 * - Colour never carries meaning alone: every lane is labelled, and a screen reader gets a
 *   summary and a table of the buckets.
 * - Brush: drag across the plot, or focus it and use ←/→ (Shift extends); Escape clears.
 *
 * @see docs/activity.md
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatDate, formatDateShort } from '../../../shared/utils/dateFormat';
import type { ActivityItem } from '../../activity/activityItems';
import type { ActivityWindow } from '../../activity/activityWindow';
import { bucketize, type TimelineLane } from '../../activity/activityBuckets';
import { ACTOR_GROUP_LABELS } from '../../activity/activityFilters';
import { ACTIVITY_LANE_PAINT } from '../../theme/chartPalette';
import type { OlderEvents } from './ActivityFocus';
import ReadMorePress from './ReadMorePress';

/** Props for {@link ActivityTimeline}. */
export interface ActivityTimelineProps {
  items: readonly ActivityItem[];
  window: ActivityWindow;
  /** Before this the window was not read (epoch ms); `null` when it was read in full. */
  unreadBefore: number | null;
  brush: { from: number; to: number } | null;
  onBrush: (brush: { from: number; to: number } | null) => void;
  /** An event's time to mark: the row under the pointer. */
  marker: string | null;
  /** The pane's *Read 3 more pages*, offered while part of the window is unread. */
  older: OlderEvents;
}

const LABEL_W = 84;
const LANE_H = 16;
const LANE_GAP = 4;
const RAIL_H = 6;
const AXIS_H = 18;
const LANE_LABELS: Record<TimelineLane, string> = { ...ACTOR_GROUP_LABELS, other: 'Unclassified' };

/** The timeline. */
const ActivityTimeline: React.FC<ActivityTimelineProps> = ({
  items,
  window,
  unreadBefore: unread,
  brush,
  onBrush,
  marker,
  older,
}) => {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<{ anchor: number; at: number } | null>(null);
  // Unique per instance: a hidden pane's timeline can sit under a visible one.
  const hatchId = `activity-unread-${useId().replace(/:/g, '')}`;

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const buckets = useMemo(() => bucketize(items, window), [items, window]);
  const lanes = useMemo<TimelineLane[]>(() => {
    const base: TimelineLane[] = ['people', 'automation', 'okta'];
    return buckets.some((bucket) => bucket.counts.other > 0) ? [...base, 'other'] : base;
  }, [buckets]);
  // The real tallest bar: 0 when nothing is drawn, so the caption is withheld.
  const tallest = Math.max(
    0,
    ...buckets.flatMap((bucket) => lanes.map((lane) => bucket.counts[lane])),
  );
  const max = Math.max(1, tallest);
  const totals = lanes.map((lane) => buckets.reduce((sum, bucket) => sum + bucket.counts[lane], 0));
  const failures = buckets.reduce((sum, bucket) => sum + bucket.failures, 0);

  const plotW = Math.max(0, width - LABEL_W);
  const bw = buckets.length > 0 ? plotW / buckets.length : 0;
  const railY = lanes.length * (LANE_H + LANE_GAP);
  const height = railY + RAIL_H + AXIS_H;
  const since = Date.parse(window.since);
  const span = Date.parse(window.until) - since;
  const xOf = (t: number) => LABEL_W + ((t - since) / span) * plotW;
  const indexAt = (clientX: number) => {
    const left = box.current?.getBoundingClientRect().left ?? 0;
    const i = Math.floor((clientX - left - LABEL_W) / (bw || 1));
    return Math.max(0, Math.min(buckets.length - 1, i));
  };
  const brushOf = (a: number, b: number) => ({
    from: buckets[Math.min(a, b)].start,
    to: buckets[Math.max(a, b)].end - 1,
  });
  const shown = drag ? brushOf(drag.anchor, drag.at) : brush;
  const brushIndex = brush
    ? [
        buckets.findIndex((bucket) => bucket.end > brush.from),
        buckets.findIndex((bucket) => bucket.end > brush.to),
      ]
    : null;

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && brush) {
      event.preventDefault();
      onBrush(null);
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    const last = buckets.length - 1;
    const clamp = (i: number) => Math.max(0, Math.min(last, i));
    const [a, b] = brushIndex ?? [last, last];
    if (event.shiftKey) onBrush(brushOf(a, clamp(b + step)));
    else onBrush(brushOf(clamp(a + step), clamp(a + step)));
  };

  const markerAt = marker ? Date.parse(marker) : NaN;
  const summary =
    `${formatDateShort(window.since)} to ${formatDateShort(window.until)}. ` +
    lanes.map((lane, i) => `${LANE_LABELS[lane]} ${totals[i].toLocaleString()}`).join(', ') +
    ` events read. ${failures.toLocaleString()} failed.` +
    (unread !== null ? ` Not read before ${formatDateShort(unread)}.` : '');

  return (
    <div className="space-y-1 rounded-md border border-neutral-200 bg-white p-(--sp-row-x)">
      <div
        ref={box}
        role="group"
        tabIndex={0}
        aria-label={`Timeline. ${summary} Use the arrow keys to choose a window; Shift extends it; Escape clears it.`}
        className="relative touch-none rounded-sm focus-visible:outline-2 focus-visible:outline-primary"
        style={{ height }}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          if (buckets.length === 0) return;
          (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
          const i = indexAt(event.clientX);
          setDrag({ anchor: i, at: i });
        }}
        onPointerMove={(event) => drag && setDrag({ ...drag, at: indexAt(event.clientX) })}
        onPointerUp={() => {
          if (drag) onBrush(brushOf(drag.anchor, drag.at));
          setDrag(null);
        }}
        // An interrupted touch or a lost capture abandons the drag, never the brush.
        onPointerCancel={() => setDrag(null)}
        onLostPointerCapture={() => setDrag(null)}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true" className="absolute inset-0">
            <defs>
              <pattern
                id={hatchId}
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="6" height="6" fill="var(--color-neutral-50)" />
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="6"
                  stroke="var(--color-neutral-300)"
                  strokeWidth="2"
                />
              </pattern>
            </defs>
            {lanes.map((lane, li) => {
              const y = li * (LANE_H + LANE_GAP);
              return (
                <g key={lane}>
                  <text x={0} y={y + 12} fontSize="11" fill="var(--color-neutral-600)">
                    {LANE_LABELS[lane]}
                  </text>
                  <line
                    x1={LABEL_W}
                    x2={width}
                    y1={y + LANE_H}
                    y2={y + LANE_H}
                    stroke="var(--color-neutral-100)"
                  />
                  {buckets.map((bucket, bi) => {
                    const count = bucket.counts[lane];
                    if (count === 0) return null;
                    const h = Math.max(2, (count / max) * LANE_H);
                    return (
                      <rect
                        key={bi}
                        x={LABEL_W + bi * bw + 0.3}
                        y={y + LANE_H - h}
                        width={Math.max(1.2, bw - 0.6)}
                        height={h}
                        fill={ACTIVITY_LANE_PAINT[lane]}
                      />
                    );
                  })}
                </g>
              );
            })}
            <text x={0} y={railY + 6} fontSize="11" fill="var(--color-neutral-600)">
              Failures
            </text>
            {buckets.map((bucket, bi) =>
              bucket.failures > 0 ? (
                <rect
                  key={bi}
                  x={LABEL_W + bi * bw}
                  y={railY}
                  width={Math.max(2, bw)}
                  height={RAIL_H}
                  fill={ACTIVITY_LANE_PAINT.failure}
                />
              ) : null,
            )}
            {unread !== null && unread > since && (
              <>
                <rect
                  x={LABEL_W}
                  y={0}
                  width={xOf(unread) - LABEL_W}
                  height={railY + RAIL_H}
                  fill={`url(#${hatchId})`}
                />
                <text
                  x={(LABEL_W + xOf(unread)) / 2}
                  y={railY / 2 + 4}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="600"
                  fill="var(--color-neutral-700)"
                  style={{
                    paintOrder: 'stroke',
                    stroke: 'var(--color-neutral-50)',
                    strokeWidth: 4,
                  }}
                >
                  Not read
                </text>
              </>
            )}
            {shown && (
              <rect
                x={xOf(shown.from)}
                y={-1}
                width={Math.max(2, xOf(shown.to) - xOf(shown.from))}
                height={railY + RAIL_H + 2}
                fill="var(--color-primary-highlight)"
                fillOpacity={0.55}
                stroke="var(--color-primary)"
              />
            )}
            {Number.isFinite(markerAt) && (
              <rect
                x={xOf(markerAt) - 0.5}
                y={0}
                width={1}
                height={railY + RAIL_H}
                fill="var(--color-neutral-900)"
              />
            )}
            <text x={LABEL_W} y={height - 4} fontSize="11" fill="var(--color-neutral-600)">
              {formatDateShort(window.since)}
            </text>
            <text
              x={width}
              y={height - 4}
              fontSize="11"
              fill="var(--color-neutral-600)"
              textAnchor="end"
            >
              {formatDate(window.until)}
            </text>
          </svg>
        )}
      </div>
      <p className="text-xs text-neutral-600">
        {tallest > 0
          ? `Tallest bar: ${tallest.toLocaleString()} ${tallest === 1 ? 'event' : 'events'}. Drag across the chart to narrow the list.`
          : 'No event in this window.'}
      </p>
      {unread !== null && <ReadMorePress older={older} />}
      <div className="sr-only">
        <table>
          <caption>Events read per time bucket</caption>
          <thead>
            <tr>
              <th scope="col">From</th>
              {lanes.map((lane) => (
                <th key={lane} scope="col">
                  {LANE_LABELS[lane]}
                </th>
              ))}
              <th scope="col">Failures</th>
            </tr>
          </thead>
          <tbody>
            {buckets
              .filter((bucket) => lanes.some((lane) => bucket.counts[lane] > 0))
              .map((bucket) => {
                const iso = new Date(bucket.start).toISOString();
                return (
                  <tr key={bucket.start}>
                    <th scope="row">{formatDate(iso)}</th>
                    {lanes.map((lane) => (
                      <td key={lane}>{bucket.counts[lane]}</td>
                    ))}
                    <td>{bucket.failures}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ActivityTimeline;
