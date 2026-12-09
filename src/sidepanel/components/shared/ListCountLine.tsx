/**
 * @module sidepanel/components/shared/ListCountLine
 * @description The line of prose a selectable list writes about itself: how many rows are on
 * screen, and how many the reader has ticked.
 *
 * @remarks
 * - The controls below the line carry no counts of their own, so no number is stated twice.
 *   `Select all` names what it takes in its `title`, not in its label.
 * - Omit `of` when the list is a page and no honest total exists. The line reads `Showing 20`
 *   and stops, because a page size rendered as a total is a wrong number.
 * - With no selection the clause is omitted rather than rendered `0 selected`.
 * - `tabular-nums` keeps the line from shifting as digits change while rows are ticked and
 *   filtered.
 *
 * @see docs/component-primitives.md
 */
import React from 'react';

/** Props for {@link ListCountLine}. */
export interface ListCountLineProps {
  /** Rows on screen right now, after filtering and after paging where the list pages. */
  shown: number;
  /**
   * The population {@link ListCountLineProps.shown} was drawn from. Omit it when no honest
   * total exists: a server-side search that returns one page knows how many rows it fetched
   * and nothing about how many matched.
   */
  of?: number;
  /** How many rows of this list's kind are ticked. `0` or omitted renders no clause. */
  selected?: number;
  /** Extra classes: layout and spacing only (`mb-2`, `shrink-0`), never type or colour. */
  className?: string;
  /** Optional test handle. */
  testId?: string;
}

/**
 * The line of prose a selectable list writes about itself.
 *
 * Callers gate on having rows at all: an empty list is described by its empty
 * state, not by `Showing 0 of 0`.
 *
 * @example
 * ```tsx
 * // A paged, fully-loaded list: all three numbers are knowable.
 * <ListCountLine shown={visible.length} of={filtered.length} selected={selectedCount} />
 *
 * // A server-side search holding one page: the denominator is withheld.
 * <ListCountLine shown={results.length} selected={selectedCount} />
 * ```
 */
const ListCountLine: React.FC<ListCountLineProps> = ({
  shown,
  of,
  selected = 0,
  className = '',
  testId,
}) => (
  <p
    className={`text-xs font-medium tabular-nums text-neutral-700 ${className}`}
    data-testid={testId}
  >
    Showing {shown.toLocaleString()}
    {of !== undefined && ` of ${of.toLocaleString()}`}
    {selected > 0 && (
      <span className="text-primary-text"> · {selected.toLocaleString()} selected</span>
    )}
  </p>
);

export default ListCountLine;
