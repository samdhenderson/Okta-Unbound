/**
 * @module sidepanel/components/explorer/PathCombobox
 * @description The API Explorer's path field: a combobox over the endpoint and
 * parameter catalog that suggests as you type and stays out of the way when you
 * do not want it.
 *
 * Every decision about *what* to offer is `apiCatalog/suggest`, a pure function
 * of the text and the caret. This file owns only the parts that need a DOM:
 * focus, keys, ARIA, and putting the caret back where an accepted row wants it.
 *
 * **Focus never leaves the field.** The active row is pointed at with
 * `aria-activedescendant` rather than focused, because accepting a suggestion
 * here edits text the reader goes on typing, and the suggester's entire input is
 * the caret position. Roving focus — which the ⌘K palette correctly uses, since
 * activating a row there navigates away — would move focus out of the input on
 * every arrow press and destroy the state the list is derived from.
 *
 * Headings are `<li role="presentation">` inside the listbox, so a heading can
 * never become the active descendant and the active index stays plain arithmetic
 * over the rows. The palette makes the opposite call for the opposite reason: its
 * rows are real interactive elements, and a heading there is a sibling of the
 * list rather than a member of it.
 */
import React from 'react';
import { Input } from '../shared';
import type { IconType } from '../shared/Icon';
import PaletteRowBody from '../palette/PaletteRowBody';
import { paletteRowClassName } from '../palette/paletteRowStyles';
import {
  suggest,
  accept,
  type SuggestRow,
  type SuggestMode,
  type HoleCandidate,
  type Suggestion,
} from '@/sidepanel/apiCatalog/suggest';

/** Props for {@link PathCombobox}. */
export interface PathComboboxProps {
  /** The path as typed, query string included. Controlled. */
  value: string;
  /** Called with the new value, whether typed or accepted from the list. */
  onChange: (value: string) => void;
  /** Send the request. Enter calls this only when the list is closed. */
  onSend: () => void;
  /** Whether sending is possible right now; Enter does nothing when it is not. */
  canSend: boolean;
  /** Placeholder for the empty field. */
  placeholder?: string;
  /**
   * Ids that could fill the hole the caret is in. Supplied by the consumer, which
   * is what knows about the live tab, the org snapshot, and searching.
   */
  candidates?: readonly HoleCandidate[];
  /**
   * Called whenever the caret enters, leaves, or re-types a hole, so the consumer
   * can go and find candidates for it. `null` means the caret is not in one.
   */
  onHoleChange?: (hole: Suggestion['hole'] | null) => void;
}

/** Glyph per row kind. */
const ROW_ICON: Readonly<Record<SuggestRow['kind'], IconType>> = {
  endpoint: 'terminal',
  param: 'filter',
  value: 'check',
  hole: 'key',
};

/** What the status line says while each mode is open. */
const MODE_ANNOUNCEMENT: Readonly<Record<SuggestMode, string>> = {
  path: 'Suggesting endpoints',
  'param-name': 'Suggesting query parameters for this endpoint',
  'param-value': 'Suggesting values for this parameter',
  hole: 'Suggesting ids for this part of the path',
};

/**
 * The Explorer's path field.
 *
 * @param props - See {@link PathComboboxProps}.
 */
const PathCombobox: React.FC<PathComboboxProps> = ({
  value,
  onChange,
  onSend,
  canSend,
  placeholder,
  candidates,
  onHoleChange,
}) => {
  const baseId = React.useId();
  const listboxId = `${baseId}-listbox`;
  const inputRef = React.useRef<HTMLInputElement>(null);

  const [isOpen, setIsOpen] = React.useState(false);
  const [caret, setCaret] = React.useState(0);
  const [activeIndex, setActiveIndex] = React.useState(0);

  // Set when an accepted row named a range to leave selected. Applied after the
  // controlled value has been committed, since the range describes the new text.
  const pendingSelection = React.useRef<readonly [number, number] | null>(null);

  const suggestion = React.useMemo(
    () => suggest(value, caret, candidates),
    [value, caret, candidates],
  );
  const rows = suggestion.rows;
  const isExpanded = isOpen && rows.length > 0;
  const activeRow = isExpanded ? rows[Math.min(activeIndex, rows.length - 1)] : undefined;

  /** Read the caret back out of the DOM, which is the only place it lives. */
  const syncCaret = React.useCallback(() => {
    setCaret(inputRef.current?.selectionStart ?? value.length);
  }, [value.length]);

  // Tell the consumer which hole the caret is in, and only when that changes —
  // the suggestion object is rebuilt on every keystroke, the hole is not.
  const hole = suggestion.hole;
  const holeKey = hole ? `${hole.token}:${hole.kind}:${hole.query}` : null;
  React.useEffect(() => {
    onHoleChange?.(hole ?? null);
    // `hole` is derived from `holeKey`; depending on the object would fire this
    // on every keystroke and re-run the consumer's search with the same query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holeKey, onHoleChange]);

  React.useEffect(() => {
    const range = pendingSelection.current;
    if (!range || !inputRef.current) return;
    pendingSelection.current = null;
    inputRef.current.setSelectionRange(range[0], range[1]);
    setCaret(range[0]);
  }, [value]);

  /** Splice one row into the field and decide whether the list stays open. */
  const acceptRow = React.useCallback(
    (row: SuggestRow) => {
      const result = accept(value, suggestion, row);
      onChange(result.value);
      setActiveIndex(0);
      setIsOpen(result.reopen);

      if (result.selection) {
        pendingSelection.current = result.selection;
      } else {
        // No range to select: put the caret where the row asked, next frame, once
        // the controlled value has landed.
        pendingSelection.current = [result.caret, result.caret];
      }
    },
    [onChange, suggestion, value],
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && event.altKey) {
      event.preventDefault();
      setIsOpen(true);
      return;
    }

    if (event.key === 'Escape') {
      if (!isExpanded) return;
      // Closes the list and keeps the text. Stopped here so the reader's first
      // Escape does not also dismiss whatever is behind the panel.
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      if (isExpanded && activeRow) {
        acceptRow(activeRow);
      } else if (canSend) {
        onSend();
      }
      return;
    }

    if (event.key === 'Tab') {
      // Accepts, then lets focus move on as Tab always does.
      if (isExpanded && activeRow) acceptRow(activeRow);
      return;
    }

    if (!isExpanded) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    const last = rows.length - 1;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex((index) => (index >= last ? 0 : index + 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex((index) => (index <= 0 ? last : index - 1));
        break;
      case 'Home':
        event.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        event.preventDefault();
        setActiveIndex(last);
        break;
      default:
        break;
    }
  };

  return (
    <div className="relative flex-1 min-w-0">
      <Input
        value={value}
        onChange={(next) => {
          onChange(next);
          setActiveIndex(0);
          setIsOpen(true);
          // The DOM caret is already where the reader left it by the time React's
          // change handler runs, so it can be read straight back.
          syncCaret();
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onSelect={syncCaret}
        onKeyDown={handleKeyDown}
        inputRef={inputRef}
        placeholder={placeholder}
        ariaLabel="API path"
        combobox={{
          expanded: isExpanded,
          listboxId,
          activeOptionId: activeRow ? `${baseId}-${activeRow.id}` : undefined,
        }}
      />

      <span className="sr-only" role="status">
        {isExpanded ? MODE_ANNOUNCEMENT[suggestion.mode] : ''}
      </span>

      <ul
        id={listboxId}
        role="listbox"
        aria-label="Path suggestions"
        hidden={!isExpanded}
        className="absolute z-20 left-0 right-0 mt-1 max-h-72 overflow-y-auto rounded-md border border-neutral-200 bg-white shadow-lg py-1"
      >
        {rows.map((row, index) => (
          <React.Fragment key={row.id}>
            {row.heading && (
              <li
                role="presentation"
                className="px-(--sp-row-x) pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-neutral-600"
              >
                {row.heading}
              </li>
            )}
            <li
              id={`${baseId}-${row.id}`}
              role="option"
              aria-selected={index === activeIndex}
              className={paletteRowClassName(index === activeIndex)}
              // Pointer-down rather than click: click lands after the blur that
              // would already have closed the list.
              onMouseDown={(event) => {
                event.preventDefault();
                acceptRow(row);
              }}
            >
              <PaletteRowBody
                icon={ROW_ICON[row.kind]}
                label={row.label}
                secondary={row.secondary}
                trailing={row.trailing}
                isCurrent={index === activeIndex}
                mono={row.kind === 'endpoint'}
              />
            </li>
          </React.Fragment>
        ))}

        {suggestion.truncated && (
          <li role="presentation" className="px-(--sp-row-x) py-2 text-xs text-neutral-600">
            Keep typing to narrow this list.
          </li>
        )}
      </ul>
    </div>
  );
};

export default PathCombobox;
