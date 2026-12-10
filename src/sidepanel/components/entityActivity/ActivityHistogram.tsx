/**
 * @module sidepanel/components/entityActivity/ActivityHistogram
 * @description Timeline A: events per bucket over the window, stacked landed and refused,
 * with tier-1 diamonds, the unread range hatched, a range you press, drag or key to select,
 * and a zoom that re-bins what was already read.
 *
 * @remarks
 * - The model (`activityHistogram`) does every sum; this draws it and routes input. The
 *   selection is the caller's Window filter: `range` in, `onRange` out, inclusive on both
 *   ends (`toFilterWindow`).
 * - One tab stop, `role="slider"`; its `aria-valuetext` is the readout, so a screen reader
 *   hears each move. Keys are not printed. A memoised table lists every bucket.
 * - A count that was not read is absent: a partial bucket has no bar and no number.
 * - Pressing a range that touches the unread part offers *Read 3 more pages*.
 * - Kind toggles come from the events given. Pass the events you want drawn; a kind already
 *   filtered out of them still appears, so it can be turned off.
 *
 * @see docs/activity.md
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ActivityWindow } from '../../activity/activityWindow';
import type { FacetSet, TimeWindowFilter } from '../../activity/activityFilterModel';
import {
  buildHistogram,
  GUTTER_PX,
  bucketIndexAt,
  canZoomIn,
  pxAtTime,
  rangeReadout,
  type HistogramItem,
} from '../../activity/activityHistogram';
import { ACTIVITY_KIND_LABELS, type ActivityKind } from '../../activity/activitySentences';
import { fromFilterWindow, toFilterWindow } from '../../activity/histogramKeys';
import { windowSpan, type TimeRange } from '../../activity/instrument';
import { INSTRUMENT_TONE_PAINT } from '../../theme/chartPalette';
import { Button, FilterPill, IconButton, LegendItem } from '../shared';
import Icon from '../shared/Icon';
import type { OlderEvents } from './ActivityFocus';
import HistogramPlot from './HistogramPlot';
import HistogramTable from './HistogramTable';
import { SVG_H } from './histogramLayout';
import { readoutText, spanCrumb, spanLabel, yLabel } from './histogramText';
import ReadMorePress from './ReadMorePress';
import { useHistogramInput } from './useHistogramInput';
import { useHistogramZoom } from './useHistogramZoom';

/** Props for {@link ActivityHistogram}. */
export interface ActivityHistogramProps {
  items: readonly HistogramItem[];
  window: ActivityWindow;
  /** `readFrom`: the oldest moment from which every event was read. `complete`: no older page. */
  read: { readFrom: number; complete: boolean };
  /** The Window filter now: the selection, inclusive on both ends. */
  range: TimeWindowFilter | null;
  onRange: (range: TimeWindowFilter | null) => void;
  kinds: FacetSet<ActivityKind>;
  /**
   * Kinds the bars are narrowed to, in memory. The kind pills still count every item, so the
   * other kinds stay on offer. Empty or omitted: every kind.
   */
  barKinds?: readonly ActivityKind[];
  onKind: (kind: ActivityKind) => void;
  refusedOnly: boolean;
  onRefused: () => void;
  onOpenItem: (id: string) => void;
  /** The time of the event a list row points at, or `null`. */
  pointedAt: number | null;
  older: OlderEvents;
}

/** The width before the first measure, px (a 480px panel less its inset). */
const UNMEASURED_W = 448;
/** The kind toggles shown before the rest fold behind `+N`. */
const KINDS_SHOWN = 3;

/** Timeline A. */
const ActivityHistogram: React.FC<ActivityHistogramProps> = ({
  items,
  window,
  read,
  range,
  onRange,
  kinds,
  barKinds,
  onKind,
  refusedOnly,
  onRefused,
  onOpenItem,
  pointedAt,
  older,
}) => {
  const uid = useId();
  const keysId = `${uid}-keys`;
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(UNMEASURED_W);
  const [allKinds, setAllKinds] = useState(false);

  useEffect(() => {
    const element = wrap.current;
    // Where nothing can be measured (jsdom), the chart keeps its first width.
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry.contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const zoomState = useHistogramZoom(`${window.since}|${window.until}`);
  const { readFrom, complete } = read;
  const narrowed = barKinds && barKinds.length > 0;
  const barItems = useMemo(
    () => (narrowed ? items.filter((item) => barKinds.includes(item.kind)) : items),
    [items, barKinds, narrowed],
  );
  const h = useMemo(
    () => buildHistogram(barItems, window, width, { readFrom, complete }, zoomState.zoom),
    // The window's two bounds identify it; the object may be new each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [barItems, window.since, window.until, width, readFrom, complete, zoomState.zoom],
  );
  // The pills count every kind, whatever the bars show.
  const allKindTotals = useMemo(
    () =>
      narrowed
        ? buildHistogram(items, window, width, { readFrom, complete }, zoomState.zoom).kinds
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [narrowed, items, window.since, window.until, width, readFrom, complete, zoomState.zoom],
  );
  const pillKinds = allKindTotals ?? h.kinds;

  const selected = useMemo(() => fromFilterWindow(h, range), [h, range]);
  const input = useHistogramInput({
    histogram: h,
    selected,
    box,
    onSelect: (next) => onRange(next ? toFilterWindow(h, next) : null),
    onOpenItem,
    onZoomIn: zoomState.zoomIn,
    onZoomOut: zoomState.zoomOut,
    onZoomReset: zoomState.reset,
    zoomDepth: zoomState.depth,
  });

  const focus = input.preview ?? selected;
  const focusRead = focus ? rangeReadout(h, focus) : null;
  const pointed = useMemo<TimeRange | null>(() => {
    if (pointedAt === null || pointedAt < h.span.from || pointedAt > h.span.to) return null;
    const b = h.buckets[bucketIndexAt(h, pointedAt)];
    return b ? { from: b.start, to: b.end } : null;
  }, [h, pointedAt]);

  const empty = h.complete && h.eventsRead === 0;
  const spanMs = h.span.to - h.span.from;
  const upper = zoomState.parent ?? {
    from: windowSpan(window).since,
    to: windowSpan(window).until,
  };
  const parentMs = upper.to - upper.from;
  const valueText = focusRead
    ? readoutText(focusRead, h.step, true) + (!input.preview && selected ? ', selected' : '')
    : empty
      ? `None in ${spanLabel(spanMs)}`
      : `${h.eventsRead.toLocaleString()} events read`;
  const now = h.buckets.length - 1;
  const valueNow = focus ? bucketIndexAt(h, focus.to - 1) : Math.max(0, now);

  const canZoom = selected !== null && canZoomIn(h, selected);
  const touchesUnread = selected !== null && rangeReadout(h, selected).partial;

  const toggles = useMemo(() => {
    const listed = pillKinds.map((k) => ({ kind: k.kind, total: k.total }));
    for (const kind of kinds.include) {
      if (!listed.some((k) => k.kind === kind)) listed.push({ kind, total: null });
    }
    return listed;
  }, [pillKinds, kinds.include]);
  const shown = allKinds ? toggles : toggles.slice(0, KINDS_SHOWN);
  const hidden = toggles.length - KINDS_SHOWN;

  const zoomLeft = selected
    ? Math.max(0, Math.min(width - 24, GUTTER_PX + pxAtTime(h, selected.to) - 24))
    : 0;

  return (
    <div ref={wrap} className="w-full">
      <div className="flex min-h-6 items-center justify-between gap-(--sp-inline) text-xs text-neutral-700">
        <div className="flex min-w-0 items-center gap-1">
          {zoomState.depth > 0 && (
            <Button
              variant="ghost"
              size="xs"
              icon="chevron-left"
              onClick={zoomState.zoomOut}
              ariaLabel={`Zoom out to ${spanLabel(parentMs)}`}
            >
              {spanCrumb(parentMs)}
            </Button>
          )}
          <span className="truncate tabular-nums" data-testid="histogram-readout">
            {input.preview && focusRead ? readoutText(focusRead, h.step) : yLabel(h)}
          </span>
        </div>
        <LegendItem
          label="Refused"
          swatch={INSTRUMENT_TONE_PAINT.danger}
          trailing={h.refusedTotal === null ? undefined : h.refusedTotal.toLocaleString()}
          pressed={refusedOnly}
          onToggle={onRefused}
        />
      </div>

      <p id={keysId} className="sr-only">
        Left and right move by bucket, Shift extends, Page keys jump, Enter selects, Plus zooms in,
        Minus zooms out, 0 resets, T finds the next notable event, Escape clears.
      </p>
      <div className="relative">
        <div
          ref={box}
          role="slider"
          tabIndex={0}
          aria-label="Events over time"
          aria-roledescription="timeline"
          aria-describedby={keysId}
          aria-valuemin={0}
          aria-valuemax={Math.max(0, now)}
          aria-valuenow={valueNow}
          aria-valuetext={valueText}
          className="cursor-crosshair touch-pan-y rounded-sm select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          style={{ height: SVG_H }}
          {...input.handlers}
        >
          <HistogramPlot
            histogram={h}
            width={width}
            selected={selected}
            preview={input.preview}
            pointed={pointed}
            hatchId={`${uid}-hatch`}
            showNow={h.span.to >= windowSpan(window).until}
            emptyText={empty ? `None in ${spanLabel(spanMs)}` : null}
          />
        </div>
        {canZoom && (
          <div className="absolute top-3" style={{ left: zoomLeft }}>
            <IconButton
              label="Zoom to selection"
              size="sm"
              variant="subtle"
              onClick={() => selected && zoomState.zoomIn(selected)}
            >
              <Icon type="search" size="sm" />
            </IconButton>
          </div>
        )}
      </div>

      {touchesUnread && (
        <div className="mt-1">
          <ReadMorePress older={older} />
        </div>
      )}

      {toggles.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1" role="group" aria-label="Kinds">
          {shown.map(({ kind, total }) => (
            <FilterPill
              key={kind}
              active={kinds.include.includes(kind)}
              onClick={() => onKind(kind)}
            >
              {ACTIVITY_KIND_LABELS[kind]}
              {total === null ? '' : ` ${total.toLocaleString()}`}
            </FilterPill>
          ))}
          {hidden > 0 && (
            <Button
              variant="ghost"
              size="xs"
              expanded={allKinds}
              ariaLabel={allKinds ? 'Show fewer kinds' : `Show ${hidden} more kinds`}
              onClick={() => setAllKinds((open) => !open)}
            >
              {allKinds ? 'Fewer' : `+${hidden}`}
            </Button>
          )}
        </div>
      )}
      <HistogramTable histogram={h} />
    </div>
  );
};

export default ActivityHistogram;
