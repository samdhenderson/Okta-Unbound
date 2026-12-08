/**
 * @module sidepanel/components/panelTop/SectionSwitcher
 * @description The path field's section switcher: every section and where its tab was left,
 * drawn inside the path field as it grows open.
 *
 * @remarks
 * - A row goes back to where that section's tab was left, as Go to does. A tab with nothing open
 *   (at its root, or never opened) shows a dash, and its row goes to the section's root, which
 *   loses nothing.
 * - Going to the root of a tab with a page open pops its stack, so it is the row's secondary
 *   action: a up-a-level glyph (↰) in the leading column, under the path field's Back, shown on hover or
 *   focus.
 * - The current section is the one dark row, inset like the hover wash. It is not a control (it
 *   is the page on screen), but its up-a-level glyph (↰), always shown, is the way up to its root.
 * - ↑ and ↓ move between rows and wrap, Home and End jump, ← and → move between a row's glyph
 *   and the row. Escape, a press outside or tabbing out closes it, and focus goes back to the
 *   trigger.
 *
 * @see docs/page-shell.md
 */
import React, { useRef, useState } from 'react';
import { IconButton, WashButton } from '../shared';
import Icon from '../shared/Icon';
import { useDismissable } from '../shared/useDismissable';
import { useFocusReturn } from '../shared/useFocusReturn';
import type { TabType } from '../../tabs';
import type { SwitcherRow } from './sectionSwitcherModel';

/** Props for {@link SectionSwitcher}. */
export interface SectionSwitcherProps {
  /** The region's DOM id: the trigger's `aria-controls`. */
  id: string;
  /** Whether the switcher is open. Closed, it is collapsed and inert. */
  open: boolean;
  /** One row per section. */
  rows: SwitcherRow[];
  /** Go to a section's root. */
  onGoToRoot: (tab: TabType) => void;
  /** Go back to where a section's tab was left. */
  onResume: (tab: TabType) => void;
  /** Close the switcher. */
  onClose: () => void;
  /** The control that opens it: focus returns there, and a press on it is not "outside". */
  triggerRef: React.RefObject<HTMLElement | null>;
}

/** Which of a row's two controls focus aims for. */
type Column = 'list' | 'row';

const LIST_CELL = '[data-cell="list"] button';
const isListCell = (el: Element | null) => Boolean(el?.closest('[data-cell="list"]'));

/** A row's control in `column`, else its other one. */
function cellOf(row: Element, column: Column): HTMLElement | undefined {
  const list = row.querySelector<HTMLElement>(LIST_CELL) ?? undefined;
  const main = [...row.querySelectorAll<HTMLElement>('button')].find((b) => !isListCell(b));
  return column === 'list' ? (list ?? main) : (main ?? list);
}

/**
 * Move focus for an arrow, Home or End key. `column` is the control a move between
 * rows aims for, set by the last ← or →.
 *
 * @returns The column now aimed for, or `null` when `key` is no move.
 */
function moveFocus(list: HTMLElement, key: string, column: Column): Column | null {
  const rows = [...list.querySelectorAll('li')].filter((row) => row.querySelector('button'));
  const at = rows.findIndex((row) => row.contains(document.activeElement));
  if (at < 0 || rows.length === 0) return null;
  const n = rows.length;
  const go = (row: Element, aim: Column) => {
    cellOf(row, aim)?.focus();
    return aim;
  };
  switch (key) {
    case 'ArrowLeft':
      return go(rows[at], 'list');
    case 'ArrowRight':
      return go(rows[at], 'row');
    case 'ArrowUp':
      return go(rows[(at - 1 + n) % n], column);
    case 'ArrowDown':
      return go(rows[(at + 1) % n], column);
    case 'Home':
      return go(rows[0], column);
    case 'End':
      return go(rows[n - 1], column);
    default:
      return null;
  }
}

/**
 * The row's visible content: the section's glyph and name, then where its tab was left.
 * `closing` previews the way up: the page is about to be closed.
 */
const RowContent: React.FC<{ row: SwitcherRow; closing: boolean }> = ({ row, closing }) => {
  const muted = row.isCurrent ? 'text-neutral-400' : 'text-neutral-500';
  return (
    <>
      <Icon type={row.icon} size="xs" className={`shrink-0 ${muted}`} />
      <span className={`shrink-0 ${row.isCurrent ? 'font-semibold' : ''}`}>{row.label}</span>
      {row.place === null ? (
        <span
          aria-hidden="true"
          className={row.isCurrent ? 'text-neutral-500' : 'text-neutral-400'}
        >
          —
        </span>
      ) : (
        <>
          {/* The `›` and the X share one spot and crossfade: the X says the page goes. */}
          <span className="grid size-4 shrink-0 place-items-center">
            <Icon
              type="chevron-right"
              size="xs"
              className={`col-start-1 row-start-1 ${muted} transition-[opacity,scale] duration-(--dur-quick) ease-(--ease-standard) ${
                closing ? 'scale-50 opacity-0' : ''
              }`}
            />
            {/* A solid disc, so the X stands out on the white rows and the dark one alike. */}
            <span
              className={`col-start-1 row-start-1 grid size-4 place-items-center rounded-full bg-danger text-white transition-[opacity,scale] duration-(--dur-quick) ease-(--ease-standard) ${
                closing ? '' : 'scale-50 opacity-0'
              }`}
            >
              <Icon type="close" size="xs" />
            </span>
          </span>
          {/* Struck through, drawn left to right, while the way up is previewed. */}
          <span
            className={`relative truncate transition-colors duration-(--dur-quick) ease-(--ease-standard) ${
              closing ? (row.isCurrent ? 'text-neutral-300' : 'text-neutral-500') : ''
            }`}
          >
            {row.place}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-0 top-1/2 h-px origin-left bg-current transition-transform duration-(--dur-move) ease-(--ease-standard) ${
                closing ? 'scale-x-100' : 'scale-x-0'
              }`}
            />
          </span>
        </>
      )}
    </>
  );
};

/** The section switcher. */
const SectionSwitcher: React.FC<SectionSwitcherProps> = ({
  id,
  open,
  rows,
  onGoToRoot,
  onResume,
  onClose,
  triggerRef,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<React.ComponentRef<'ul'>>(null);
  // The control ↑ and ↓ aim for, set by the last ← or →.
  const column = useRef<Column>('row');
  // The row whose way up is under the pointer or focus, previewed on the row.
  const [upPreview, setUpPreview] = useState<TabType | null>(null);
  const { onKeyDown: dismissOnKey, onBlur } = useDismissable(open, {
    containerRef,
    triggerRef,
    onDismiss: onClose,
  });
  useFocusReturn(open, {
    containerRef,
    returnTo: triggerRef,
    // The top row, a way in: never the current row's way up, which pops the page on screen.
    initialFocus: () => {
      column.current = 'row';
      const first = [...(listRef.current?.querySelectorAll('li') ?? [])].find((row) =>
        row.querySelector('button'),
      );
      return first ? cellOf(first, 'row') : undefined;
    },
    preventScroll: true,
  });

  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const aimed = listRef.current ? moveFocus(listRef.current, event.key, column.current) : null;
    if (aimed !== null) {
      column.current = aimed;
      event.preventDefault();
      return;
    }
    dismissOnKey(event);
  };

  const pick = (go: (tab: TabType) => void, tab: TabType) => () => {
    onClose();
    go(tab);
  };

  return (
    <div
      ref={containerRef}
      id={id}
      inert={!open}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      data-open={open}
      // Closing is one step quicker than opening (docs/motion.md).
      className="disclose data-[open=false]:duration-(--dur-quick) data-[open=false]:ease-(--ease-exit)"
    >
      <nav aria-label="Sections">
        <div aria-hidden="true" className="mx-2 border-t border-neutral-100" />
        {/* Capped at the panel below the 96px panel top (7rem leaves the field's own path row
            and a margin), so a short panel scrolls the rows. */}
        <ul ref={listRef} className="max-h-[calc(100vh-7rem)] overflow-y-auto py-1">
          {rows.map((row) => {
            const canGoUp = row.place !== null;
            const closing = canGoUp && upPreview === row.tabId;
            const preview = (on: boolean) => () =>
              setUpPreview((was) => (on ? row.tabId : was === row.tabId ? null : was));
            return (
              <li key={row.tabId} className="group relative flex items-center">
                {row.isCurrent && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-1 rounded-md transition-colors duration-(--dur-quick) ease-(--ease-standard) ${
                      closing ? 'bg-neutral-700' : 'bg-neutral-900'
                    }`}
                  />
                )}
                {/* Lined up under the path field's Back. Hovering or focusing it previews the
                    way up on the row: this column darkens, the rest lightens, `›` becomes X. */}
                <span
                  data-cell="list"
                  onPointerEnter={preview(true)}
                  onPointerLeave={preview(false)}
                  onFocus={preview(true)}
                  onBlur={preview(false)}
                  className="relative flex w-8 shrink-0 justify-center"
                >
                  {canGoUp && (
                    <IconButton
                      variant="bare"
                      label={`Close ${row.place} and go to the ${row.label} list`}
                      onClick={pick(onGoToRoot, row.tabId)}
                      className={`size-7 rounded-md transition-[opacity,background-color,color] duration-(--dur-quick) ease-(--ease-standard) ${
                        row.isCurrent
                          ? `${closing ? 'bg-neutral-600 text-white' : 'text-neutral-300'}`
                          : `${closing ? 'bg-neutral-200 text-neutral-900' : 'text-neutral-500'} opacity-0 group-focus-within:opacity-100 group-hover:opacity-100`
                      }`}
                    >
                      <Icon type="corner-up-left" size="sm" />
                    </IconButton>
                  )}
                </span>
                {row.isCurrent ? (
                  <span
                    aria-current="location"
                    className="relative flex h-9 min-w-0 flex-1 items-center gap-1.5 px-3 text-[13px] leading-5 text-white"
                  >
                    <RowContent row={row} closing={closing} />
                  </span>
                ) : (
                  <WashButton
                    onClick={pick(canGoUp ? onResume : onGoToRoot, row.tabId)}
                    ariaLabel={
                      canGoUp ? `${row.label}, ${row.place}` : `${row.label}, nothing open`
                    }
                    title={row.place ?? undefined}
                    marked={closing}
                    className="min-w-0 flex-1"
                  >
                    <RowContent row={row} closing={closing} />
                  </WashButton>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
};

export default SectionSwitcher;
