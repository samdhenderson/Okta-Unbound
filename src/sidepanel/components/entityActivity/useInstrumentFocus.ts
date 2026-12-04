/**
 * @module sidepanel/components/entityActivity/useInstrumentFocus
 * @description The instrument's half of {@link module:sidepanel/components/entityActivity/ActivityFocus}:
 * it states what it drew and what it has selected, answers a row's ask to be
 * selected with the stop that holds it, and finds the stops a pointed row holds.
 *
 * Outside a pane there is no focus and every part of this is inert.
 */
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import type { InstrumentLane } from '../../activity/instrument';
import { stopHoldingItem, type InstrumentStop } from '../../activity/instrumentStops';
import { useActivityFocus } from './ActivityFocus';

/** What the hook needs. */
export interface InstrumentFocusOptions {
  lanes: readonly InstrumentLane[];
  stops: readonly InstrumentStop[];
  /** The selection as one stop, or `null`. */
  current: InstrumentStop | null;
  onSelect: (stop: InstrumentStop) => void;
  plot: RefObject<HTMLElement | null>;
}

/**
 * Wire the instrument to its pane's focus.
 *
 * @param options - See {@link InstrumentFocusOptions}.
 * @returns The stops a row under the pointer or focus holds.
 */
export function useInstrumentFocus({
  lanes,
  stops,
  current,
  onSelect,
  plot,
}: InstrumentFocusOptions): InstrumentStop[] {
  const focus = useActivityFocus();
  const publishSelected = focus?.publishSelected;
  const publishDrawn = focus?.publishDrawn;
  const registerPlot = focus?.registerPlot;

  const drawnKey = useMemo(
    () => lanes.flatMap((lane) => lane.marks.flatMap((mark) => mark.itemIds)).join(','),
    [lanes],
  );
  useEffect(() => {
    publishDrawn?.(drawnKey ? drawnKey.split(',') : []);
  }, [drawnKey, publishDrawn]);

  const selectedKey = current?.itemIds.join(',') ?? '';
  useEffect(() => {
    publishSelected?.(selectedKey ? selectedKey.split(',') : []);
  }, [selectedKey, publishSelected]);

  useEffect(() => {
    registerPlot?.(plot.current);
    return () => registerPlot?.(null);
  }, [plot, registerPlot]);

  // A row's ask, answered once: the newest stop holding any of its events.
  const answered = useRef(focus?.request?.seq ?? 0);
  const request = focus?.request ?? null;
  useEffect(() => {
    // The seq guard makes a re-run (new stops, a new handler) answer nothing twice.
    if (!request || request.seq === answered.current) return;
    answered.current = request.seq;
    const stop = stopHoldingItem(stops, request.itemIds);
    if (stop) onSelect(stop);
  }, [request, stops, onSelect]);

  const pointed = focus?.pointed ?? null;
  return useMemo(() => {
    if (!pointed || pointed.length === 0) return [];
    const wanted = new Set(pointed);
    return stops.filter((stop) => stop.itemIds.some((id) => wanted.has(id)));
  }, [pointed, stops]);
}
