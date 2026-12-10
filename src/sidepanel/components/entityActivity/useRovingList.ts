/**
 * @module sidepanel/components/entityActivity/useRovingList
 * @description Roving focus for an Activity list: the rows are one tab stop, and the arrow keys
 * (or `j`/`k`), `Home` and `End` move between them while `→`/`←` open and close a fold.
 *
 * @remarks
 * - A row is an `li[data-row-id]` whose first `button` is its main press; `Enter` there is the
 *   button's own click, so the hook never handles it.
 * - Only the cursor row keeps its links and chevron in the tab order, so a list of thousands is
 *   one stop, not one per link.
 * - Keys are read from a button inside a row; a link inside a sentence keeps the browser's keys.
 *
 * @see docs/ux-guidelines.md
 */
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';

/** One row in keyboard order. */
export interface RovingRow {
  id: string;
  kind: 'event' | 'fold' | 'member';
  /** A fold's open state. */
  open?: boolean;
  /** A member's fold, so `←` can go back to it. */
  parent?: string;
}

/** What a key does. */
export type RovingAction =
  | { type: 'move'; id: string }
  | { type: 'expand'; id: string }
  | { type: 'collapse'; id: string }
  | null;

/**
 * Decide what a key does from the row it was pressed on.
 *
 * @param key - `KeyboardEvent.key`.
 * @param rows - Every row, in order.
 * @param index - The row the key was pressed on.
 */
export function rovingAction(key: string, rows: readonly RovingRow[], index: number): RovingAction {
  const row = rows[index];
  if (!row) return null;
  const to = (next: number): RovingAction => {
    const target = rows[Math.min(rows.length - 1, Math.max(0, next))];
    return target.id === row.id ? null : { type: 'move', id: target.id };
  };
  switch (key) {
    case 'ArrowDown':
    case 'j':
      return to(index + 1);
    case 'ArrowUp':
    case 'k':
      return to(index - 1);
    case 'Home':
      return to(0);
    case 'End':
      return to(rows.length - 1);
    case 'ArrowRight':
      return row.kind === 'fold' && !row.open ? { type: 'expand', id: row.id } : null;
    case 'ArrowLeft':
      if (row.kind === 'fold' && row.open) return { type: 'collapse', id: row.id };
      return row.kind === 'member' && row.parent ? { type: 'move', id: row.parent } : null;
    default:
      return null;
  }
}

/** The row `li` for an id. */
export const rowOf = (root: HTMLElement | null, id: string) =>
  [...(root?.querySelectorAll<HTMLElement>('li[data-row-id]') ?? [])].find(
    (li) => li.dataset.rowId === id,
  );

/** Options for {@link useRovingList}. */
export interface RovingOptions {
  rows: readonly RovingRow[];
  onExpand: (id: string) => void;
  onCollapse: (id: string) => void;
  /** A key moved focus to another row (not a click or Tab). */
  onMove?: (id: string) => void;
}

/**
 * Roving focus over a list's rows.
 *
 * @returns A ref and handlers for the list's container, the cursor row, and `focusRow`.
 */
export function useRovingList({ rows, onExpand, onCollapse, onMove }: RovingOptions) {
  const container = useRef<HTMLDivElement | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const cursorId = rows.find((row) => row.id === cursor)?.id ?? rows[0]?.id ?? null;

  const focusRow = useCallback((id: string) => {
    rowOf(container.current, id)?.querySelector<HTMLElement>('button')?.focus();
  }, []);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.tagName !== 'BUTTON') return;
      const id = target.closest<HTMLElement>('li[data-row-id]')?.dataset.rowId;
      if (!id) return;
      const action = rovingAction(
        event.key,
        rows,
        rows.findIndex((row) => row.id === id),
      );
      if (!action) return;
      event.preventDefault();
      if (action.type === 'move') {
        setCursor(action.id);
        focusRow(action.id);
        onMove?.(action.id);
      } else if (action.type === 'expand') onExpand(action.id);
      else onCollapse(action.id);
    },
    [rows, focusRow, onExpand, onCollapse, onMove],
  );

  // Focus landing in a row (a click, or Tab from outside) makes it the cursor.
  const onFocus = useCallback((event: FocusEvent<HTMLElement>) => {
    const id = (event.target as HTMLElement).closest<HTMLElement>('li[data-row-id]')?.dataset.rowId;
    if (id) setCursor(id);
  }, []);

  // Everything focusable in a row but the cursor's leaves the tab order.
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    for (const el of root.querySelectorAll<HTMLElement>('li[data-row-id] :is(a, button)')) {
      const mine = el.closest<HTMLElement>('li[data-row-id]')?.dataset.rowId === cursorId;
      if (mine) el.removeAttribute('tabindex');
      else el.tabIndex = -1;
    }
  }, [cursorId, rows]);

  return { container, cursorId, onKeyDown, onFocus, focusRow, setCursor };
}
