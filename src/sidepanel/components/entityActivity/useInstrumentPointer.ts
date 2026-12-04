/**
 * @module sidepanel/components/entityActivity/useInstrumentPointer
 * @description What the pointer does on the Activity instrument's plot.
 *
 * - **Hover** (a mouse): the stop under it, or the time under it, for the peek
 *   line. The playhead does not move and nothing is read.
 * - **Press and drag**: the playhead follows the pointer, snapping to a stop
 *   within reach (magnetic) and to five minutes elsewhere. Moment lists follow
 *   it live; the selection commits only on release — the stop under the
 *   release, or none — so the list below does not churn.
 * - **A drag the browser takes back** (a touch that turns into a scroll fires
 *   `pointercancel`; a capture lost to another element fires
 *   `lostpointercapture`) commits nothing: the playhead returns to the
 *   selection's and the hover clears, so the slider's value never freezes on
 *   a scrub the reader abandoned.
 * - Only the primary button presses: a right click opens the context menu and
 *   a second finger is not a second scrub.
 * - A touch's vertical drag still scrolls the panel (`touch-pan-y` on the plot),
 *   and the wheel is never captured.
 *
 * The reach is 12px past a glyph for a mouse and 20px for a finger or a pen
 * (`INSTRUMENT_HIT_PX`), measured by `hitStop` in the lane under the pointer.
 */
import { useRef, useState, type HTMLAttributes, type PointerEvent, type RefObject } from 'react';
import {
  hitStop,
  type InstrumentStop,
  type PointerPrecision,
} from '../../activity/instrumentStops';

/** What the hook needs from the instrument. */
export interface InstrumentPointerOptions {
  stops: readonly InstrumentStop[];
  laneCount: number;
  /** The plot's time at a client x, snapped to five minutes and clamped. */
  timeAt: (clientX: number) => number;
  /** The plot's box, for turning a client point into plot coordinates. */
  box: RefObject<HTMLElement | null>;
  /** Move the playhead without selecting (live, while dragging). */
  onScrub: (at: number) => void;
  /** Commit a release: the stop under it, or `null` with the time it fell at. */
  onCommit: (stop: InstrumentStop | null, at: number) => void;
  /** A drag ended without a release: drop the scrub, commit nothing. */
  onCancel: () => void;
}

/** What the hook hands the plot. */
export interface InstrumentPointer {
  /** The stop under a hovering mouse, or under a drag. */
  hovered: InstrumentStop | null;
  /** The time under a hovering mouse in empty plot, for the peek line. */
  hoverAt: number | null;
  /** Pointer handlers for the plot element. */
  handlers: Pick<
    HTMLAttributes<HTMLElement>,
    | 'onPointerDown'
    | 'onPointerMove'
    | 'onPointerUp'
    | 'onPointerCancel'
    | 'onPointerLeave'
    | 'onLostPointerCapture'
  >;
}

/** A finger or a pen gets the wider reach. */
const precisionOf = (pointerType: string): PointerPrecision =>
  pointerType === 'touch' || pointerType === 'pen' ? 'coarse' : 'fine';

/**
 * The plot's pointer behaviour.
 *
 * @param options - See {@link InstrumentPointerOptions}.
 */
export function useInstrumentPointer({
  stops,
  laneCount,
  timeAt,
  box,
  onScrub,
  onCommit,
  onCancel,
}: InstrumentPointerOptions): InstrumentPointer {
  const [hovered, setHovered] = useState<InstrumentStop | null>(null);
  const [hoverAt, setHoverAt] = useState<number | null>(null);
  const drag = useRef<{ stop: InstrumentStop | null; at: number } | null>(null);

  const locate = (event: PointerEvent) => {
    const rect = box.current?.getBoundingClientRect();
    const x = event.clientX - (rect?.left ?? 0);
    const y = event.clientY - (rect?.top ?? 0);
    const stop = hitStop(stops, x, y, laneCount, precisionOf(event.pointerType));
    return { stop, at: stop ? stop.at : timeAt(event.clientX) };
  };

  const end = () => {
    drag.current = null;
  };
  // The browser took the drag back: nothing is committed and nothing stays hovered.
  const cancel = () => {
    if (!drag.current) return;
    end();
    setHovered(null);
    setHoverAt(null);
    onCancel();
  };

  return {
    hovered,
    hoverAt,
    handlers: {
      onPointerDown: (event) => {
        if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0))
          return;
        try {
          (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
        } catch {
          // A synthetic pointer (a test, assistive tech) has nothing to capture.
        }
        const found = locate(event);
        drag.current = found;
        setHovered(found.stop);
        onScrub(found.at);
      },
      onPointerMove: (event) => {
        const found = locate(event);
        if (drag.current) {
          drag.current = found;
          setHovered(found.stop);
          onScrub(found.at);
          return;
        }
        // Hover belongs to a mouse; a finger has nothing to hover with.
        if (event.pointerType !== 'mouse') return;
        setHovered(found.stop);
        setHoverAt(found.stop ? null : found.at);
      },
      onPointerUp: () => {
        const released = drag.current;
        end();
        if (released) onCommit(released.stop, released.at);
      },
      onPointerCancel: cancel,
      // After a release the drag is already over, so this cancels only a drag
      // whose capture was taken away mid-way.
      onLostPointerCapture: cancel,
      onPointerLeave: () => {
        if (drag.current) return;
        setHovered(null);
        setHoverAt(null);
      },
    },
  };
}
