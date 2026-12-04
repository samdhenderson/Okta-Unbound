/**
 * Unit tests for the Activity instrument's keyboard model: stop to stop by
 * arrow, free time by Shift, page and end keys, Enter in and Escape out.
 */
import { describe, it, expect } from 'vitest';
import type { InstrumentLane } from './instrument';
import { instrumentKeyAction, type InstrumentKeyContext } from './instrumentKeys';
import { instrumentStops } from './instrumentStops';

const SINCE = 0;
const UNTIL = 10 * 3_600_000;
const HOUR = 3_600_000;

const LANES: InstrumentLane[] = [
  {
    key: 'a',
    label: 'A',
    marks: [
      { kind: 'point', key: 'one', itemIds: [], at: 2 * HOUR, tone: 'primary', label: 'One' },
      { kind: 'point', key: 'two', itemIds: [], at: 6 * HOUR, tone: 'primary', label: 'Two' },
    ],
  },
];
const stops = instrumentStops(LANES, (t) => (t / UNTIL) * 300);
const ctx = (over: Partial<InstrumentKeyContext>): InstrumentKeyContext => ({
  stops,
  selected: [],
  at: 4 * HOUR,
  since: SINCE,
  until: UNTIL,
  ...over,
});
const press = (key: string, over: Partial<InstrumentKeyContext> = {}, shift = false) =>
  instrumentKeyAction(key, { shift, other: false }, ctx(over));

describe('instrumentKeyAction', () => {
  it('goes stop to stop by arrow, from free time or a selection', () => {
    expect(press('ArrowRight')).toEqual({ kind: 'select', stop: stops[1] });
    expect(press('ArrowLeft')).toEqual({ kind: 'select', stop: stops[0] });
    expect(press('ArrowLeft', { selected: [stops[1].key], at: 6 * HOUR })).toEqual({
      kind: 'select',
      stop: stops[0],
    });
    expect(press('ArrowRight', { selected: [stops[1].key], at: 6 * HOUR })).toEqual({
      kind: 'none',
    });
  });

  it('moves an hour in free time with Shift, selecting a stop only when it lands on one', () => {
    expect(press('ArrowRight', {}, true)).toEqual({ kind: 'free', at: 5 * HOUR });
    expect(press('ArrowRight', { at: 5 * HOUR }, true)).toEqual({ kind: 'select', stop: stops[1] });
  });

  it('moves a day, clamped, and to either end', () => {
    expect(press('PageUp')).toEqual({ kind: 'free', at: UNTIL });
    expect(press('PageDown')).toEqual({ kind: 'free', at: SINCE });
    expect(press('Home')).toEqual({ kind: 'free', at: SINCE });
    expect(press('End')).toEqual({ kind: 'free', at: UNTIL });
  });

  it('goes into a selection with Enter and clears it with Escape, and only then', () => {
    expect(press('Enter', { selected: [stops[0].key] })).toEqual({ kind: 'enter' });
    expect(press('Escape', { selected: [stops[0].key] })).toEqual({ kind: 'clear' });
    expect(press('Enter')).toBeNull();
    expect(press('Escape')).toBeNull();
  });

  it('leaves other keys and modified keys to the browser', () => {
    expect(press('a')).toBeNull();
    expect(instrumentKeyAction('ArrowRight', { shift: false, other: true }, ctx({}))).toBeNull();
  });
});
