/**
 * @module sidepanel/activity/instrument
 * @description The model behind the Activity instrument: lanes of marks on one clock, a
 * playhead, and where the playhead can jump to.
 *
 * @remarks
 * - Every view draws its own lanes from facts (a device's check-ins, sign-ins, access changes,
 *   a rule's adds and removes). The instrument only places them and moves the playhead.
 * - Pure: times are epoch milliseconds, and nothing here reads the clock.
 *
 * @see docs/activity.md
 */
import {
  formatHour,
  formatMoment,
  formatMonthDay,
  formatWeekdayDate,
} from '../../shared/utils/dateFormat';
import type { ActivityWindow } from './activityReadPlan';

/** What a mark's colour stands for. Every mark also carries a label, so colour never carries it alone. */
export type MarkTone = 'primary' | 'warning' | 'danger' | 'accent' | 'neutral';

/** What every mark carries, whatever its shape. */
interface MarkBase {
  /**
   * Unique within its lane and stable across renders: an event's `uuid`, a
   * sign-in's key, a bucket's start. With the lane's key it names the mark
   * ({@link markRef}), which is what a selection holds.
   */
  key: string;
  tone: MarkTone;
  /** The mark in words. */
  label: string;
  /**
   * The ids of the list events the mark was drawn from, so selecting it can
   * find their rows; empty when it stands for facts the list does not hold (a
   * device's check-in stretch, a sign-in read for an app).
   */
  itemIds: readonly string[];
}

/** One thing drawn on a lane. */
export type InstrumentMark =
  /** A stretch of time: a device checking in steadily from one place. */
  | (MarkBase & { kind: 'span'; from: number; to: number })
  /** A moment: a sign-in. `strong` draws it larger (a new device). */
  | (MarkBase & { kind: 'point'; at: number; strong?: boolean })
  /** A refusal or a failure. */
  | (MarkBase & { kind: 'tick'; at: number })
  /** A change: joined a group, factors reset. */
  | (MarkBase & { kind: 'change'; at: number });

/**
 * A mark's name across lanes: `groups:<uuid>`. A selection holds one, so it
 * survives a resize that redraws the clusters around it.
 *
 * @param laneKey - The lane's key.
 * @param markKey - The mark's key.
 */
export function markRef(laneKey: string, markKey: string): string {
  return `${laneKey}:${markKey}`;
}

/** A stretch of time, epoch ms, inclusive. */
export interface TimeRange {
  from: number;
  to: number;
}

/** One lane. */
export interface InstrumentLane {
  key: string;
  label: string;
  marks: InstrumentMark[];
  /**
   * What one of its marks is called, singular then plural, for a cluster's
   * words (`12 changes`, `3 sign-ins`). Defaults to `change`/`changes`.
   */
  noun?: readonly [string, string];
  /**
   * Where this lane's facts were not read, hatched and never drawn as empty.
   * Omitted, the lane takes the instrument's own unread range.
   */
  unread?: TimeRange[];
}

/** A named moment the playhead can jump to. */
export interface InstrumentJump {
  label: string;
  at: number;
  /**
   * The mark the jump selects ({@link markRef}). Omitted, the jump selects the
   * stop whose time it lands on, if any, and is free time otherwise.
   */
  select?: string;
  /**
   * Land one minute before the first mark of the stop holding this mark
   * ({@link markRef}), selecting nothing: *Before the latest change*. Falls
   * back to `at` when the mark is not drawn.
   */
  before?: string;
  /**
   * The view makes the selection itself: one no single stop names (About's
   * run of group removals). Set, the instrument calls it instead of selecting.
   */
  onJump?: () => void;
}

/** Height of a lane's mark row, px. */
export const INSTRUMENT_MARK_H = 14;
/** Height of a lane's label row, px. */
export const INSTRUMENT_LABEL_H = 13;
/** Height of one lane, px. */
export const INSTRUMENT_LANE_H = INSTRUMENT_LABEL_H + INSTRUMENT_MARK_H + 11;
/** Height of the date axis band, px. */
export const INSTRUMENT_AXIS_H = 16;
/** Room kept at each end so the playhead is never cut, px. */
export const INSTRUMENT_PAD_X = 6;

/**
 * The y of a lane's mark row inside the plot, px.
 *
 * @param index - The lane's index.
 */
export function instrumentLaneMid(index: number): number {
  return INSTRUMENT_AXIS_H + index * INSTRUMENT_LANE_H + INSTRUMENT_LABEL_H + INSTRUMENT_MARK_H / 2;
}

/**
 * A time as the instrument says it, with its weekday: `Thu, Dec 3, 04:00 PM`,
 * local. The window states the year.
 *
 * @param at - Epoch ms.
 */
export function instrumentWhen(at: number): string {
  return formatMoment(at);
}

/** The playhead's resolution under a pointer, in free time (no stop under it). */
export const INSTRUMENT_SNAP_MS = 5 * 60_000;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Keyboard steps: Shift+arrow, Page Up/Down. Arrows alone go stop to stop. */
export const INSTRUMENT_KEY_STEPS = { hour: HOUR_MS, day: DAY_MS } as const;

/** The window as epoch milliseconds. */
export function windowSpan(window: ActivityWindow): { since: number; until: number } {
  return { since: Date.parse(window.since), until: Date.parse(window.until) };
}

/**
 * Clamp a time into the window.
 *
 * @param window - The window.
 * @param at - A time, epoch ms.
 */
export function clampToWindow(window: ActivityWindow, at: number): number {
  const { since, until } = windowSpan(window);
  return Math.max(since, Math.min(until, at));
}

/**
 * Snap a time to the instrument's resolution, inside the window.
 *
 * @param window - The window.
 * @param at - A time, epoch ms.
 */
export function snap(window: ActivityWindow, at: number): number {
  return clampToWindow(window, Math.round(at / INSTRUMENT_SNAP_MS) * INSTRUMENT_SNAP_MS);
}

/** The time a mark starts. */
export function markStart(mark: InstrumentMark): number {
  return mark.kind === 'span' ? mark.from : mark.at;
}

/** A gridline: the start of a local day (or week, for long windows). */
export interface InstrumentTick {
  at: number;
  /** Short enough for a day's width in a narrow panel: `Fri 27`, or `Nov 30` for weeks. */
  label: string;
  /** Labelled; on a crowded axis every other tick is unlabelled. */
  labelled: boolean;
}

/** Hours between gridlines on a window of two days or less. */
const HOURLY_STEP = 3;

/**
 * Gridlines for the window: every three hours for up to two days, each local
 * midnight for up to 14, each Monday beyond. At most about seven labels, so
 * they fit a narrow panel.
 *
 * @param window - The window.
 */
export function instrumentTicks(window: ActivityWindow): InstrumentTick[] {
  const { since, until } = windowSpan(window);
  if (until - since <= 2 * DAY_MS) return hourlyTicks(since, until);
  const weekly = until - since > 14 * DAY_MS;
  const start = new Date(since);
  start.setHours(0, 0, 0, 0);
  const cursor = new Date(start);
  if (cursor.getTime() < since) cursor.setDate(cursor.getDate() + 1);
  if (weekly) while (cursor.getDay() !== 1) cursor.setDate(cursor.getDate() + 1);
  const ats: number[] = [];
  while (cursor.getTime() <= until) {
    ats.push(cursor.getTime());
    cursor.setDate(cursor.getDate() + (weekly ? 7 : 1));
  }
  const every = Math.max(1, Math.ceil(ats.length / 7));
  // A daily gridline names its weekday (`Fri 27`); a weekly one is always a
  // Monday, so it names the month instead (`Nov 30`).
  const label = (at: number) => (weekly ? formatMonthDay(at) : formatWeekdayDate(at));
  return ats.map((at, i) => ({ at, label: label(at), labelled: i % every === 0 }));
}

/** Gridlines every {@link HOURLY_STEP} hours on the local clock, labelled `9 AM`. */
function hourlyTicks(since: number, until: number): InstrumentTick[] {
  const cursor = new Date(since);
  cursor.setMinutes(0, 0, 0);
  while (cursor.getTime() < since || cursor.getHours() % HOURLY_STEP !== 0) {
    cursor.setHours(cursor.getHours() + 1);
  }
  const ats: number[] = [];
  for (; cursor.getTime() <= until; cursor.setHours(cursor.getHours() + HOURLY_STEP)) {
    ats.push(cursor.getTime());
  }
  const every = Math.max(1, Math.ceil(ats.length / 7));
  return ats.map((at, i) => ({ at, label: formatHour(at), labelled: i % every === 0 }));
}

/**
 * The parts of the window a set of ranges does not cover, oldest first.
 *
 * @param window - The window.
 * @param covered - Ranges read, in any order.
 */
export function uncovered(window: ActivityWindow, covered: readonly TimeRange[]): TimeRange[] {
  const { since, until } = windowSpan(window);
  const gaps: TimeRange[] = [];
  let cursor = since;
  for (const range of [...covered].sort((a, b) => a.from - b.from)) {
    if (range.from > cursor) gaps.push({ from: cursor, to: Math.min(range.from, until) });
    cursor = Math.max(cursor, range.to);
  }
  if (cursor < until) gaps.push({ from: cursor, to: until });
  return gaps.filter((gap) => gap.to > gap.from);
}

/** Average width of an 11px label character, px, for fitting a label to a lane. */
const LABEL_CHAR_PX = 6.4;

/**
 * A label cut to fit a width, with an ellipsis when cut.
 *
 * @param text - The label.
 * @param px - The room, px.
 */
export function fitLabel(text: string, px: number): string {
  const room = Math.max(4, Math.floor(px / LABEL_CHAR_PX));
  return text.length <= room ? text : `${text.slice(0, room - 1).trimEnd()}…`;
}

/**
 * Which axis labels fit: each candidate is drawn only where the last one drawn
 * leaves it room, and one too near the right edge is measured as ending there.
 *
 * @param xs - Each tick's x, or `null` for a tick that is never labelled.
 * @param width - The plot width, px.
 * @param labelPx - A label's width, px.
 * @returns The indexes to label.
 */
export function axisLabels(
  xs: ReadonlyArray<number | null>,
  width: number,
  labelPx: number,
): number[] {
  const shown: number[] = [];
  let lastRight = -Infinity;
  xs.forEach((x, i) => {
    if (x === null) return;
    const left = x + labelPx > width ? x - labelPx : x;
    if (left < lastRight + 4) return;
    shown.push(i);
    lastRight = left + labelPx;
  });
  return shown;
}
