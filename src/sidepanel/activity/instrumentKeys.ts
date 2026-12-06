/**
 * @module sidepanel/activity/instrumentKeys
 * @description What a key does on the Activity instrument's plot, as data, so
 * the keyboard model is tested without a browser.
 *
 * @remarks
 * - The plot is one slider and one tab stop. ←/→ (and ↓/↑) select the previous or
 *   next stop, passing a cluster in one press.
 * - Shift with an arrow moves the playhead an hour, and Page Up/Down a day. A move
 *   that lands exactly on a stop selects it. Otherwise the playhead stays in free time.
 * - Home and End go to the window's ends, in free time.
 * - Enter goes into the selected stop's readout. Escape clears the selection and keeps
 *   the playhead.
 *
 * @see docs/activity.md
 */
import { INSTRUMENT_KEY_STEPS } from './instrument';
import { stepStop, type InstrumentStop } from './instrumentStops';

/** What a key press asks for. */
export type InstrumentKeyAction =
  | { kind: 'select'; stop: InstrumentStop }
  | { kind: 'free'; at: number }
  | { kind: 'enter' }
  | { kind: 'clear' }
  /** Handled, nothing to do (an arrow at either end). */
  | { kind: 'none' };

/** What the plot knows when a key is pressed. */
export interface InstrumentKeyContext {
  stops: readonly InstrumentStop[];
  /** Keys of the stops selected now; empty in free time. */
  selected: readonly string[];
  at: number;
  since: number;
  until: number;
}

/** The stop whose time a move lands on, if any. */
const landsOn = (stops: readonly InstrumentStop[], at: number) =>
  stops.find((stop) => stop.at === at) ?? null;

/**
 * The action for a key, or `null` when the key is not the plot's (it passes
 * through, as do browser and system shortcuts).
 *
 * @param key - `KeyboardEvent.key`.
 * @param modifiers - Which modifiers are held.
 */
export function instrumentKeyAction(
  key: string,
  modifiers: { shift: boolean; other: boolean },
  context: InstrumentKeyContext,
): InstrumentKeyAction | null {
  if (modifiers.other) return null;
  const { stops, selected, at, since, until } = context;
  const free = (next: number): InstrumentKeyAction => {
    const clamped = Math.max(since, Math.min(until, next));
    const stop = landsOn(stops, clamped);
    return stop ? { kind: 'select', stop } : { kind: 'free', at: clamped };
  };
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowRight':
    case 'ArrowUp':
    case 'ArrowDown': {
      const direction = key === 'ArrowLeft' || key === 'ArrowDown' ? -1 : 1;
      if (modifiers.shift) return free(at + direction * INSTRUMENT_KEY_STEPS.hour);
      const next = stepStop(stops, selected, at, direction);
      return next ? { kind: 'select', stop: next } : { kind: 'none' };
    }
    case 'PageUp':
      return free(at + INSTRUMENT_KEY_STEPS.day);
    case 'PageDown':
      return free(at - INSTRUMENT_KEY_STEPS.day);
    case 'Home':
      return { kind: 'free', at: since };
    case 'End':
      return { kind: 'free', at: until };
    case 'Enter':
      return selected.length > 0 ? { kind: 'enter' } : null;
    case 'Escape':
      return selected.length > 0 ? { kind: 'clear' } : null;
    default:
      return null;
  }
}
