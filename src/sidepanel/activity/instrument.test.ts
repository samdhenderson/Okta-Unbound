/**
 * Unit tests for the instrument model: snapping, stop-to-stop steps, gridlines,
 * what a press hits and how a selection is named.
 */
import { describe, it, expect } from 'vitest';
import {
  axisLabels,
  fitLabel,
  instrumentTicks,
  uncovered,
  snap,
  windowSpan,
  INSTRUMENT_AXIS_H,
  INSTRUMENT_LABEL_H,
  INSTRUMENT_MARK_H,
  INSTRUMENT_PAD_X,
  type InstrumentLane,
} from './instrument';
import { hitStop, instrumentStops, stepStop, stopLabel } from './instrumentStops';

const WEEK = { since: '2026-11-27T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const t = (iso: string) => Date.parse(iso);

/** A time's x on a plot drawn at `width`, as the instrument places it. */
const xAt = (width: number) => {
  const { since, until } = windowSpan(WEEK);
  return (at: number) =>
    INSTRUMENT_PAD_X + ((at - since) / (until - since)) * (width - 2 * INSTRUMENT_PAD_X);
};
/** The y of a lane's mark row. */
const laneY = (index: number) =>
  INSTRUMENT_AXIS_H +
  index * (INSTRUMENT_LABEL_H + INSTRUMENT_MARK_H + 11) +
  INSTRUMENT_LABEL_H +
  7;

const LANES: InstrumentLane[] = [
  {
    key: 'mac',
    label: 'Managed Mac',
    marks: [
      {
        kind: 'span',
        from: t('2026-12-01T08:00:00.000Z'),
        to: t('2026-12-01T18:00:00.000Z'),
        tone: 'primary',
        label: 'Checking in from Denver',
        key: 'stretch',
        itemIds: [],
      },
    ],
  },
  {
    key: 'signins',
    label: 'Sign-ins',
    marks: [
      {
        kind: 'point',
        at: t('2026-12-01T09:00:00.000Z'),
        tone: 'primary',
        label: 'Signed in',
        key: 'a',
        itemIds: ['e1'],
      },
      {
        kind: 'tick',
        at: t('2026-12-02T21:03:00.000Z'),
        tone: 'danger',
        label: 'Failed',
        key: 'b',
        itemIds: ['e2'],
      },
      {
        kind: 'point',
        at: t('2026-12-01T08:00:00.000Z'),
        tone: 'primary',
        label: 'Same moment',
        key: 'c',
        itemIds: ['e3'],
      },
    ],
  },
];

describe('instrument', () => {
  it('snaps to five minutes and never leaves the window', () => {
    expect(new Date(snap(WEEK, t('2026-12-01T09:03:00.000Z'))).toISOString()).toBe(
      '2026-12-01T09:05:00.000Z',
    );
    expect(snap(WEEK, t('2026-12-09T00:00:00.000Z'))).toBe(t(WEEK.until));
    expect(snap(WEEK, 0)).toBe(t(WEEK.since));
  });

  it('steps stop to stop, in order, a cluster in one step', () => {
    // Retargeted from `markStops`/`nextStop` (moments): a stop is now a glyph per
    // lane. The span and the same-moment sign-in are two stops at one time; at
    // 310px an hour is under 2px, so 08:00 and 09:00 on one lane are one stop.
    const stops = instrumentStops(LANES, xAt(310));
    expect(stops.map((stop) => [stop.laneKey, new Date(stop.at).toISOString()])).toEqual([
      ['mac', '2026-12-01T08:00:00.000Z'],
      ['signins', '2026-12-01T09:00:00.000Z'],
      ['signins', '2026-12-02T21:03:00.000Z'],
    ]);
    expect(stepStop(stops, [stops[0].key], 0, 1)).toBe(stops[1]);
    expect(stepStop(stops, [stops[1].key], 0, -1)).toBe(stops[0]);
    expect(stepStop(stops, [stops[2].key], 0, 1)).toBeNull();
    expect(stepStop(stops, [stops[0].key], 0, -1)).toBeNull();
  });

  it('draws a gridline per day for a week, and per Monday for 90 days', () => {
    const days = instrumentTicks(WEEK);
    expect(days.length).toBeGreaterThanOrEqual(6);
    expect(days.length).toBeLessThanOrEqual(7);
    expect(days[0].label).toMatch(/^[A-Za-z]+\.? \d{1,2}$/);
    const quarter = instrumentTicks({ since: '2026-09-04T00:00:00.000Z', until: WEEK.until });
    expect(quarter.every((tick) => new Date(tick.at).getDay() === 1)).toBe(true);
    expect(quarter.filter((tick) => tick.labelled).length).toBeLessThanOrEqual(7);
  });

  it('draws a gridline every three hours for a day', () => {
    const day = instrumentTicks({
      since: '2026-12-03T05:00:00.000Z',
      until: '2026-12-03T23:00:00.000Z',
    });
    expect(day.every((tick) => new Date(tick.at).getHours() % 3 === 0)).toBe(true);
    expect(day.every((tick) => new Date(tick.at).getMinutes() === 0)).toBe(true);
    expect(day.length).toBeGreaterThanOrEqual(5);
    expect(day.length).toBeLessThanOrEqual(7);
  });

  it('hits the span under a press, and the moments near it', () => {
    // Retargeted from `marksAround`: what a press reaches is now a glyph, not a
    // span of time around the playhead.
    const xOf = xAt(310);
    const stops = instrumentStops(LANES, xOf);
    const x = xOf(t('2026-12-01T09:20:00.000Z'));
    expect(hitStop(stops, x, laneY(0), LANES.length, 'fine')?.marks[0].label).toBe(
      'Checking in from Denver',
    );
    expect(
      hitStop(stops, x, laneY(1), LANES.length, 'fine')?.marks.map((mark) => mark.label),
    ).toEqual(['Same moment', 'Signed in']);
  });

  it('names the selection, lane by lane', () => {
    // Retargeted from `marksAtPlayhead`: the slider now names the selected stop.
    const stops = instrumentStops(LANES, xAt(310));
    expect(stopLabel(stops[0], LANES)).toBe('Managed Mac: Checking in from Denver');
    expect(stopLabel(stops[1], LANES)).toMatch(/^Sign-ins: 2 changes, .+ to .+$/);
  });

  it('finds the parts of the window not read', () => {
    expect(
      uncovered(WEEK, [
        { from: t('2026-12-01T00:00:00.000Z'), to: t('2026-12-02T00:00:00.000Z') },
      ]).map((gap) => [new Date(gap.from).toISOString(), new Date(gap.to).toISOString()]),
    ).toEqual([
      ['2026-11-27T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
      ['2026-12-02T00:00:00.000Z', '2026-12-03T16:00:00.000Z'],
    ]);
  });

  it('cuts a lane label to its room, with an ellipsis', () => {
    expect(fitLabel('Kandji Passport checks', 400)).toBe('Kandji Passport checks');
    expect(fitLabel('Kandji Passport checks', 64)).toBe('Kandji Pa…');
  });

  it('labels only the ticks that leave each other room', () => {
    // 20 is too near 0; null is never labelled; 290 is anchored at its end and fits.
    expect(axisLabels([0, 20, 60, null, 120, 290], 300, 44)).toEqual([0, 2, 4, 5]);
    // Anchored at its end, 200 would start at 156, inside the label at 120.
    expect(axisLabels([0, 120, 200], 210, 44)).toEqual([0, 1]);
  });
});
