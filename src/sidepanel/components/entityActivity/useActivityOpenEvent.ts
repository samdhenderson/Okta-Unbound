/**
 * @module sidepanel/components/entityActivity/useActivityOpenEvent
 * @description Which event an Activity pane's detail sheet shows: opened by a press, followed
 * by the arrow keys, stepped by the sheet's own buttons, and closed with focus back on its row.
 *
 * @remarks
 * - The list reports the event each drawn row opens, in order (`setOrder`), so a step is a move
 *   along what the reader sees. An event the list does not draw has no neighbours: both steps are off.
 * - Closing returns focus to the opened row, or to the list's one tab stop when the event was
 *   opened from elsewhere (the histogram) and has no row.
 *
 * @see docs/activity.md
 */
import { useCallback, useState, type RefObject } from 'react';

/** What {@link useActivityOpenEvent} exposes. */
export interface ActivityOpenEvent {
  /** The event the sheet shows; `null` when closed. */
  openId: string | null;
  /** A press: show this event, or close the sheet when it already shows it. */
  onOpen: (itemId: string) => void;
  /** Show this event (a key moved to its row, or the histogram asked for it). */
  show: (itemId: string) => void;
  /** Close the sheet and put focus back on the row. */
  close: () => void;
  /** Step to the event before (`-1`, up the list) or after (`1`). */
  step: (dir: 1 | -1) => void;
  canStepPrevious: boolean;
  canStepNext: boolean;
  /** The list's rows, in order, as the events they open. */
  setOrder: (order: readonly string[]) => void;
}

/** The button of the row the sheet shows, else of the list's tab stop. */
function rowToFocus(list: HTMLElement | null): HTMLElement | null {
  return (
    list?.querySelector<HTMLElement>('li[data-opened="true"] > button') ??
    list?.querySelector<HTMLElement>('li[data-row-id] > button:not([tabindex="-1"])') ??
    null
  );
}

/**
 * Hold the open event.
 *
 * @param list - The list's container, searched for the row to return focus to.
 */
export function useActivityOpenEvent(list: RefObject<HTMLElement | null>): ActivityOpenEvent {
  const [openId, setOpenId] = useState<string | null>(null);
  const [order, setOrder] = useState<readonly string[]>([]);

  const onOpen = useCallback((id: string) => setOpenId((was) => (was === id ? null : id)), []);
  const show = useCallback((id: string) => setOpenId(id), []);
  const close = useCallback(() => {
    // Before the state change: the opened row is still the one marked.
    const row = rowToFocus(list.current);
    setOpenId(null);
    row?.focus();
  }, [list]);

  const index = openId === null ? -1 : order.indexOf(openId);
  const step = useCallback(
    (dir: 1 | -1) => {
      const next = index < 0 ? undefined : order[index + dir];
      if (next !== undefined) setOpenId(next);
    },
    [index, order],
  );

  return {
    openId,
    onOpen,
    show,
    close,
    step,
    canStepPrevious: index > 0,
    canStepNext: index >= 0 && index < order.length - 1,
    setOrder,
  };
}
