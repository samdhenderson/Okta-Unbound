/**
 * @module sidepanel/components/shared/Popover
 * @description An anchored, searchable choice panel that opens in flow, directly below the row
 * that opened it. It serves the rule builder's value, step and add-a-condition pickers.
 *
 * @remarks
 * - It opens in flow rather than portalled or absolutely positioned (the reason `SearchDropdown`
 *   gives): the side panel's own scroller, and a `Modal` body's `overflow-y-auto`, would clip an
 *   overlay, and no z-index reaches past a scroll container's padding box. Content below the
 *   anchor moves down while the popover is open.
 * - It is a non-modal `role="dialog"` holding an optional search field and one
 *   `role="listbox"`.
 * - Focus never moves onto an option. It sits in the search field (a `combobox` owning the
 *   listbox) or, with no search, on the listbox itself, and the active option is pointed at
 *   with `aria-activedescendant`.
 * - ↑/↓ move across sections and onto disabled options too, which stay reachable so their
 *   reason is read (Enter does nothing on one). Home/End jump, and Enter runs the option.
 * - Escape closes and hands focus back to `returnFocusTo`. A pointer-down outside, or tabbing
 *   out, closes too.
 *
 * @see docs/components.md
 */
import React, { useId, useRef, useState } from 'react';
import Eyebrow from './Eyebrow';
import Icon from './Icon';
import Input from './Input';
import PopoverOptionRow, { type PopoverOption } from './PopoverOptionRow';
import { firstEnabled, navigateList, reachable, settleActive } from './listNavigation';
import { useDismissable } from './useDismissable';
import { useFocusReturn } from './useFocusReturn';

export type { PopoverOption } from './PopoverOptionRow';

/** A titled run of options. A section with no options renders nothing. */
export interface PopoverSection {
  /** Stable key, unique within the popover. Never rendered. */
  id: string;
  /** Section heading, set as an `Eyebrow` and naming the section's `role="group"`. */
  title?: string;
  /** The section's options, in order. */
  options: PopoverOption[];
}

/** The popover's search field. The caller owns the query and filters `sections`. */
export interface PopoverSearch {
  /** Controlled query text. */
  value: string;
  /** Called with the new query on each keystroke. */
  onChange: (value: string) => void;
  /** Accessible name of the field. */
  label: string;
  /** Placeholder, e.g. "Search attributes, groups or tests". */
  placeholder?: string;
}

/** Props for {@link Popover}. */
export interface PopoverProps {
  /** Whether the popover is showing. Closed, it renders nothing. */
  open: boolean;
  /** Close the popover: Escape, outside pointer-down, tabbing out, or after an option runs. */
  onClose: () => void;
  /** The control that opened the popover. Focus returns here on close, and a pointer-down on it does not count as outside. */
  returnFocusTo: React.RefObject<HTMLElement | null>;
  /** Accessible name of the panel and its listbox, e.g. "Choose a value". */
  label: string;
  /** Visible heading at the top, e.g. "Step: part after · String.substringAfter". Names the panel when set. */
  title?: string;
  /** Optional search field, focused on open. */
  search?: PopoverSearch;
  /** The options, grouped into sections. Disabled options stay visible. */
  sections: PopoverSection[];
  /** Shown in place of the list when no section has an option, e.g. "No attribute matches “dept”". */
  emptyText?: string;
  /** Free-form content above the search and list, such as a step's argument field. */
  header?: React.ReactNode;
  /** Content between the search field and the list, e.g. a category tab strip. */
  subheader?: React.ReactNode;
  /** Free-form content below the list. */
  footer?: React.ReactNode;
  /** Focus this on open instead of the search field or the listbox, for a `header` field that comes first. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** DOM id of the panel, for the trigger's `aria-controls`. */
  id?: string;
}

/**
 * The panel chrome. `max-h-85` is 340px, the handoff's cap; `shadow-(--shadow-overlay)`
 * is the one overlay lift (`tailwind.css`).
 */
const panelClasses =
  'mt-1 flex w-full flex-col gap-1.5 overflow-y-auto scrollable-list max-h-85 p-2 ' +
  'rounded-md border border-neutral-200 bg-white shadow-(--shadow-overlay) focus:outline-none';

/**
 * An in-flow, searchable, sectioned choice panel.
 *
 * @example
 * ```tsx
 * const chip = useRef<HTMLButtonElement>(null);
 * <ValueChip ref={chip} variant="attribute" label="user.department" expanded={open}
 *   hasPopup="dialog" controls={id} onClick={() => setOpen((o) => !o)} />
 * <Popover id={id} open={open} onClose={() => setOpen(false)} returnFocusTo={chip}
 *   label="Choose a value" search={{ value: q, onChange: setQ, label: 'Search attributes' }}
 *   sections={[{ id: 'attrs', title: 'Attributes', options }]} />
 * ```
 */
const Popover: React.FC<PopoverProps> = ({
  open,
  onClose,
  returnFocusTo,
  label,
  title,
  search,
  sections,
  emptyText,
  header,
  subheader,
  footer,
  initialFocusRef,
  id,
}) => {
  const baseId = useId();
  const panelId = id ?? `${baseId}-panel`;
  const titleId = `${baseId}-title`;
  const listboxId = `${baseId}-listbox`;
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);

  const flat = sections.flatMap((section) => section.options);
  const disabled = flat.map((option) => option.disabledReason !== undefined);

  // The highlight resets to the first enabled option whenever the list itself
  // changes (a keystroke re-filters it) or the popover reopens.
  const listKey = `${open ? 1 : 0}\u0000${flat.map((option) => option.id).join('\u0000')}`;
  const [active, setActive] = useState(() => firstEnabled(disabled));
  const [seenKey, setSeenKey] = useState(listKey);
  if (seenKey !== listKey) {
    setSeenKey(listKey);
    setActive(firstEnabled(disabled));
  }
  // Arrows land on disabled entries too (they stay focusable); only the start is enabled-first.
  const stops = reachable(disabled);
  const current = settleActive(stops, active);
  const optionId = (index: number) => `${baseId}-option-${index}`;
  const activeId = current >= 0 ? optionId(current) : undefined;

  const dismiss = useDismissable(open, {
    containerRef: panelRef,
    triggerRef: returnFocusTo,
    onDismiss: onClose,
  });
  useFocusReturn(open, {
    containerRef: panelRef,
    returnTo: returnFocusTo,
    initialFocus: () =>
      initialFocusRef?.current ??
      searchRef.current ??
      (flat.length > 0 ? listboxRef.current : panelRef.current),
  });

  if (!open) return null;

  const choose = (index: number) => {
    const option = flat[index];
    if (!option || option.disabledReason !== undefined) return;
    // Close first, so an option that opens the next popover is the last word.
    onClose();
    option.onSelect();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    dismiss.onKeyDown(event);
    if (event.defaultPrevented) return;
    // Arrows and Enter belong to the list only while focus is on its owner —
    // a `header` field keeps its own keys.
    const owner = event.target === searchRef.current || event.target === listboxRef.current;
    if (!owner) return;
    const next = navigateList(stops, current, event.key);
    if (next !== null) {
      event.preventDefault();
      setActive(next);
      return;
    }
    if (event.key === 'Enter' && current >= 0) {
      event.preventDefault();
      choose(current);
    }
  };

  // Each section's offset into the flat option list, so a row knows its index.
  const starts = sections.map((_, at) =>
    sections.slice(0, at).reduce((sum, section) => sum + section.options.length, 0),
  );
  const rows = (options: PopoverOption[], start: number) =>
    options.map((option, offset) => {
      const at = start + offset;
      return (
        <PopoverOptionRow
          key={option.id}
          option={option}
          domId={optionId(at)}
          active={at === current}
          onActivate={() => setActive(at)}
          onChoose={() => choose(at)}
        />
      );
    });

  return (
    <div
      ref={panelRef}
      id={panelId}
      role="dialog"
      aria-label={title ? undefined : label}
      aria-labelledby={title ? titleId : undefined}
      tabIndex={-1}
      className={panelClasses}
      onKeyDown={handleKeyDown}
      onBlur={dismiss.onBlur}
    >
      {title && (
        <p id={titleId} className="text-xs text-neutral-600">
          {title}
        </p>
      )}
      {header}
      {search && (
        <Input
          size="sm"
          type="text"
          value={search.value}
          onChange={search.onChange}
          ariaLabel={search.label}
          placeholder={search.placeholder}
          inputRef={searchRef}
          icon={<Icon type="search" size="sm" />}
          combobox={{ expanded: flat.length > 0, listboxId, activeOptionId: activeId }}
        />
      )}
      {subheader}
      <div
        ref={listboxRef}
        id={listboxId}
        role="listbox"
        aria-label={label}
        hidden={flat.length === 0}
        tabIndex={search ? undefined : 0}
        aria-activedescendant={search ? undefined : activeId}
        className="flex flex-col gap-px rounded-sm focus-visible:outline-2 focus-visible:outline-primary"
      >
        {sections.map((section, at) => {
          if (section.options.length === 0) return null;
          if (!section.title) {
            return (
              <React.Fragment key={section.id}>{rows(section.options, starts[at])}</React.Fragment>
            );
          }
          const headingId = `${baseId}-section-${at}`;
          return (
            <div
              key={section.id}
              role="group"
              aria-labelledby={headingId}
              className="flex flex-col gap-px"
            >
              <Eyebrow as="div" id={headingId} className="px-2 pt-1.5 pb-0.5">
                {section.title}
              </Eyebrow>
              {rows(section.options, starts[at])}
            </div>
          );
        })}
      </div>
      {flat.length === 0 && emptyText && (
        <p className="px-2 py-1.5 text-sm text-neutral-600">{emptyText}</p>
      )}
      {footer}
    </div>
  );
};

export default Popover;
