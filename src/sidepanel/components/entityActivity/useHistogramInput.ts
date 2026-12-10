/**
 * @module sidepanel/components/entityActivity/useHistogramInput
 * @description What the pointer and the keyboard do on Timeline A: they preview a range, and
 * commit or clear a selection. The selection itself belongs to the caller.
 *
 * @remarks
 * - **Hover** (a mouse) previews the bucket under it. **Press** (under 4px) selects the
 *   bucket, or clears when it falls inside the selection. **Drag** brushes live and selects
 *   on release, snapped to bucket edges. A press on a tier-1 diamond opens its event.
 * - **A drag the browser takes back** (a touch that turns into a scroll fires
 *   `pointercancel`) commits nothing. Pointer capture is guarded: a synthetic pointer has
 *   none to take.
 * - **Keys** move a preview with the model's `stepSelection`; Enter and Space commit it. On
 *   a one-event bucket, Enter opens the event. Escape clears the selection, then zooms out.
 *
 * @see docs/activity.md
 */
import { useRef, useState, type HTMLAttributes, type KeyboardEvent, type RefObject } from 'react';
import {
  GUTTER_PX,
  bucketIndexAt,
  canZoomIn,
  rangeFromPx,
  snapRange,
  stepSelection,
  timeAtPx,
  type Histogram,
} from '../../activity/activityHistogram';
import { histogramKeyAction, nextTier1Index } from '../../activity/histogramKeys';
import type { TimeRange } from '../../activity/instrument';
import { DIAMOND_HIT_PX, DRAG_SLOP_PX, GLYPH_ROW_H } from './histogramLayout';

/** What the hook needs from the chart. */
export interface HistogramInputOptions {
  histogram: Histogram;
  /** The committed selection, snapped to this histogram's buckets. */
  selected: TimeRange | null;
  /** The element the pointer's x is measured from (the plot's left edge is the gutter). */
  box: RefObject<HTMLElement | null>;
  /** A range was committed (end exclusive), or the selection was cleared. */
  onSelect: (range: TimeRange | null) => void;
  /** An event was asked for: a one-event bucket, or a tier-1 diamond. */
  onOpenItem: (id: string) => void;
  onZoomIn: (range: TimeRange) => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  /** Levels zoomed in now. */
  zoomDepth: number;
}

/** What the hook hands the chart. */
export interface HistogramInput {
  /** The range to outline and read out: the brush, else the hover, else the key cursor. */
  preview: TimeRange | null;
  /** A drag is brushing. */
  brushing: boolean;
  handlers: Pick<
    HTMLAttributes<HTMLElement>,
    | 'onPointerDown'
    | 'onPointerMove'
    | 'onPointerUp'
    | 'onPointerCancel'
    | 'onPointerLeave'
    | 'onLostPointerCapture'
    | 'onKeyDown'
    | 'onBlur'
    | 'onDoubleClick'
  >;
}

/**
 * The tier-1 event under a point of the glyph row, within the diamond's reach.
 *
 * @param h - The histogram.
 * @param x - Px from the plot's left edge.
 * @param y - Px from the chart's top.
 */
export function diamondAt(h: Histogram, x: number, y: number): string | null {
  if (y < 0 || y > GLYPH_ROW_H + 2) return null;
  const length = h.span.to - h.span.from;
  if (length <= 0) return null;
  let best: { id: string; dist: number } | null = null;
  for (const bucket of h.buckets) {
    if (bucket.tier1.length === 0) continue;
    const mid = (((bucket.start + bucket.end) / 2 - h.span.from) / length) * h.plotPx;
    const dist = Math.abs(x - mid);
    if (dist <= DIAMOND_HIT_PX / 2 && (!best || dist < best.dist)) {
      best = { id: bucket.tier1[0], dist };
    }
  }
  return best?.id ?? null;
}

const sameRange = (a: TimeRange | null, b: TimeRange | null) =>
  a === b || (a !== null && b !== null && a.from === b.from && a.to === b.to);

/** The chart's input. */
export function useHistogramInput({
  histogram: h,
  selected,
  box,
  onSelect,
  onOpenItem,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  zoomDepth,
}: HistogramInputOptions): HistogramInput {
  // A selection from outside, or a new binning, ends a key preview: the cursor carries the
  // key it was set under and reads as none under any other.
  const selectedKey = selected ? `${selected.from}-${selected.to}` : '';
  const key = `${selectedKey}|${h.span.from}-${h.span.to}-${h.step}`;
  const [cursorState, setCursorState] = useState<{ key: string; range: TimeRange | null }>({
    key,
    range: null,
  });
  const cursor = cursorState.key === key ? cursorState.range : null;
  const setCursor = (range: TimeRange | null) => setCursorState({ key, range });
  const [hover, setHover] = useState<TimeRange | null>(null);
  const [brush, setBrush] = useState<TimeRange | null>(null);
  const drag = useRef<{ x0: number; moved: boolean; diamond: string | null } | null>(null);

  const locate = (event: { clientX: number; clientY: number }) => {
    const rect = box.current?.getBoundingClientRect();
    return {
      x: event.clientX - (rect?.left ?? 0) - GUTTER_PX,
      y: event.clientY - (rect?.top ?? 0),
    };
  };
  const bucketAt = (x: number) => {
    const at = timeAtPx(h, x);
    return snapRange(h, at, at);
  };
  const cancel = () => {
    if (!drag.current) return;
    drag.current = null;
    setBrush(null);
    setHover(null);
  };
  const commit = (range: TimeRange | null) => {
    setCursor(null);
    onSelect(range);
  };

  const onKey = (event: KeyboardEvent) => {
    const action = histogramKeyAction(event);
    if (!action) return;
    const base = cursor ?? selected;
    const handled = () => event.preventDefault();
    switch (action.kind) {
      case 'move':
      case 'extend':
      case 'page':
      case 'home':
      case 'end':
        handled();
        setCursor(stepSelection(h, base, action));
        return;
      case 'tier1': {
        const index = nextTier1Index(h, base ? bucketIndexAt(h, base.to - 1) : -1);
        if (index === null) return;
        handled();
        setCursor({ from: h.buckets[index].start, to: h.buckets[index].end });
        return;
      }
      case 'commit': {
        handled();
        if (h.buckets.length === 0) return;
        const target = base ?? stepSelection(h, null, { kind: 'move', by: 1 });
        const only = bucketIndexAt(h, target.from) === bucketIndexAt(h, target.to - 1);
        const items = h.buckets[bucketIndexAt(h, target.from)].itemIds;
        if (event.key === 'Enter' && only && items.length === 1) onOpenItem(items[0]);
        else commit(sameRange(selected, target) ? null : target);
        return;
      }
      case 'zoomIn': {
        const target = base;
        if (!target || !canZoomIn(h, target)) return;
        handled();
        onZoomIn(target);
        return;
      }
      case 'zoomOut':
        handled();
        if (zoomDepth > 0) onZoomOut();
        return;
      case 'reset':
        handled();
        onZoomReset();
        commit(null);
        return;
      case 'clear':
        if (selected) {
          handled();
          commit(null);
        } else if (cursor) {
          handled();
          setCursor(null);
        } else if (zoomDepth > 0) {
          handled();
          onZoomOut();
        }
        return;
    }
  };

  return {
    preview: brush ?? hover ?? cursor,
    brushing: brush !== null,
    handlers: {
      onKeyDown: onKey,
      onBlur: () => setCursor(null),
      onPointerDown: (event) => {
        if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0))
          return;
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId);
        } catch {
          // A synthetic pointer (a test, assistive tech) has nothing to capture.
        }
        const { x, y } = locate(event);
        drag.current = { x0: x, moved: false, diamond: diamondAt(h, x, y) };
        setCursor(null);
      },
      onPointerMove: (event) => {
        const { x } = locate(event);
        const active = drag.current;
        if (active) {
          if (!active.moved && Math.abs(x - active.x0) < DRAG_SLOP_PX) return;
          active.moved = true;
          setBrush(rangeFromPx(h, active.x0, x));
          return;
        }
        if (event.pointerType === 'mouse') setHover(bucketAt(x));
      },
      onPointerUp: (event) => {
        const active = drag.current;
        drag.current = null;
        setBrush(null);
        if (!active) return;
        const { x } = locate(event);
        if (active.moved) {
          commit(rangeFromPx(h, active.x0, x));
        } else if (active.diamond) {
          onOpenItem(active.diamond);
        } else {
          const bucket = bucketAt(x);
          const inside = selected && bucket.from >= selected.from && bucket.to <= selected.to;
          commit(inside ? null : bucket);
        }
      },
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
      onPointerLeave: () => {
        if (!drag.current) setHover(null);
      },
      onDoubleClick: (event) => {
        const { x } = locate(event);
        const bucket = bucketAt(x);
        if (!canZoomIn(h, bucket)) return;
        commit(bucket);
        onZoomIn(bucket);
      },
    },
  };
}
