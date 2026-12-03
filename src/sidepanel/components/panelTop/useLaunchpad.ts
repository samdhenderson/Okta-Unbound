/**
 * @module sidepanel/components/panelTop/useLaunchpad
 * @description Drives the launchpad (the Menu button's menu): the
 * {@link module:sidepanel/components/panelTop/launchpad.reducer} plus the side
 * effects a reducer cannot hold — the pointer-leave timer, and focus.
 *
 * Opening is always a deliberate act: click the Menu button, or press Enter / Space on
 * it — the keyboard opens with the caret in the search field — or Down, which opens
 * with focus on the section on screen in the spine. ⌘K calls
 * `open({ focusSearch: true })` from the shell's one listener
 * (`useCommandPalette`). Hovering the button does not open it; the button answers a
 * hover with a wash (`MenuTrigger`).
 *
 * Closing: the pointer leaving the chrome closes it after
 * {@link LAUNCHPAD_LEAVE_GRACE_MS} unless someone is typing (see
 * `mayCloseOnLeave`), re-checked when the timer fires. Escape, ✕ and a pick call
 * `close()`. When focus was inside the menu — its column or its spine — closing hands
 * it back to the Menu button, so a keyboard user is never dropped on `<body>`.
 */
import React, { useCallback, useEffect, useReducer, useRef } from 'react';
import {
  clampHighlight,
  initialLaunchpadState,
  launchpadReducer,
  mayCloseOnLeave,
} from './launchpad.reducer';

/**
 * How long after the pointer leaves the chrome the menu waits before closing. A
 * threshold, not an animation, so it is a timer rather than a motion token —
 * the same call as `INTENT_DWELL_MS` in `useIntentPrefetch`.
 */
export const LAUNCHPAD_LEAVE_GRACE_MS = 340;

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
  /** Focus the section on screen, in the spine, once the menu is up. */
  focusSection?: boolean;
}

/** The spine's section on screen, or its first section when none is current. */
function sectionTarget(spine: HTMLElement | null): HTMLElement | null {
  return (
    spine?.querySelector<HTMLElement>('[role="menuitem"][aria-current="page"]') ??
    spine?.querySelector<HTMLElement>('[role="menuitem"]') ??
    null
  );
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
   * Callback ref for the Menu button, so closing can hand focus back to it. A callback
   * so any element type attaches without a cast.
   *
   * Destructure the result rather than passing `launchpad.attachMark` as a
   * `ref`: the React Compiler then treats the whole result as a ref, and every
   * other read of it in render fails `react-hooks/refs`.
   */
  attachMark: (element: HTMLElement | null) => void;
  /** Callback ref for the menu surface (`Launchpad`'s `menuRef` prop). */
  attachMenu: (element: HTMLElement | null) => void;
  /** Callback ref for the spine's section list (`LaunchpadSpine`'s `spineRef` prop). */
  attachSpine: (element: HTMLElement | null) => void;
  /** Callback ref for the search field (`Launchpad`'s `inputRef` prop). */
  attachInput: (element: HTMLInputElement | null) => void;
  /** Spread onto the Menu button. Click and keyboard only — a hover never opens the menu. */
  markHandlers: {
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
  /** Move focus to the search field — Left from the spine. */
  focusSearch: () => void;
  /** Move focus to the section on screen in the spine — Right off the end of the search text. */
  focusSection: () => void;
}

/**
 * Own the launchpad's open state, search mode, highlight, leave timer and focus.
 *
 * @param options - See {@link UseLaunchpadOptions}.
 * @returns See {@link UseLaunchpadResult}.
 */
export function useLaunchpad({ disabled = false }: UseLaunchpadOptions = {}): UseLaunchpadResult {
  const [state, dispatch] = useReducer(launchpadReducer, initialLaunchpadState);

  const markElement = useRef<HTMLElement | null>(null);
  const menuElement = useRef<HTMLElement | null>(null);
  const spineElement = useRef<HTMLElement | null>(null);
  const inputElement = useRef<HTMLInputElement | null>(null);
  const attachMark = useCallback((element: HTMLElement | null) => {
    markElement.current = element;
  }, []);
  const attachMenu = useCallback((element: HTMLElement | null) => {
    menuElement.current = element;
  }, []);
  const attachSpine = useCallback((element: HTMLElement | null) => {
    spineElement.current = element;
  }, []);
  const attachInput = useCallback((element: HTMLInputElement | null) => {
    inputElement.current = element;
  }, []);
  const focusSearch = useCallback(() => inputElement.current?.focus(), []);
  const focusSection = useCallback(() => sectionTarget(spineElement.current)?.focus(), []);

  // The timer reads state when it fires, not when it was armed: typing
  // during the leave grace must cancel the close.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLeave = useCallback(() => {
    if (leaveTimer.current !== null) clearTimeout(leaveTimer.current);
    leaveTimer.current = null;
  }, []);

  useEffect(() => clearLeave, [clearLeave]);

  const open = useCallback(
    (options: LaunchpadOpenOptions = {}) => {
      if (disabled) return;
      clearLeave();
      dispatch({
        type: 'open',
        focusSearch: options.focusSearch ?? false,
        focusSection: options.focusSection ?? false,
      });
    },
    [disabled, clearLeave],
  );

  const close = useCallback(() => {
    clearLeave();
    const active = document.activeElement;
    const focusWasInside = [menuElement.current, spineElement.current].some(
      (region) => region !== null && region.contains(active),
    );
    dispatch({ type: 'close' });
    if (focusWasInside) markElement.current?.focus();
  }, [clearLeave]);

  const toggle = useCallback(
    (options?: LaunchpadOpenOptions) => {
      if (stateRef.current.open) close();
      else open(options);
    },
    [open, close],
  );

  // Move focus where an open asked for it. The menu mounts in the same commit
  // that opens it, and the spine is always mounted, so both refs are attached
  // before this runs.
  const handledFocusToken = useRef(state.focusToken);
  useEffect(() => {
    if (!state.open || state.focusToken === handledFocusToken.current) return;
    handledFocusToken.current = state.focusToken;
    if (state.focusTarget === 'section') focusSection();
    else focusSearch();
  }, [state.open, state.focusToken, state.focusTarget, focusSearch, focusSection]);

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
    onClick: () => toggle(),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggle({ focusSearch: true });
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (stateRef.current.open) focusSection();
        else open({ focusSection: true });
      } else if (event.key === 'Escape' && stateRef.current.open) {
        event.preventDefault();
        close();
      }
    },
  };

  const chromeHandlers = {
    onPointerEnter: clearLeave,
    onPointerLeave: () => {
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
    attachSpine,
    attachInput,
    markHandlers,
    chromeHandlers,
    onInputFocusChange,
    focusSearch,
    focusSection,
  };
}
