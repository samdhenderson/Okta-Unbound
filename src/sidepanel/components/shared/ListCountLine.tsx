/**
 * @module sidepanel/components/shared/ListCountLine
 * @description The one place a selectable list writes its own numbers as prose.
 *
 * Every rung with a selection needs to say two things: how much of the list is
 * on screen, and how much of it the reader has ticked. This says both, in one
 * line, above the list — and it is the reason the controls below carry no counts
 * of their own. A number stated twice is a number that can disagree with itself;
 * `Select all` names what it takes in its `title`, not in its label
 * (`docs/action-bars.md`).
 *
 * Two absences are deliberate and are not the same absence:
 *
 * - **No `of`** — the list is a page and no honest total exists. The line says
 *   `Showing 20` and stops. A page size rendered as a total is a confidently
 *   wrong number, which is the one thing this app refuses to ship
 *   (`docs/claims.md`).
 * - **No selection** — the clause is omitted entirely rather than rendered
 *   `0 selected`. An empty basket is an absence, not a figure the reader asked
 *   for.
 *
 * `tabular-nums` is load-bearing: these digits change as rows are ticked and
 * filtered, and proportional figures would shift the line under the reader.
 */
import React from 'react';

/** Props for {@link ListCountLine}. */
export interface ListCountLineProps {
  /**
   * Rows on screen right now — after filtering, and after paging where the list
   * pages. This is what the reader can actually see.
   */
  shown: number;
  /**
   * The population {@link ListCountLineProps.shown} was drawn from. **Omit it
   * when no honest total exists** — a server-side search that returns one page
   * knows how many rows it fetched and nothing about how many matched.
   */
  of?: number;
  /**
   * How many rows of this list's kind are ticked. `0` or omitted renders no
   * clause at all.
   */
  selected?: number;
  /** Extra classes — layout and spacing only (`mb-2`, `shrink-0`), never type or colour. */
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
  <p className={`text-xs tabular-nums text-neutral-500 ${className}`} data-testid={testId}>
    Showing {shown.toLocaleString()}
    {of !== undefined && ` of ${of.toLocaleString()}`}
    {selected > 0 && (
      <span className="text-primary-text"> · {selected.toLocaleString()} selected</span>
    )}
  </p>
);

export default ListCountLine;
