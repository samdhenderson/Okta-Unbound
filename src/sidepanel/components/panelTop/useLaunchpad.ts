/**
 * @module sidepanel/components/panelTop/useLaunchpad
 * @description Drives the launchpad (the mark menu): the
 * {@link module:sidepanel/components/panelTop/launchpad.reducer} plus the side
 * effects a reducer cannot hold — the hover-intent and pointer-leave timers, and
 * focus.
 *
 * Opening: hover the mark for {@link LAUNCHPAD_OPEN_INTENT_MS} (cancelled if the
 * pointer leaves first), click it, or press Enter / Space on it — the keyboard
 * opens with the caret in the search field. ⌘K calls `open({ focusSearch: true })`
 * from the shell's one listener (`useCommandPalette`).
 *
 * Closing: the pointer leaving the chrome closes it after
 * {@link LAUNCHPAD_LEAVE_GRACE_MS} unless someone is typing (see
 * `mayCloseOnLeave`), re-checked when the timer fires. Escape, ✕ and a pick call
 * `close()`. When focus was inside the menu, closing hands it back to the mark,
 * so a keyboard user is never dropped on `<body>`.
 */
import React, { useCallback, useEffect, useReducer, useRef } from 'react';
import {
  clampHighlight,
  initialLaunchpadState,
  launchpadReducer,
  mayCloseOnLeave,
} from './launchpad.reducer';

/**
 * How long the pointer must rest on the mark before the menu opens. A
 * threshold, not an animation, so it is a timer rather than a motion token —
 * the same call as `INTENT_DWELL_MS` in `useIntentPrefetch`.
 */
export const LAUNCHPAD_OPEN_INTENT_MS = 120;

/** How long after the pointer leaves the chrome the menu waits before closing. */
export const LAUNCHPAD_LEAVE_GRACE_MS = 260;

/** Options for {@link useLaunchpad}. */
export interface UseLaunchpadOptions {
  /**
   * Blocks every way of opening — set until the first-run intro has finished.
   * An already-open menu is left alone.
   */
  disabled?: boolean;
}

/** How a caller opens the menu. */
export interface LaunchpadOpenOptions {
  /** Put the caret in the search field once the menu is up. */
  focusSearch?: boolean;
}

/** What {@link useLaunchpad} returns. */
export interface UseLaunchpadResult {
  /** Whether the menu is open. */
  isOpen: boolean;
  /** The search box's value. */
  query: string;
  /** Sticky search mode — results instead of the launchpad until close. */
  searching: boolean;
  /** The highlighted index, clamped to a list of `count` rows. */
  highlightFor: (count: number) => number;
  /** Open the menu. A no-op while `disabled`. */
  open: (options?: LaunchpadOpenOptions) => void;
  /** Close the menu and reset its query, search mode and highlight. */
  close: () => void;
  /** Open if closed, close if open. */
  toggle: (options?: LaunchpadOpenOptions) => void;
  /** Set the query; the first call of a session enters search mode. */
  setQuery: (query: string) => void;
  /** Move the highlight by one across `count` rows, clamped. */
  moveHighlight: (delta: 1 | -1, count: number) => void;
  /**
   * Callback ref for the mark, so closing can hand focus back to it. A callback
   * so any element type attaches without a cast.
   *
   * Destructure the result rather than passing `launchpad.attachMark` as a
   * `ref`: the React Compiler then treats the whole result as a ref, and every
   * other read of it in render fails `react-hooks/refs`.
   */
  attachMark: (element: HTMLElement | null) => void;
  /** Callback ref for the menu surface (`Launchpad`'s `menuRef` prop). */
  attachMenu: (element: HTMLElement | null) => void;
  /** Callback ref for the search field (`Launchpad`'s `inputRef` prop). */
  attachInput: (element: HTMLInputElement | null) => void;
  /** Spread onto the mark. */
  markHandlers: {
    onPointerEnter: () => void;
    onPointerLeave: () => void;
    onClick: () => void;
    onKeyDown: (event: React.KeyboardEvent) => void;
  };
  /** Spread onto the whole chrome surface — the region pointer-leave measures. */
  chromeHandlers: {
    onPointerEnter: () => void;
    onPointerLeave: () => void;
  };
  /** Hand to `Launchpad`'s `onInputFocusChange`. */
  onInputFocusChange: (focused: boolean) => void;
}

/**
 * Own the launchpad's open state, search mode, highlight, timers and focus.
 *
 * @param options - See {@link UseLaunchpadOptions}.
 * @returns See {@link UseLaunchpadResult}.
 */
export function useLaunchpad({ disabled = false }: UseLaunchpadOptions = {}): UseLaunchpadResult {
  const [state, dispatch] = useReducer(launchpadReducer, initialLaunchpadState);

  const markElement = useRef<HTMLElement | null>(null);
  const menuElement = useRef<HTMLElement | null>(null);
  const inputElement = useRef<HTMLInputElement | null>(null);
  const attachMark = useCallback((element: HTMLElement | null) => {
    markElement.current = element;
  }, []);
  const attachMenu = useCallback((element: HTMLElement | null) => {
    menuElement.current = element;
  }, []);
  const attachInput = useCallback((element: HTMLInputElement | null) => {
    inputElement.current = element;
  }, []);

  // The timers read state when they fire, not when they were armed: typing
  // during the leave grace must cancel the close.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const intentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearIntent = useCallback(() => {
    if (intentTimer.current !== null) clearTimeout(intentTimer.current);
    intentTimer.current = null;
  }, []);

  const clearLeave = useCallback(() => {
    if (leaveTimer.current !== null) clearTimeout(leaveTimer.current);
    leaveTimer.current = null;
  }, []);

  useEffect(
    () => () => {
      clearIntent();
      clearLeave();
    },
    [clearIntent, clearLeave],
  );

  const open = useCallback(
    (options: LaunchpadOpenOptions = {}) => {
      if (disabled) return;
      clearIntent();
      clearLeave();
      dispatch({ type: 'open', focusSearch: options.focusSearch ?? false });
    },
    [disabled, clearIntent, clearLeave],
  );

  const close = useCallback(() => {
    clearIntent();
    clearLeave();
    const menu = menuElement.current;
    const focusWasInside = menu !== null && menu.contains(document.activeElement);
    dispatch({ type: 'close' });
    if (focusWasInside) markElement.current?.focus();
  }, [clearIntent, clearLeave]);

  const toggle = useCallback(
    (options?: LaunchpadOpenOptions) => {
      if (stateRef.current.open) close();
      else open(options);
    },
    [open, close],
  );

  // Put the caret in the field when an open asked for it. The menu mounts in the
  // same commit that opens it, so its input ref is attached before this runs.
  const handledFocusToken = useRef(state.focusToken);
  useEffect(() => {
    if (!state.open || state.focusToken === handledFocusToken.current) return;
    handledFocusToken.current = state.focusToken;
    inputElement.current?.focus();
  }, [state.open, state.focusToken]);

  const setQuery = useCallback((query: string) => dispatch({ type: 'setQuery', query }), []);

  const moveHighlight = useCallback(
    (delta: 1 | -1, count: number) => dispatch({ type: 'move', delta, count }),
    [],
  );

  const highlightFor = useCallback(
    (count: number) => clampHighlight(state.highlight, count),
    [state.highlight],
  );

  const onInputFocusChange = useCallback(
    (focused: boolean) => dispatch({ type: 'inputFocus', focused }),
    [],
  );

  const markHandlers = {
    onPointerEnter: () => {
      if (disabled || stateRef.current.open) return;
      clearIntent();
      intentTimer.current = setTimeout(() => {
        intentTimer.current = null;
        open();
      }, LAUNCHPAD_OPEN_INTENT_MS);
    },
    onPointerLeave: clearIntent,
    onClick: () => toggle(),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggle({ focusSearch: true });
      } else if (event.key === 'Escape' && stateRef.current.open) {
        event.preventDefault();
        close();
      }
    },
  };

  const chromeHandlers = {
    onPointerEnter: clearLeave,
    onPointerLeave: () => {
      clearIntent();
      clearLeave();
      if (!mayCloseOnLeave(stateRef.current)) return;
      leaveTimer.current = setTimeout(() => {
        leaveTimer.current = null;
        if (mayCloseOnLeave(stateRef.current)) close();
      }, LAUNCHPAD_LEAVE_GRACE_MS);
    },
  };

  return {
    isOpen: state.open,
    query: state.query,
    searching: state.searching,
    highlightFor,
    open,
    close,
    toggle,
    setQuery,
    moveHighlight,
    attachMark,
    attachMenu,
    attachInput,
    markHandlers,
    chromeHandlers,
    onInputFocusChange,
  };
}
