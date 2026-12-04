/**
 * Unit tests for the instrument's stops: anchored clustering at the drawn width,
 * what a press hits by pointer and lane, stepping, and selections that span a run.
 */
import { describe, it, expect } from 'vitest';
import {
  INSTRUMENT_AXIS_H,
  INSTRUMENT_LANE_H,
  INSTRUMENT_PAD_X,
  markRef,
  type InstrumentLane,
  type InstrumentMark,
} from './instrument';
import {
  hitStop,
  instrumentStops,
  joinStops,
  narrowStop,
  resolveSelection,
  selectionValueText,
  selectedStops,
  stepStop,
  stopHoldingItem,
  stopsAround,
} from './instrumentStops';

const SINCE = 0;
/** 1,000 ms per px on a 310px plot, so positions there convert exactly. */
const UNTIL = 298_000;
/** A time's x on a plot `width` px wide, multiplied before dividing so whole px stay whole. */
const xAt = (width: number) => (at: number) =>
  INSTRUMENT_PAD_X + ((at - SINCE) * (width - 2 * INSTRUMENT_PAD_X)) / (UNTIL - SINCE);
/** The time drawn at x on that plot. */
const atX = (width: number, x: number) =>
  SINCE + ((x - INSTRUMENT_PAD_X) * (UNTIL - SINCE)) / (width - 2 * INSTRUMENT_PAD_X);

const change = (
  key: string,
  at: number,
  tone: InstrumentMark['tone'] = 'accent',
): InstrumentMark => ({
  kind: 'change',
  key,
  at,
  tone,
  label: key,
  itemIds: [`e-${key}`],
});

const lane = (key: string, marks: InstrumentMark[]): InstrumentLane => ({ key, label: key, marks });
const midY = (index: number) => INSTRUMENT_AXIS_H + index * INSTRUMENT_LANE_H + 20;

describe('instrumentStops', () => {
  it('clusters marks within 8px of the first, anchored, at 310, 450 and 690px', () => {
    // Marks every 6px at 310px: anchored to the first, a run cannot chain.
    const width = 310;
    const marks = [0, 6, 12, 18, 24].map((dx, i) => change(`m${i}`, atX(width, 50 + dx)));
    const at310 = instrumentStops([lane('g', marks)], xAt(310));
    expect(at310.map((stop) => stop.marks.map((mark) => mark.key))).toEqual([
      ['m0', 'm1'],
      ['m2', 'm3'],
      ['m4'],
    ]);
    // Wider plots draw the same marks further apart, so fewer join.
    const at450 = instrumentStops([lane('g', marks)], xAt(450));
    expect(at450.length).toBeGreaterThanOrEqual(at310.length);
    const at690 = instrumentStops([lane('g', marks)], xAt(690));
    expect(at690.map((stop) => stop.marks.length)).toEqual([1, 1, 1, 1, 1]);
  });

  it('keeps a span as its own stop, and places a stop at its newest mark', () => {
    const span: InstrumentMark = {
      kind: 'span',
      key: 's',
      from: 100_000,
      to: 200_000,
      tone: 'primary',
      label: 'stretch',
      itemIds: [],
    };
    const stops = instrumentStops(
      [lane('c', [span, change('a', 100_000), change('b', 101_000)])],
      xAt(310),
    );
    expect(stops.map((stop) => stop.marks.map((mark) => mark.key))).toEqual([['s'], ['a', 'b']]);
    expect(stops[1].at).toBe(101_000);
    expect(stops[1].itemIds).toEqual(['e-a', 'e-b']);
  });

  it('keeps a selection on its anchor mark across a resize', () => {
    const marks = [0, 5, 11].map((dx, i) => change(`m${i}`, atX(310, 80 + dx)));
    const selection = { anchor: markRef('g', 'm1') };
    const narrow = selectedStops(instrumentStops([lane('g', marks)], xAt(310)), selection);
    const wide = selectedStops(instrumentStops([lane('g', marks)], xAt(690)), selection);
    expect(narrow[0].marks.map((mark) => mark.key)).toContain('m1');
    expect(wide[0].marks.map((mark) => mark.key)).toEqual(['m1']);
  });
});

describe('hitStop', () => {
  const width = 310;
  const xOf = xAt(width);
  const lanes = [
    lane('a', [change('one', atX(width, 100))]),
    lane('b', [change('two', atX(width, 160))]),
  ];
  const stops = instrumentStops(lanes, xOf);

  it('reaches 12px past a glyph by mouse and 20px by touch', () => {
    // The diamond's half-width is 5.7px, so its extent ends at 105.7.
    expect(hitStop(stops, 117, midY(0), 2, 'fine')?.marks[0].key).toBe('one');
    expect(hitStop(stops, 119, midY(0), 2, 'fine')).toBeNull();
    expect(hitStop(stops, 125, midY(0), 2, 'coarse')?.marks[0].key).toBe('one');
    expect(hitStop(stops, 127, midY(0), 2, 'coarse')).toBeNull();
  });

  it('searches only the lane under the pointer, and every lane from the axis band', () => {
    expect(hitStop(stops, 160, midY(0), 2, 'fine')).toBeNull();
    expect(hitStop(stops, 160, midY(1), 2, 'fine')?.marks[0].key).toBe('two');
    expect(hitStop(stops, 160, 4, 2, 'fine')?.marks[0].key).toBe('two');
  });

  it('takes the nearest, and the newer on an exact tie', () => {
    const tied = instrumentStops(
      [lane('a', [change('old', atX(width, 100)), change('new', atX(width, 130))])],
      xOf,
    );
    expect(hitStop(tied, 108, midY(0), 1, 'fine')?.marks[0].key).toBe('old');
    expect(hitStop(tied, 115, midY(0), 1, 'fine')?.marks[0].key).toBe('new');
  });
});

describe('stepStop', () => {
  const width = 310;
  const lanes = [
    lane('a', [
      change('a1', atX(width, 100)),
      change('a2', atX(width, 103)),
      change('a3', atX(width, 104)),
    ]),
    lane('b', [change('b1', atX(width, 100)), change('b2', atX(width, 200))]),
  ];
  const stops = instrumentStops(lanes, xAt(width));

  it('passes a cluster in one step, ordered by time then lane', () => {
    expect(stops.map((stop) => stop.marks.map((mark) => mark.key))).toEqual([
      ['b1'],
      ['a1', 'a2', 'a3'],
      ['b2'],
    ]);
    expect(stepStop(stops, [stops[0].key], 0, 1)).toBe(stops[1]);
    expect(stepStop(stops, [stops[1].key], 0, 1)).toBe(stops[2]);
  });

  it('in free time, goes to the first stop past the playhead', () => {
    expect(stepStop(stops, [], atX(width, 150), 1)).toBe(stops[2]);
    expect(stepStop(stops, [], atX(width, 150), -1)).toBe(stops[1]);
    expect(stopsAround(stops, atX(width, 150))).toEqual({ before: stops[1], after: stops[2] });
  });
});

describe('selections over a run', () => {
  const width = 310;
  // Three removals the plot draws as two stops, and an add before them.
  const marks = [
    change('add', atX(width, 40)),
    change('r1', atX(width, 46), 'warning'),
    change('r2', atX(width, 52), 'warning'),
    change('r3', atX(width, 56), 'warning'),
  ];
  const stops = instrumentStops([lane('groups', marks)], xAt(width));

  it('covers every stop of the lane between the two marks', () => {
    expect(stops.map((stop) => stop.marks.map((mark) => mark.key))).toEqual([
      ['add', 'r1'],
      ['r2', 'r3'],
    ]);
    const run = selectedStops(stops, {
      anchor: markRef('groups', 'r3'),
      through: markRef('groups', 'r1'),
    });
    expect(run).toHaveLength(2);
    const joined = joinStops(run, run[run.length - 1].key);
    expect(joined.itemIds).toEqual(['e-add', 'e-r1', 'e-r2', 'e-r3']);
    expect(joined.at).toBe(atX(width, 56));
  });

  it('narrows a run to its own events: the clustered add is not part of it', () => {
    const run = selectedStops(stops, {
      anchor: markRef('groups', 'r3'),
      through: markRef('groups', 'r1'),
    });
    const narrow = narrowStop(joinStops(run, run[run.length - 1].key), ['e-r1', 'e-r2', 'e-r3']);
    expect(narrow.itemIds).toEqual(['e-r1', 'e-r2', 'e-r3']);
    expect(narrow.marks.map((mark) => mark.key)).toEqual(['r1', 'r2', 'r3']);
    // Its stretch starts at the first removal, not at the add the pixels joined it to.
    expect(narrow.from).toBe(atX(width, 46));
    expect(narrow.to).toBe(atX(width, 56));
    // Events it does not hold leave the stop as it was.
    expect(narrowStop(stops[0], ['nothing'])).toBe(stops[0]);
  });

  it('resolves a selection to its run and the one stop standing for it', () => {
    const selection = {
      anchor: markRef('groups', 'r3'),
      through: markRef('groups', 'r1'),
      itemIds: ['e-r1', 'e-r2', 'e-r3'],
    };
    const resolved = resolveSelection(stops, selection);
    expect(resolved.run).toHaveLength(2);
    expect(resolved.current?.itemIds).toEqual(['e-r1', 'e-r2', 'e-r3']);
    // Its place in words spans both stops of the run.
    expect(
      selectionValueText(resolved.current!.at, resolved, stops, [lane('groups', marks)]),
    ).toMatch(/\. Stops 1 to 2 of 2$/);
    // Free time: nothing selected, said so.
    const free = resolveSelection(stops, null);
    expect(free).toEqual({ run: [], current: null });
    expect(selectionValueText(0, free, stops, [])).toMatch(/\. Nothing selected$/);
  });

  it('finds the stop holding a list event, newest first', () => {
    expect(stopHoldingItem(stops, ['e-r2', 'e-add'])).toBe(stops[1]);
    expect(stopHoldingItem(stops, ['nothing'])).toBeNull();
  });
});
