/**
 * @module sidepanel/components/entityActivity/ActivityInstrument
 * @description The picture at the top of an Activity view: lanes of facts on
 * one clock, a **selection** that answers "what happened here", and a
 * **playhead** that answers "what was true then".
 *
 * @remarks
 * - What can be selected is a **stop**: a glyph as drawn, one mark or a cluster of marks too
 *   close to tell apart (`instrumentStops`). A press selects the stop under it (12px of reach
 *   by mouse, 20px by touch, in the lane under the pointer) and puts the playhead on its
 *   newest mark.
 * - A press in empty plot moves the playhead (snapped to five minutes) and clears the
 *   selection. The selected stop reads in full under the plot ({@link StopReadout}).
 * - The plot is one slider and one tab stop: ←/→ go stop to stop, Shift+←/→ an hour, Page
 *   Up/Down a day, Home/End the ends, Enter into the selected stop, Escape clears it. A peek
 *   line names what the pointer is over, or the selection; it is not a live region, so
 *   hovering announces nothing.
 * - Inside a pane, the selection is the pane's (`ActivityFocus`): the list marks the rows it
 *   holds, a row under the pointer rings its stop, and a row pressed in the list is selected
 *   here.
 * - Drawn at its real pixel width (a `ResizeObserver`). Each lane hatches what was not read
 *   for it and labels it *Not read*.
 * - Colour never carries meaning alone: every mark's label states it, the slider's value
 *   names the selection, a legend names the shapes in words, and a screen reader gets a table
 *   of every mark.
 *
 * @see docs/activity.md
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ActivityWindow } from '../../activity/activityReadPlan';
import {
  INSTRUMENT_AXIS_H as AXIS_H,
  INSTRUMENT_LANE_H as LANE_H,
  INSTRUMENT_PAD_X as PAD_X,
  instrumentTicks,
  instrumentWhen as when,
  snap,
  windowSpan,
  type InstrumentJump,
  type InstrumentLane,
} from '../../activity/instrument';
import {
  instrumentStops,
  markRefStop,
  resolveSelection,
  selectionValueText,
  stopLabel,
  type InstrumentSelection,
  type InstrumentStop,
} from '../../activity/instrumentStops';
import { instrumentKeyAction } from '../../activity/instrumentKeys';
import { InstrumentJumps, InstrumentTable } from './InstrumentParts';
import { InstrumentLegend, type LegendEntry } from './InstrumentGlyphs';
import InstrumentPlot, { type PlotRing } from './InstrumentPlot';
import StopReadout from './StopReadout';
import { STICKY_SCROLL_MARGIN } from './ActivityFocus';
import { useInstrumentPointer } from './useInstrumentPointer';
import { useInstrumentFocus } from './useInstrumentFocus';

/** Props for {@link ActivityInstrument}. */
export interface ActivityInstrumentProps {
  /** What the picture shows, e.g. "Alex Rivera's devices". */
  title: string;
  window: ActivityWindow;
  lanes: readonly InstrumentLane[];
  /** The playhead, epoch ms. */
  at: number;
  /** The selected stop, by its anchor mark; `null` in free time. */
  selected: InstrumentSelection | null;
  /** Move the playhead to a free time, clearing the selection. */
  onAtChange: (at: number) => void;
  /** Select a stop: the picture holds it and puts the playhead on `stop.at`. */
  onSelect: (stop: InstrumentStop) => void;
  /** Named moments to jump to; each selects its stop where it lands on one. */
  jumps?: readonly InstrumentJump[];
  /**
   * Before this time nothing was read (epoch ms); `null` when the window was
   * read whole. A lane with its own `unread` ranges keeps those instead.
   */
  unreadBefore?: number | null;
  /** What each shape and colour stands for here, in words. */
  legend?: readonly LegendEntry[];
  /** The view's own row for a stop whose facts the list does not hold. */
  describeStop?: (stop: InstrumentStop) => React.ReactNode;
  /** What the view adds under a selected stop: the apps a group grants today. */
  stopContext?: (stop: InstrumentStop) => React.ReactNode;
  /** What was true at the playhead, following it live (the history lists). */
  moment?: (stop: InstrumentStop | null, at: number) => React.ReactNode;
  /** One line at the foot: what the picture cost, or what it is built from. */
  footnote?: React.ReactNode;
}

const KEYS_HINT =
  '←/→ go stop to stop, Shift+←/→ an hour, Page Up/Down a day, Home/End the ends. Enter opens the selected change; Escape clears it.';

/** Width the stops are clustered at before the plot has been measured (jsdom), px. */
const UNMEASURED_W = 320;

/** The instrument. */
const ActivityInstrument: React.FC<ActivityInstrumentProps> = ({
  title,
  window,
  lanes,
  at,
  selected,
  onAtChange,
  onSelect,
  jumps = [],
  unreadBefore = null,
  legend = [],
  describeStop,
  stopContext,
  moment,
  footnote,
}) => {
  const box = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const uid = useId().replace(/:/g, '');
  const hatchId = `instrument-unread-${uid}`;

  useEffect(() => {
    const element = box.current;
    // Where nothing can be measured (jsdom), the instrument keeps its first width.
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { since, until } = windowSpan(window);
  const span = Math.max(1, until - since);
  const ticks = useMemo(() => instrumentTicks(window), [window]);
  const height = AXIS_H + lanes.length * LANE_H;
  const plotW = Math.max(1, (width || UNMEASURED_W) - 2 * PAD_X);
  const xOf = (t: number) => PAD_X + ((t - since) / span) * plotW;
  const stops = useMemo(
    () => instrumentStops(lanes, (t) => PAD_X + ((t - since) / span) * plotW),
    [lanes, since, span, plotW],
  );
  const resolved = resolveSelection(stops, selected);
  const { run, current } = resolved;
  const selectedKeys = run.map((stop) => stop.key);
  const playhead = scrub ?? at;
  const timeAt = (clientX: number) => {
    const left = box.current?.getBoundingClientRect().left ?? 0;
    return snap(window, since + ((clientX - left - PAD_X) / plotW) * span);
  };
  const commit = (stop: InstrumentStop | null, next: number) =>
    stop ? onSelect(stop) : onAtChange(next);

  const pointedStops = useInstrumentFocus({ lanes, stops, current, onSelect, plot: box });
  const pointer = useInstrumentPointer({
    stops,
    laneCount: lanes.length,
    timeAt,
    box,
    onScrub: setScrub,
    onCommit: (stop, next) => {
      setScrub(null);
      commit(stop, next);
    },
    onCancel: () => setScrub(null),
  });

  const onKeyDown = (event: React.KeyboardEvent) => {
    const action = instrumentKeyAction(
      event.key,
      { shift: event.shiftKey, other: event.altKey || event.metaKey || event.ctrlKey },
      { stops, selected: selectedKeys, at, since, until },
    );
    if (!action) return;
    event.preventDefault();
    if (action.kind === 'select') onSelect(action.stop);
    else if (action.kind === 'free') onAtChange(action.at);
    else if (action.kind === 'clear') onAtChange(at);
    else if (action.kind === 'enter') {
      // Into the readout: its first row's disclosure, else its first control,
      // else the readout itself, which then reads as one region.
      const target =
        readout.current?.querySelector<HTMLElement>('button[aria-expanded]') ??
        readout.current?.querySelector<HTMLElement>('button, a') ??
        readout.current;
      target?.focus();
    }
  };

  const jump = (target: InstrumentJump) => {
    if (target.onJump) return target.onJump();
    const ahead = target.before ? markRefStop(stops, target.before) : null;
    if (ahead) return onAtChange(Math.max(since, ahead.from - 60_000));
    const stop =
      (target.select ? markRefStop(stops, target.select) : null) ??
      stops.find((candidate) => candidate.at === target.at) ??
      null;
    commit(stop, target.at);
  };

  const valueText = selectionValueText(playhead, resolved, stops, lanes);
  const peek = pointer.hovered
    ? stopLabel(pointer.hovered, lanes)
    : pointer.hoverAt !== null
      ? when(pointer.hoverAt)
      : current
        ? stopLabel(current, lanes)
        : when(playhead);
  const defaultUnread =
    unreadBefore !== null && unreadBefore > since ? [{ from: since, to: unreadBefore }] : [];
  const rings: PlotRing[] = [
    ...pointedStops.map((stop) => ({ stop, kind: 'pointed' as const })),
    ...(pointer.hovered ? [{ stop: pointer.hovered, kind: 'hovered' as const }] : []),
    ...run.map((stop) => ({ stop, kind: 'selected' as const })),
  ];

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className={`space-y-2 rounded-md border border-neutral-200 bg-white p-(--sp-row-x) ${STICKY_SCROLL_MARGIN}`}
    >
      <div>
        <h3 id={`${uid}-title`} className="text-sm font-semibold text-neutral-900">
          {title}
        </h3>
        <p className="min-h-4 truncate text-xs text-neutral-700 tabular-nums">{peek}</p>
      </div>
      <InstrumentJumps jumps={jumps} onJump={jump} />
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label={title}
        aria-describedby={`${uid}-keys`}
        aria-controls={`${uid}-readout`}
        aria-valuemin={since}
        aria-valuemax={until}
        aria-valuenow={playhead}
        aria-valuetext={valueText}
        className="relative cursor-crosshair touch-pan-y rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        style={{ height }}
        onKeyDown={onKeyDown}
        {...pointer.handlers}
      >
        {width > 0 && (
          <InstrumentPlot
            width={width}
            height={height}
            hatchId={hatchId}
            ticks={ticks}
            xOf={xOf}
            lanes={lanes}
            stops={stops}
            defaultUnread={defaultUnread}
            pointed={pointedStops}
            rings={rings}
            playhead={playhead}
            scrubbing={scrub !== null}
          />
        )}
      </div>
      <div id={`${uid}-keys`}>
        <InstrumentLegend entries={legend} />
        <span className="sr-only">{KEYS_HINT}</span>
      </div>
      <div
        ref={readout}
        id={`${uid}-readout`}
        role="region"
        aria-label="Selected on the picture"
        tabIndex={-1}
        className="space-y-(--sp-rung) border-t border-neutral-100 pt-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || event.defaultPrevented) return;
          event.preventDefault();
          box.current?.focus();
        }}
      >
        <StopReadout
          stop={current}
          stops={stops}
          lanes={lanes}
          at={playhead}
          unreadBefore={unreadBefore}
          onSelect={onSelect}
          describe={describeStop}
          context={stopContext}
        />
        {moment?.(scrub === null ? current : pointer.hovered, playhead)}
      </div>
      {footnote && <p className="text-xs text-neutral-600">{footnote}</p>}
      <InstrumentTable
        title={title}
        lanes={lanes.map((lane) => ({ ...lane, unread: lane.unread ?? defaultUnread }))}
      />
    </section>
  );
};

export default ActivityInstrument;
