/**
 * @module sidepanel/components/panelTop/launchpad.reducer
 * @description The launchpad's state machine, as a pure reducer.
 *
 * The rules it holds (design handoff, "The mark menu / launchpad"):
 *
 * - The first keystroke enters **search mode**, and search mode is sticky for
 *   the rest of the menu session: clearing the box shows Recent, not the
 *   launchpad. Only closing resets it.
 * - Closing always resets the query, search mode and the highlight.
 * - The highlight moves across every result group as one list, clamped at both
 *   ends — never wrapping, never past the last row.
 * - A pointer leaving the chrome may close the menu only when nothing is being
 *   typed: not in search mode, the field unfocused, the query empty.
 *
 * Timers and focus are side effects and live in
 * {@link module:sidepanel/components/panelTop/useLaunchpad}.
 */

/** The launchpad's state. */
export interface LaunchpadState {
  /** Whether the menu is open. */
  open: boolean;
  /** The search box's value. */
  query: string;
  /** Sticky search mode: set by the first keystroke, cleared only by closing. */
  searching: boolean;
  /** Index of the highlighted result across all groups. Clamped on read too. */
  highlight: number;
  /** Whether the search field has focus — one of the three hover-close blockers. */
  inputFocused: boolean;
  /**
   * Bumped by an open that should move focus into the menu: the caret into the
   * search field (Enter or Space on the Menu button, ⌘K or Ctrl+K), or the section
   * on screen in the spine (Down on the Menu button). The hook moves focus to
   * {@link LaunchpadState.focusTarget} when it changes.
   */
  focusToken: number;
  /** Where the last bump of {@link LaunchpadState.focusToken} asked focus to go. */
  focusTarget: LaunchpadFocusTarget;
}

/** Where an open puts focus: the search field, or the section on screen in the spine. */
export type LaunchpadFocusTarget = 'search' | 'section';

/** Everything that can happen to the launchpad. */
export type LaunchpadAction =
  | { type: 'open'; focusSearch: boolean; focusSection?: boolean }
  | { type: 'close' }
  | { type: 'setQuery'; query: string }
  | { type: 'move'; delta: 1 | -1; count: number }
  | { type: 'inputFocus'; focused: boolean };

/** A closed launchpad with nothing typed. */
export const initialLaunchpadState: LaunchpadState = {
  open: false,
  query: '',
  searching: false,
  highlight: 0,
  inputFocused: false,
  focusToken: 0,
  focusTarget: 'search',
};

/** Clamp `index` into `[0, count - 1]`; `0` when there is nothing to highlight. */
export function clampHighlight(index: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, index));
}

/**
 * The launchpad reducer.
 *
 * @param state - Current state.
 * @param action - What happened.
 * @returns The next state; the same object when nothing changed.
 */
export function launchpadReducer(state: LaunchpadState, action: LaunchpadAction): LaunchpadState {
  switch (action.type) {
    case 'open': {
      const focusTarget: LaunchpadFocusTarget | null = action.focusSearch
        ? 'search'
        : action.focusSection
          ? 'section'
          : null;
      if (state.open && focusTarget === null) return state;
      return {
        ...state,
        open: true,
        focusToken: focusTarget ? state.focusToken + 1 : state.focusToken,
        focusTarget: focusTarget ?? state.focusTarget,
      };
    }
    case 'close': {
      // A closed menu already holds nothing but its focus state.
      if (!state.open && !state.inputFocused) return state;
      // Everything a session accumulated goes; the focus token keeps counting so
      // a later focus request is still a change.
      return { ...initialLaunchpadState, focusToken: state.focusToken };
    }
    case 'setQuery': {
      if (!state.open) return state;
      // Any change to the text — including clearing it — is a keystroke, and a
      // keystroke enters search mode for the rest of the session.
      return { ...state, query: action.query, searching: true, highlight: 0 };
    }
    case 'move': {
      if (!state.open || !state.searching) return state;
      const next = clampHighlight(
        clampHighlight(state.highlight, action.count) + action.delta,
        action.count,
      );
      return next === state.highlight ? state : { ...state, highlight: next };
    }
    case 'inputFocus': {
      if (state.inputFocused === action.focused) return state;
      return { ...state, inputFocused: action.focused };
    }
  }
}

/**
 * Whether a pointer leaving the chrome may start the close timer: the menu is
 * open and nobody is typing in it.
 */
export function mayCloseOnLeave(state: LaunchpadState): boolean {
  return state.open && !state.searching && !state.inputFocused && state.query === '';
}
