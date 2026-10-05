/**
 * @module sidepanel/components/home/ask/SlotField
 * @description One entity hole in an Ask sentence, as its own type-ahead: the
 * reader types into the slot, and the entity they pick becomes the slot.
 *
 * An empty slot is this field, its placeholder the slot's noun. A filled slot
 * is a {@link SlotPill} until it is opened again, when it comes back here with
 * the current name as the placeholder and a Clear button.
 *
 * **The open field becomes the top of its list.** Opening the slot tints the
 * field in its kind's colour ({@link module:sidepanel/components/home/ask/kindTone}),
 * squares its bottom edge, and grows a panel out of it as wide as the sentence —
 * the nearest positioned box, which `Sentence` is — so field and matches read as
 * one surface ({@link module:sidepanel/hooks/useGrowFrom}). Focus never leaves the field:
 * the active option is pointed at with `aria-activedescendant`, as the API
 * Explorer's path field does. With nothing typed it offers what the reader has
 * been near — the open page, pins, recents; typed, it searches with the same
 * type-ahead the jump bar uses.
 *
 * **Suggestions, never fills.** The slot is written only when the reader picks.
 *
 * **Opened by the reader, never by the page.** A slot the open page made current
 * (by filling the one before it) is marked but shut: its list appears only once
 * the reader opens it, so nothing hangs over the card before they have asked.
 */
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { IconButton, Input } from '../../shared';
import Icon from '../../shared/Icon';
import PaletteRowBody from '../../palette/PaletteRowBody';
import { paletteRowClassName } from '../../palette/paletteRowStyles';
import { KIND_ICON } from '../jumpDestinations';
import { KIND_TAB, KIND_TONE } from './kindTone';
import { useGrowFrom } from '../../../hooks/useGrowFrom';
import { useSlotSearch } from '../../../hooks/useSlotSearch';
import { JUMP_SEARCH_MIN_CHARS, type JumpResult } from '../../../hooks/useJumpResolver';
import type { Suggestion, SuggestionSource } from '../../../ask/suggest';
import type { EntityKind, EntityRef } from '../../../ask/slots';

/** The word a suggestion is tagged with. */
const SOURCE_TAG: Readonly<Record<SuggestionSource, string>> = {
  page: 'This page',
  pin: 'Pinned',
  recent: 'Recent',
};

const NOUN: Readonly<Record<EntityKind, string>> = { user: 'users', group: 'groups', app: 'apps' };
const SINGULAR: Readonly<Record<EntityKind, string>> = { user: 'user', group: 'group', app: 'app' };

/** One option in the list. */
interface Row {
  ref: EntityRef;
  secondary?: string;
  tag?: string;
}

/** Props for {@link SlotField}. */
export interface SlotFieldProps {
  /** What the slot holds. */
  kind: EntityKind;
  /** The empty slot's placeholder — the slot's noun. */
  placeholder: string;
  /** The value the slot holds, when it is being changed. */
  value?: EntityRef;
  /** Whether this is the open slot; its list shows only then. */
  active: boolean;
  /** Whether the open slot may take focus — only when the reader opened it. */
  takeFocus: boolean;
  /**
   * Whether the list may show. False while a narrower list for this slot is
   * shown under the sentence instead.
   */
  listOpen: boolean;
  /** Page, pins and recents of this kind. */
  suggestions: Suggestion[];
  /** The kind's name search, when this build has one. */
  search?: (query: string) => Promise<JumpResult[]>;
  /** Whether Home is on screen; gates the search. */
  searchEnabled: boolean;
  /** Locked while a run reads the sentence. */
  disabled?: boolean;
  /** Make this the open slot. */
  onOpen: () => void;
  /** Close the open slot. */
  onClose: () => void;
  /** Fill the slot. */
  onPick: (ref: EntityRef) => void;
  /** Empty the slot. */
  onClear: () => void;
}

/**
 * Render the field.
 *
 * @param props - See {@link SlotFieldProps}.
 */
const SlotField: React.FC<SlotFieldProps> = ({
  kind,
  placeholder,
  value,
  active,
  takeFocus,
  listOpen,
  suggestions,
  search,
  searchEnabled,
  disabled = false,
  onOpen,
  onClose,
  onPick,
  onClear,
}) => {
  const baseId = useId();
  const listboxId = `${baseId}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  // `takeFocus` is the reader having opened this slot; the page opening it is not.
  const expanded = active && takeFocus && listOpen && !disabled;
  const found = useSlotSearch(search, query, searchEnabled && expanded);

  // The reader opened this slot, or picked the one before it: the caret moves here.
  useEffect(() => {
    if (active && takeFocus) inputRef.current?.focus();
  }, [active, takeFocus]);

  const typed = query.trim() !== '';
  const rows: Row[] = typed
    ? found.status === 'done'
      ? found.results
          .filter((row) => row.kind === kind)
          .map((row) => ({
            ref: { kind, id: row.id, name: row.name },
            secondary: row.secondary,
          }))
      : []
    : suggestions.map((s) => ({ ref: s.ref, tag: SOURCE_TAG[s.source] }));
  const current = rows.length === 0 ? -1 : Math.min(activeIndex, rows.length - 1);

  let status: string | null = null;
  if (found.status === 'searching') status = 'Searching…';
  else if (found.status === 'failed') status = 'The search failed. Nothing was matched.';
  else if (found.status === 'done' && rows.length === 0)
    status = `No ${NOUN[kind]} match “${found.query}”.`;
  else if (!typed && rows.length === 0)
    status = search
      ? `Type to search ${NOUN[kind]}.`
      : `Nothing to suggest, and this panel can’t search ${NOUN[kind]}.`;
  else if (typed && search && query.trim().length < JUMP_SEARCH_MIN_CHARS)
    status = `Keep typing: a search starts at ${JUMP_SEARCH_MIN_CHARS} characters.`;
  const showList = expanded && (rows.length > 0 || status !== null);

  const hasOptions = showList && rows.length > 0;
  useGrowFrom(panelRef, inputRef, showList);
  // Where the field sits flush with the panel's edge, that corner is square, so
  // the field's side runs straight down into the panel's. Measured after layout
  // and written as a data attribute, which React does not own, so no re-render.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const field = inputRef.current?.getBoundingClientRect();
    if (!showList || !panel || !field) return;
    const box = panel.getBoundingClientRect();
    const sides = [
      Math.abs(field.left - box.left) < 2 ? 'left' : '',
      Math.abs(field.right - box.right) < 2 ? 'right' : '',
    ];
    panel.dataset.flush = sides.join(' ').trim();
  }, [showList]);
  const tone = KIND_TONE[kind];

  // A field the slot leaves by keyboard or by a pick may be replaced by its pill.
  // The sentence's span outlives both, so focus lands on whatever control it
  // holds next, unless the pick already moved focus on to the next empty slot.
  const keepFocusHere = () => {
    const host = wrapperRef.current?.parentElement;
    window.requestAnimationFrame(() => {
      if (!host || (document.activeElement && document.activeElement !== document.body)) return;
      host.querySelector<HTMLElement>('input, button')?.focus();
    });
  };

  const pick = (ref: EntityRef) => {
    setQuery('');
    onPick(ref);
    keepFocusHere();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (!active) return;
      // Closes the slot. Stopped here so the same Escape does not also skip
      // the intro or dismiss what is behind the panel.
      event.preventDefault();
      event.stopPropagation();
      setQuery('');
      onClose();
      keepFocusHere();
      return;
    }
    if (!expanded) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        onOpen();
      }
      return;
    }
    const last = rows.length - 1;
    switch (event.key) {
      case 'Enter':
        event.preventDefault();
        if (current >= 0) pick(rows[current].ref);
        break;
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex(current >= last ? 0 : current + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex(current <= 0 ? last : current - 1);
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
    // Not positioned: the list is laid out against the sentence, so it spans the
    // card's width wherever on the line this slot falls.
    <span
      ref={wrapperRef}
      className={`inline-block w-44 max-w-full align-middle text-base font-normal ${
        showList
          ? `${KIND_TAB[kind]} [&>div]:relative [&>div]:z-40 [&_input]:rounded-b-none ` +
            '[&_input]:border-b-transparent [&_input]:focus:border-b-transparent [&_input]:focus:outline-none'
          : tone.field
      }`}
      // On the wrapper, so leaving from Clear counts as well as leaving the field.
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        setQuery('');
        // Focus moving to another of the sentence's fields hands the slot on;
        // moving anywhere else closes it.
        if (next instanceof Element && next.closest('[data-ask-sentence]')) return;
        if (active) onClose();
      }}
    >
      <Input
        value={query}
        onChange={(next) => {
          setQuery(next);
          setActiveIndex(0);
          if (!active) onOpen();
        }}
        onFocus={onOpen}
        onKeyDown={handleKeyDown}
        inputRef={inputRef}
        size="sm"
        fullWidth
        disabled={disabled}
        icon={<Icon type={KIND_ICON[kind]} size="sm" className={tone.text} />}
        placeholder={value ? value.name : placeholder}
        // Named by the slot too: Compare has two user fields.
        ariaLabel={`Search ${NOUN[kind]}: ${placeholder}`}
        combobox={{
          // Expanded only while there are options; a status line alone is not a list.
          expanded: hasOptions,
          listboxId,
          activeOptionId: hasOptions && current >= 0 ? `${baseId}-${current}` : undefined,
        }}
        trailing={
          value && active ? (
            // Pointer-down is held back so the field keeps focus through the press.
            <span onMouseDown={(event) => event.preventDefault()}>
              <IconButton
                label={`Clear ${SINGULAR[kind]}`}
                variant="ghost"
                size="sm"
                onClick={onClear}
              >
                <Icon type="close" size="sm" />
              </IconButton>
            </span>
          ) : undefined
        }
        trailingInteractive
      />
      {/* Laid out where the field ends, and overlapping its last pixel, so the
          field's open bottom edge meets the panel's top border. */}
      <span
        ref={panelRef}
        hidden={!showList}
        className={`absolute z-30 inset-x-0 -mt-px rounded-md border ${tone.open} bg-white shadow-lg py-1 data-[flush~=left]:rounded-tl-none data-[flush~=right]:rounded-tr-none`}
      >
        <ul
          id={listboxId}
          role="listbox"
          hidden={rows.length === 0}
          aria-label={`Matching ${NOUN[kind]}`}
          className="max-h-64 overflow-y-auto"
        >
          {rows.map((row, i) => (
            <li
              key={`${row.tag ?? 'result'}:${row.ref.id}`}
              id={`${baseId}-${i}`}
              role="option"
              aria-selected={i === current}
              className={paletteRowClassName(i === current, tone.current)}
              // Pointer-down rather than click: click lands after the blur that
              // would already have closed the slot.
              onMouseDown={(event) => {
                event.preventDefault();
                pick(row.ref);
              }}
              onMouseEnter={() => setActiveIndex(i)}
            >
              <PaletteRowBody
                icon={KIND_ICON[kind]}
                label={row.ref.name}
                secondary={row.secondary}
                trailing={row.tag && <span className="text-neutral-500">{row.tag}</span>}
                isCurrent={i === current}
                currentIconClass={tone.text}
              />
            </li>
          ))}
        </ul>
        {status && (
          <span
            aria-hidden="true"
            className={`block px-(--sp-row-x) py-1.5 text-xs ${found.status === 'failed' ? 'text-danger-text' : 'text-neutral-600'}`}
          >
            {status}
          </span>
        )}
      </span>
      {/* Always mounted, outside the hidden list, so a status that appears is announced. */}
      <span role="status" className="sr-only">
        {showList ? status : ''}
      </span>
    </span>
  );
};

export default SlotField;
