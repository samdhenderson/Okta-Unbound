/**
 * @module sidepanel/hooks/usePanelHistory
 * @description The panel's way back: a memory-only stack of the places the reader
 * left, across every section.
 *
 * A **place** is the active tab plus the rung it is on, read from the address the
 * active tab's `PageHeader` publishes (`PanelAddress.place`). The history is fed by
 * those publications, so every way of moving — a crumb, a row, a cross-section link,
 * the launchpad, the Okta-tab offer — is recorded without any of them knowing.
 *
 * **Only a place the reader acted in is recorded.** A cross-section link passes
 * through the destination tab's old rung (and, for Users, its search root) for a
 * render or two before the deep link lands; recording those would make Back stop
 * at a page the reader never saw. So a gesture inside the panel (a pointer-down or
 * a key-down, captured at the shell) *arms* the place on screen, and only an armed
 * place is pushed when the reader leaves it. The chain of rungs a deep link passes
 * through is never armed, so it is never recorded.
 *
 * **Back pops and never pushes.** There is no Forward: the place Back leaves is
 * dropped, the way a browser's Back would drop it if Forward did not exist.
 *
 * Held in React state and nowhere else — never `chrome.storage`, never IndexedDB.
 * A closed panel starts with no history. Nothing here logs.
 */
import { useCallback, useEffect, useReducer } from 'react';
import type { PanelAddress } from '../contexts/PanelAddressContext';
import type { TabType } from '../tabs';

/** How many places Back can return through. Older ones fall off the bottom. */
export const PANEL_HISTORY_LIMIT = 50;

/** One place the panel has been. */
export interface PanelPlace {
  /** Identity: the tab and its rung. Two places with one key are the same place. */
  key: string;
  /** The section the place is in. */
  tabId: TabType;
  /** What Back calls it: the entity's name, the pushed view's, or the section's. */
  label: string;
  /** Puts the tab's view stack back on this rung. Absent for a tab with no stack. */
  restore?: () => void;
}

/** The history's state. */
export interface PanelHistoryState {
  /** Places left, oldest first. The last is where Back goes. */
  entries: readonly PanelPlace[];
  /** The place on screen, or `null` before any address is published. */
  current: PanelPlace | null;
  /** Whether the reader has acted in {@link PanelHistoryState.current}. */
  armed: boolean;
}

/** What changes the history. */
export type PanelHistoryAction =
  /** The active tab published an address. */
  | { type: 'arrive'; place: PanelPlace }
  /** The reader acted inside the panel. */
  | { type: 'arm' }
  /** Back was pressed; the caller navigates to the popped place. */
  | { type: 'back' };

/** The empty history. */
export const initialPanelHistory: PanelHistoryState = { entries: [], current: null, armed: false };

/**
 * The place an address describes.
 *
 * @param address - The active tab's published address.
 */
export function placeOf(address: PanelAddress): PanelPlace {
  return {
    key: `${address.tabId}|${address.place ?? ''}`,
    tabId: address.tabId,
    label: address.name ?? address.current ?? address.section,
    restore: address.restore,
  };
}

/** The entries with the top one dropped, skipping any that name `current`. */
function popTo(entries: readonly PanelPlace[], current: PanelPlace | null) {
  let end = entries.length;
  while (end > 0 && entries[end - 1].key === current?.key) end -= 1;
  return entries.slice(0, end);
}

/**
 * The history's reducer — pure, so every transition is testable without React.
 *
 * @param state - The history now.
 * @param action - See {@link PanelHistoryAction}.
 */
export function panelHistoryReducer(
  state: PanelHistoryState,
  action: PanelHistoryAction,
): PanelHistoryState {
  switch (action.type) {
    case 'arm':
      return state.armed || !state.current ? state : { ...state, armed: true };
    case 'back': {
      const entries = popTo(state.entries, state.current);
      if (entries.length === 0) return state;
      // The place Back leaves is not recorded: disarm it, so arriving at the target
      // pushes nothing.
      return { ...state, entries: entries.slice(0, -1), armed: false };
    }
    case 'arrive': {
      const { place } = action;
      // The same place again — a name that finished loading, a fresh restore — is
      // an update to the place on screen, not a move.
      if (state.current?.key === place.key) return { ...state, current: place };
      const top = state.entries.at(-1);
      const leaving = state.armed && state.current !== null && top?.key !== state.current.key;
      const entries = leaving ? [...state.entries, state.current as PanelPlace] : state.entries;
      return {
        entries: entries.slice(-PANEL_HISTORY_LIMIT),
        current: place,
        armed: false,
      };
    }
  }
}

/**
 * Where Back goes from `state`, or `null` when there is nowhere to go.
 *
 * @param state - The history now.
 */
export function backTarget(state: PanelHistoryState): PanelPlace | null {
  return popTo(state.entries, state.current).at(-1) ?? null;
}

/** Options for {@link usePanelHistory}. */
export interface UsePanelHistoryOptions {
  /** The active tab's published address, or `null` between publications. */
  address: PanelAddress | null;
  /** Show a section — the shell's tab change. */
  onNavigate: (tabId: TabType) => void;
}

/** What {@link usePanelHistory} returns. */
export interface UsePanelHistoryResult {
  /** Where Back goes, or `null` — Back is then omitted, not disabled. */
  target: PanelPlace | null;
  /** Go back one place: show its section, then put its rung back. */
  back: () => void;
  /** Mark the place on screen as acted in. Wire to the shell's gesture capture. */
  arm: () => void;
}

/**
 * Run the panel's history. Mount once, where the published address is readable.
 *
 * @param options - See {@link UsePanelHistoryOptions}.
 */
export function usePanelHistory({
  address,
  onNavigate,
}: UsePanelHistoryOptions): UsePanelHistoryResult {
  const [state, dispatch] = useReducer(panelHistoryReducer, initialPanelHistory);

  // A null address is the gap between one tab withdrawing and the next publishing;
  // it is not a place.
  const place = address ? placeOf(address) : null;
  const { key = null, tabId, label, restore } = place ?? {};
  useEffect(() => {
    if (key === null || tabId === undefined || label === undefined) return;
    dispatch({ type: 'arrive', place: { key, tabId, label, restore } });
  }, [key, tabId, label, restore]);

  const target = backTarget(state);
  const back = useCallback(() => {
    if (!target) return;
    dispatch({ type: 'back' });
    // One event, so React commits the section and the rung together.
    onNavigate(target.tabId);
    target.restore?.();
  }, [target, onNavigate]);

  const arm = useCallback(() => dispatch({ type: 'arm' }), []);

  return { target, back, arm };
}
