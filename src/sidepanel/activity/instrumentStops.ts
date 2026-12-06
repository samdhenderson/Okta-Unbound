/**
 * @module sidepanel/activity/instrumentStops
 * @description What a press on the Activity instrument can select: **stops**, the glyphs the
 * eye sees at the width the plot is drawn.
 *
 * @remarks
 * - A stop is one mark, or a cluster of marks drawn too close to tell apart. A span is always
 *   its own stop.
 * - Marks cluster per lane, swept by x. A point, tick or change joins the open stop when its
 *   centre is within {@link INSTRUMENT_CLUSTER_PX} of the stop's first mark. Anchoring to the
 *   first mark means a run of marks 7px apart cannot chain across the plot.
 * - A stop is named by its anchor mark ({@link markRef}), so a selection survives a resize:
 *   after re-clustering it is whichever stop now holds that mark.
 * - Pure: positions are pixels from the caller's `xOf`, times are epoch ms, and nothing here
 *   reads the clock or the DOM.
 *
 * @see docs/activity.md
 */
import { formatTime } from '../../shared/utils/dateFormat';
import {
  INSTRUMENT_AXIS_H,
  INSTRUMENT_LANE_H,
  instrumentWhen,
  markRef,
  markStart,
  type InstrumentLane,
  type InstrumentMark,
} from './instrument';

/**
 * Marks whose centres are this close to a stop's first mark are one stop, px.
 * It is the change diamond's width: two glyphs closer than that already overlap.
 */
export const INSTRUMENT_CLUSTER_PX = 8;

/**
 * How far past a glyph's drawn extent a press still hits it, px, by pointer: a
 * 24px target for a mouse (WCAG 2.2 SC 2.5.8), 40px for a finger or a pen.
 */
export const INSTRUMENT_HIT_PX = { fine: 12, coarse: 20 } as const;

/** Which radius a press uses. */
export type PointerPrecision = keyof typeof INSTRUMENT_HIT_PX;

/** Half a glyph's drawn width, px, by shape. A span's extent is its bar. */
const HALF_WIDTH: Readonly<Record<Exclude<InstrumentMark['kind'], 'span'>, number>> = {
  point: 4,
  tick: 1.5,
  // An 8px square turned 45°: half its diagonal.
  change: 5.7,
};

/** A strong point's radius, px. */
const STRONG_HALF_WIDTH = 6;

/** One selectable glyph: a mark, or a cluster drawn as one. */
export interface InstrumentStop {
  /** Its anchor mark's {@link markRef}: what a selection holds. */
  key: string;
  laneKey: string;
  laneIndex: number;
  laneLabel: string;
  /** Its marks, oldest first. */
  marks: readonly InstrumentMark[];
  /** Where selecting it puts the playhead: its newest mark (a span's start). */
  at: number;
  /** When its first mark starts, epoch ms. */
  from: number;
  /** When its last mark starts (a span: ends), epoch ms. */
  to: number;
  /** The drawn extent, px, glyphs included. */
  x0: number;
  x1: number;
  /** Where its glyph is drawn: its newest mark, px. */
  cx: number;
  /** Every list event its marks were drawn from. */
  itemIds: readonly string[];
}

/** Half the drawn width of one mark, px. */
function halfWidth(mark: InstrumentMark): number {
  if (mark.kind === 'span') return 0;
  if (mark.kind === 'point' && mark.strong) return STRONG_HALF_WIDTH;
  return HALF_WIDTH[mark.kind];
}

/** A stop over some marks of one lane, oldest first. */
function toStop(
  lane: InstrumentLane,
  laneIndex: number,
  marks: readonly InstrumentMark[],
  xOf: (at: number) => number,
): InstrumentStop {
  const [anchor] = marks;
  const newest = marks[marks.length - 1];
  const extent = marks.map((mark) =>
    mark.kind === 'span'
      ? [xOf(mark.from), Math.max(xOf(mark.to), xOf(mark.from) + 2)]
      : [xOf(mark.at) - halfWidth(mark), xOf(mark.at) + halfWidth(mark)],
  );
  return {
    key: markRef(lane.key, anchor.key),
    laneKey: lane.key,
    laneIndex,
    laneLabel: lane.label,
    marks,
    at: markStart(newest),
    from: markStart(anchor),
    to: newest.kind === 'span' ? newest.to : newest.at,
    x0: Math.min(...extent.map(([left]) => left)),
    x1: Math.max(...extent.map(([, right]) => right)),
    cx: newest.kind === 'span' ? xOf(newest.from) : xOf(newest.at),
    itemIds: [...new Set(marks.flatMap((mark) => mark.itemIds))],
  };
}

/** Stops in the order the keyboard walks them: by time, then lane order. */
function byTime(a: InstrumentStop, b: InstrumentStop): number {
  return a.at - b.at || a.laneIndex - b.laneIndex;
}

/**
 * Every stop at the drawn width, in keyboard order: by time, then lane.
 *
 * @param lanes - The lanes.
 * @param xOf - A time's x on the plot, px.
 */
export function instrumentStops(
  lanes: readonly InstrumentLane[],
  xOf: (at: number) => number,
): InstrumentStop[] {
  const stops: InstrumentStop[] = [];
  lanes.forEach((lane, laneIndex) => {
    const moments = lane.marks
      .filter((mark) => mark.kind !== 'span')
      .sort((a, b) => markStart(a) - markStart(b));
    for (const span of lane.marks.filter((mark) => mark.kind === 'span')) {
      stops.push(toStop(lane, laneIndex, [span], xOf));
    }
    let open: InstrumentMark[] = [];
    for (const mark of moments) {
      if (
        open.length > 0 &&
        xOf(markStart(mark)) - xOf(markStart(open[0])) > INSTRUMENT_CLUSTER_PX
      ) {
        stops.push(toStop(lane, laneIndex, open, xOf));
        open = [];
      }
      open.push(mark);
    }
    if (open.length > 0) stops.push(toStop(lane, laneIndex, open, xOf));
  });
  return stops.sort(byTime);
}

/** Which lane a y falls in, or `null` for the axis band (and below the last lane). */
export function laneAtY(y: number, laneCount: number): number | null {
  if (y < INSTRUMENT_AXIS_H) return null;
  const index = Math.floor((y - INSTRUMENT_AXIS_H) / INSTRUMENT_LANE_H);
  return index < laneCount ? index : null;
}

/**
 * The stop a press at (x, y) selects: in the lane under the pointer (every lane
 * from the axis band), within the pointer's radius of a glyph's extent; the
 * nearest wins, and an exact tie goes to the newer stop, as the list orders
 * newest first. `null` when nothing is in reach.
 *
 * @param stops - The stops.
 * @param x - Plot x, px.
 * @param y - Plot y, px.
 * @param laneCount - How many lanes are drawn.
 * @param precision - `fine` for a mouse, `coarse` for a finger or a pen.
 */
export function hitStop(
  stops: readonly InstrumentStop[],
  x: number,
  y: number,
  laneCount: number,
  precision: PointerPrecision,
): InstrumentStop | null {
  const lane = laneAtY(y, laneCount);
  const reach = INSTRUMENT_HIT_PX[precision];
  let best: { stop: InstrumentStop; distance: number } | null = null;
  for (const stop of stops) {
    if (lane !== null && stop.laneIndex !== lane) continue;
    const distance = x < stop.x0 ? stop.x0 - x : x > stop.x1 ? x - stop.x1 : 0;
    if (distance > reach) continue;
    if (
      !best ||
      distance < best.distance ||
      (distance === best.distance && stop.at > best.stop.at)
    ) {
      best = { stop, distance };
    }
  }
  return best?.stop ?? null;
}

/**
 * The stop one arrow press reaches: the next or previous in keyboard order from
 * the selection, or, in free time, the first past the playhead. A cluster is
 * passed in one press. `null` at either end.
 *
 * @param stops - The stops, in keyboard order.
 * @param selected - The keys of the stops selected now (several when a
 *   selection spans a run), or none.
 * @param at - The playhead, for free time.
 * @param direction - 1 for later, -1 for earlier.
 */
export function stepStop(
  stops: readonly InstrumentStop[],
  selected: readonly string[],
  at: number,
  direction: 1 | -1,
): InstrumentStop | null {
  const held = stops
    .map((stop, index) => (selected.includes(stop.key) ? index : -1))
    .filter((index) => index >= 0);
  if (held.length > 0) {
    const from = direction === 1 ? Math.max(...held) : Math.min(...held);
    return stops[from + direction] ?? null;
  }
  if (direction === 1) return stops.find((stop) => stop.at > at) ?? null;
  for (let i = stops.length - 1; i >= 0; i -= 1) if (stops[i].at < at) return stops[i];
  return null;
}

/** What a selection holds: a mark, and optionally the far end of a run on its lane. */
export interface InstrumentSelection {
  /** The anchor mark's {@link markRef}. */
  anchor: string;
  /**
   * Another mark on the same lane ({@link markRef}). Set, the selection is every
   * stop on that lane from the one holding this mark to the one holding the
   * anchor: a run the reader names as one thing, however the plot clusters it.
   */
  through?: string;
  /**
   * The events the selection stands for, when not every event its stops were
   * drawn from: a run of removals that a pixel cluster shares with an add. Set,
   * the readout, the moment and the list's current rows use these alone
   * ({@link narrowStop}).
   */
  itemIds?: readonly string[];
}

/**
 * The stop holding a mark, or `null`.
 *
 * @param stops - The stops.
 * @param ref - The mark's {@link markRef}.
 */
export function markRefStop(stops: readonly InstrumentStop[], ref: string): InstrumentStop | null {
  return (
    stops.find((stop) => stop.marks.some((mark) => markRef(stop.laneKey, mark.key) === ref)) ?? null
  );
}

/**
 * The stops a selection covers, oldest first: the stop holding its anchor, and
 * with `through`, every stop on that lane back (or on) to the one holding it.
 * Empty when the anchor is not drawn (the read that held it was replaced).
 *
 * @param stops - The stops.
 * @param selection - The selection, or `null`.
 */
export function selectedStops(
  stops: readonly InstrumentStop[],
  selection: InstrumentSelection | null,
): InstrumentStop[] {
  if (!selection) return [];
  const anchor = markRefStop(stops, selection.anchor);
  if (!anchor) return [];
  const far = selection.through ? markRefStop(stops, selection.through) : null;
  if (!far || far.laneKey !== anchor.laneKey) return [anchor];
  const from = Math.min(far.at, anchor.at);
  const to = Math.max(far.at, anchor.at);
  return stops.filter(
    (stop) => stop.laneKey === anchor.laneKey && stop.at >= from && stop.at <= to,
  );
}

/**
 * Several stops of one lane as one: their marks together, the anchor stop's
 * name. What the readout and the slider's value state for a run.
 *
 * @param stops - Stops of one lane, oldest first; at least one.
 * @param key - The name to keep: the anchor stop's key.
 */
export function joinStops(stops: readonly InstrumentStop[], key: string): InstrumentStop {
  if (stops.length === 1) return stops[0];
  const marks = stops.flatMap((stop) => stop.marks);
  const last = stops[stops.length - 1];
  return {
    ...last,
    key,
    marks,
    from: stops[0].from,
    x0: Math.min(...stops.map((stop) => stop.x0)),
    x1: Math.max(...stops.map((stop) => stop.x1)),
    itemIds: [...new Set(stops.flatMap((stop) => stop.itemIds))],
  };
}

/**
 * A stop cut down to the marks drawn from some events: its time from and to
 * become theirs, so nothing else the cluster held is read as part of it. The
 * stop unchanged when none of its marks was drawn from them.
 *
 * @param stop - The selection as one stop.
 * @param itemIds - The events it stands for.
 */
export function narrowStop(stop: InstrumentStop, itemIds: readonly string[]): InstrumentStop {
  const wanted = new Set(itemIds);
  const marks = stop.marks.filter((mark) => mark.itemIds.some((id) => wanted.has(id)));
  if (marks.length === 0) return stop;
  const newest = marks[marks.length - 1];
  return {
    ...stop,
    marks,
    at: markStart(newest),
    from: markStart(marks[0]),
    to: newest.kind === 'span' ? newest.to : newest.at,
    itemIds: stop.itemIds.filter((id) => wanted.has(id)),
  };
}

/**
 * A selection as the instrument reads it: the stops it covers (its run), and
 * the one stop that stands for it, joined across the run and narrowed to its own
 * events when it names them. `current` is `null` in free time, or when the
 * anchor is not drawn.
 *
 * @param stops - The stops.
 * @param selection - The selection, or `null`.
 */
export function resolveSelection(
  stops: readonly InstrumentStop[],
  selection: InstrumentSelection | null,
): { run: InstrumentStop[]; current: InstrumentStop | null } {
  const run = selectedStops(stops, selection);
  const anchor = selection ? markRefStop(run, selection.anchor) : null;
  const joined = anchor ? joinStops(run, anchor.key) : null;
  const current = joined && selection?.itemIds ? narrowStop(joined, selection.itemIds) : joined;
  return { run, current };
}

/**
 * The slider's value in words: the playhead, the selection, and its place,
 * as in `Thu, Dec 3, 09:03 AM. Groups: 12 changes, …. Stop 14 of 31`.
 *
 * @param playhead - The playhead.
 * @param selection - {@link resolveSelection}'s answer.
 * @param stops - Every stop, in keyboard order.
 * @param lanes - The lanes.
 */
export function selectionValueText(
  playhead: number,
  { run, current }: { run: readonly InstrumentStop[]; current: InstrumentStop | null },
  stops: readonly InstrumentStop[],
  lanes: readonly InstrumentLane[],
): string {
  if (!current) return `${instrumentWhen(playhead)}. Nothing selected`;
  const index = stops.indexOf(run[0]);
  const place =
    run.length > 1
      ? `Stops ${index + 1} to ${index + run.length} of ${stops.length}`
      : `Stop ${index + 1} of ${stops.length}`;
  return [instrumentWhen(playhead), stopLabel(current, lanes), place].join('. ');
}

/**
 * The stop holding any of these list events, newest first; `null` when no mark
 * was drawn from them.
 *
 * @param stops - The stops.
 * @param itemIds - Event ids.
 */
export function stopHoldingItem(
  stops: readonly InstrumentStop[],
  itemIds: readonly string[],
): InstrumentStop | null {
  const wanted = new Set(itemIds);
  let found: InstrumentStop | null = null;
  for (const stop of stops) {
    if (stop.itemIds.some((id) => wanted.has(id)) && (!found || stop.at > found.at)) found = stop;
  }
  return found;
}

/**
 * When a stop happened, in words: one moment, or `Thu, Dec 3, 09:02 AM to 09:03 AM`
 * (the second day repeated only when it differs).
 */
export function stopWhen(stop: InstrumentStop): string {
  if (stop.from === stop.to) return instrumentWhen(stop.from);
  const sameDay = new Date(stop.from).toDateString() === new Date(stop.to).toDateString();
  return `${instrumentWhen(stop.from)} to ${sameDay ? formatTime(stop.to) : instrumentWhen(stop.to)}`;
}

/**
 * A stop in words, with its lane: `Groups: Added to Finance – AP` for one mark,
 * `Groups: 12 changes, Thu, Dec 3, 09:02 AM to 09:03 AM` for a cluster.
 *
 * @param stop - The stop.
 * @param lanes - The lanes, for the lane's noun.
 */
export function stopLabel(stop: InstrumentStop, lanes: readonly InstrumentLane[]): string {
  if (stop.marks.length === 1) return `${stop.laneLabel}: ${stop.marks[0].label}`;
  const [one, many] = lanes[stop.laneIndex]?.noun ?? ['change', 'changes'];
  // A mark drawn from several events (a rule's run gathered per five minutes)
  // counts its events; anything else counts its marks.
  const n = stop.marks.every((mark) => mark.itemIds.length > 0)
    ? stop.itemIds.length
    : stop.marks.length;
  return `${stop.laneLabel}: ${n.toLocaleString()} ${n === 1 ? one : many}, ${stopWhen(stop)}`;
}

/**
 * The nearest stops either side of a moment in free time: what the readout
 * offers when the playhead sits where nothing was drawn.
 *
 * @param stops - The stops, in keyboard order.
 * @param at - The playhead.
 */
export function stopsAround(
  stops: readonly InstrumentStop[],
  at: number,
): { before: InstrumentStop | null; after: InstrumentStop | null } {
  return { before: stepStop(stops, [], at, -1), after: stepStop(stops, [], at, 1) };
}
