/**
 * @module sidepanel/components/rules/builder/SuggestionList
 * @description The condition editor's completion listbox: profile attributes and
 * dialect functions for the identifier at the caret, rendered in flow beneath the
 * editor.
 *
 * In flow rather than an overlay, as `SearchDropdown` renders its results, so a
 * host with its own scroller never clips it. The field owns focus and points at
 * the active row with `aria-activedescendant`, so rows are never focusable and
 * carry no interactive children; the row chrome is the palette row's
 * (`paletteRowClassName` + `PaletteRowBody`), as the API Explorer's path field
 * uses for the same pattern. A polite status line says how many rows are offered.
 */
import React, { useEffect } from 'react';
import type { IconType } from '../../shared/Icon';
import PaletteRowBody from '../../palette/PaletteRowBody';
import { paletteRowClassName } from '../../palette/paletteRowStyles';
import type { Suggestion, SuggestionKind } from '../../../../shared/rules/builder/suggest';
import { pluralize } from '../../../../shared/utils/plural';

/** Props for {@link SuggestionList}. */
export interface SuggestionListProps {
  /** The listbox's `id`, which the field's `aria-controls` names. */
  id: string;
  /** Whether the list is showing. The status line stays mounted either way. */
  expanded: boolean;
  /** The suggestions to offer. */
  items: readonly Suggestion[];
  /** Index of the active row; `-1` when none is. */
  activeIndex: number;
  /** The `id` of the row at `index`, which the field's `aria-activedescendant` names. */
  optionId: (index: number) => string;
  /** Accept the row at `index`. */
  accept: (index: number) => void;
}

/** Glyph per suggestion kind. */
const KIND_ICON: Readonly<Record<SuggestionKind, IconType>> = {
  attribute: 'user',
  function: 'terminal',
};

/**
 * The completion listbox beneath the condition editor.
 *
 * @param props - See {@link SuggestionListProps}.
 */
const SuggestionList: React.FC<SuggestionListProps> = ({
  id,
  expanded,
  items,
  activeIndex,
  optionId,
  accept,
}) => {
  // Keep the active row in view inside the list's own scroller.
  useEffect(() => {
    if (!expanded || activeIndex < 0) return;
    document.getElementById(optionId(activeIndex))?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded, activeIndex, optionId]);

  return (
    <>
      <span className="sr-only" role="status">
        {expanded ? `${pluralize(items.length, 'suggestion')} offered` : ''}
      </span>
      <ul
        id={id}
        role="listbox"
        aria-label="Suggestions"
        hidden={!expanded}
        className="mt-1 max-h-60 overflow-y-auto scrollable-list rounded-md border border-neutral-200 bg-white p-1 shadow-sm"
      >
        {items.map((item, index) => {
          const isCurrent = index === activeIndex;
          return (
            <li
              key={item.id}
              id={optionId(index)}
              role="option"
              aria-selected={isCurrent}
              className={paletteRowClassName(isCurrent)}
              // Pointer-down rather than click: the click lands after the blur that
              // would already have closed the list. Default prevented so focus and
              // the caret stay in the field.
              onMouseDown={(event) => {
                event.preventDefault();
                accept(index);
              }}
            >
              <PaletteRowBody
                icon={KIND_ICON[item.kind]}
                label={item.label}
                mono={item.kind === 'attribute'}
                secondary={item.kind === 'attribute' ? item.title : item.detail}
                trailing={item.kind === 'attribute' ? item.detail : undefined}
                isCurrent={isCurrent}
              />
            </li>
          );
        })}
      </ul>
    </>
  );
};

export default SuggestionList;
