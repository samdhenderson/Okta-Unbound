import { describe, expect, it } from 'vitest';
import {
  clampHighlight,
  initialLaunchpadState,
  launchpadReducer,
  mayCloseOnLeave,
  type LaunchpadAction,
  type LaunchpadState,
} from './launchpad.reducer';

/** Run a sequence of actions from the initial state. */
function run(...actions: LaunchpadAction[]): LaunchpadState {
  return actions.reduce(launchpadReducer, initialLaunchpadState);
}

const OPEN: LaunchpadAction = { type: 'open', focusSearch: false };

describe('launchpadReducer', () => {
  describe('open', () => {
    it('opens a closed menu without requesting focus', () => {
      const state = run(OPEN);
      expect(state.open).toBe(true);
      expect(state.focusToken).toBe(0);
    });

    it('requests focus in the field when opened from the keyboard', () => {
      const state = run({ type: 'open', focusSearch: true });
      expect(state.focusToken).toBe(1);
      expect(state.focusTarget).toBe('search');
    });

    it('requests focus on the section on screen when opened with Down', () => {
      const state = run({ type: 'open', focusSearch: false, focusSection: true });
      expect(state.focusToken).toBe(1);
      expect(state.focusTarget).toBe('section');
    });

    it('is a no-op on an already-open menu when no focus is asked for', () => {
      const opened = run(OPEN);
      expect(launchpadReducer(opened, OPEN)).toBe(opened);
    });

    it('requests focus again on an open menu (⌘K while it is already open)', () => {
      const state = run(OPEN, { type: 'open', focusSearch: true });
      expect(state.open).toBe(true);
      expect(state.focusToken).toBe(1);
    });
  });

  describe('search mode', () => {
    it('enters search mode on the first keystroke', () => {
      const state = run(OPEN, { type: 'setQuery', query: 'e' });
      expect(state.searching).toBe(true);
      expect(state.query).toBe('e');
    });

    it('stays in search mode when the box is cleared', () => {
      const state = run(OPEN, { type: 'setQuery', query: 'eng' }, { type: 'setQuery', query: '' });
      expect(state.query).toBe('');
      expect(state.searching).toBe(true);
    });

    it('ignores typing into a closed menu', () => {
      expect(run({ type: 'setQuery', query: 'eng' })).toBe(initialLaunchpadState);
    });

    it('resets the highlight to the top row on every keystroke', () => {
      const state = run(
        OPEN,
        { type: 'setQuery', query: 'e' },
        { type: 'move', delta: 1, count: 5 },
        { type: 'move', delta: 1, count: 5 },
        { type: 'setQuery', query: 'en' },
      );
      expect(state.highlight).toBe(0);
    });
  });

  describe('highlight', () => {
    const searchingState = run(OPEN, { type: 'setQuery', query: 'e' });

    it('moves down and up across the flattened rows', () => {
      let state = launchpadReducer(searchingState, { type: 'move', delta: 1, count: 3 });
      expect(state.highlight).toBe(1);
      state = launchpadReducer(state, { type: 'move', delta: 1, count: 3 });
      expect(state.highlight).toBe(2);
      state = launchpadReducer(state, { type: 'move', delta: -1, count: 3 });
      expect(state.highlight).toBe(1);
    });

    it('clamps at the last row instead of wrapping', () => {
      let state = searchingState;
      for (let i = 0; i < 5; i += 1) {
        state = launchpadReducer(state, { type: 'move', delta: 1, count: 3 });
      }
      expect(state.highlight).toBe(2);
    });

    it('clamps at the first row instead of wrapping', () => {
      const state = launchpadReducer(searchingState, { type: 'move', delta: -1, count: 3 });
      expect(state).toBe(searchingState);
      expect(state.highlight).toBe(0);
    });

    it('stays at zero with no rows', () => {
      const state = launchpadReducer(searchingState, { type: 'move', delta: 1, count: 0 });
      expect(state.highlight).toBe(0);
    });

    it('re-clamps against a list that shrank before moving', () => {
      let state = searchingState;
      for (let i = 0; i < 4; i += 1) {
        state = launchpadReducer(state, { type: 'move', delta: 1, count: 10 });
      }
      expect(state.highlight).toBe(4);
      // The results narrowed to two rows; Up lands on the first, not on row 3.
      state = launchpadReducer(state, { type: 'move', delta: -1, count: 2 });
      expect(state.highlight).toBe(0);
    });

    it('does not move outside search mode', () => {
      const opened = run(OPEN);
      expect(launchpadReducer(opened, { type: 'move', delta: 1, count: 3 })).toBe(opened);
    });
  });

  describe('close', () => {
    it('resets the query, search mode, highlight and focus state', () => {
      const state = run(
        { type: 'open', focusSearch: true },
        { type: 'inputFocus', focused: true },
        { type: 'setQuery', query: 'eng' },
        { type: 'move', delta: 1, count: 4 },
        { type: 'close' },
      );
      expect(state).toEqual({ ...initialLaunchpadState, focusToken: 1 });
    });

    it('brings the launchpad back, not search mode, on the next open', () => {
      const state = run(OPEN, { type: 'setQuery', query: 'eng' }, { type: 'close' }, OPEN);
      expect(state.searching).toBe(false);
      expect(state.query).toBe('');
    });

    it('is a no-op on a closed menu', () => {
      expect(run({ type: 'close' })).toBe(initialLaunchpadState);
    });
  });

  describe('inputFocus', () => {
    it('tracks focus and returns the same state when unchanged', () => {
      const focused = run(OPEN, { type: 'inputFocus', focused: true });
      expect(focused.inputFocused).toBe(true);
      expect(launchpadReducer(focused, { type: 'inputFocus', focused: true })).toBe(focused);
    });
  });
});

describe('mayCloseOnLeave', () => {
  it('allows a close for an open, idle menu', () => {
    expect(mayCloseOnLeave(run(OPEN))).toBe(true);
  });

  it('blocks a close for a closed menu', () => {
    expect(mayCloseOnLeave(initialLaunchpadState)).toBe(false);
  });

  it('blocks a close while the field has focus', () => {
    expect(mayCloseOnLeave(run(OPEN, { type: 'inputFocus', focused: true }))).toBe(false);
  });

  it('blocks a close in search mode, even with the box cleared', () => {
    const state = run(OPEN, { type: 'setQuery', query: 'x' }, { type: 'setQuery', query: '' });
    expect(mayCloseOnLeave(state)).toBe(false);
  });

  it('blocks a close with a non-empty query', () => {
    const state: LaunchpadState = { ...run(OPEN), query: 'eng', searching: false };
    expect(mayCloseOnLeave(state)).toBe(false);
  });
});

describe('clampHighlight', () => {
  it.each([
    [-3, 4, 0],
    [0, 4, 0],
    [3, 4, 3],
    [9, 4, 3],
    [5, 0, 0],
  ])('clamps %i into %i rows as %i', (index, count, expected) => {
    expect(clampHighlight(index, count)).toBe(expected);
  });
});
