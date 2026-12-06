/**
 * @module sidepanel/components/members/BreakdownReport
 * @description Dependency-free list of horizontal proportion bars for a value distribution.
 *
 * @remarks
 * - Each row is a shared `ProportionRow`, which owns the bar and the row chrome.
 * - Both handlers are optional and a row is interactive only when its handler is wired, so a
 *   read-only surface renders the same report with no dead affordances.
 * - `rowIntent` tells a row that toggles a facet on the list beneath it from one that leaves
 *   for the Members tab. In `navigate` mode a row states its destination and the filter it
 *   applies, visibly and in its accessible name, and drops `aria-pressed` because it is no
 *   longer a toggle.
 *
 * @see docs/component-primitives.md
 */
import React from 'react';
import { ProportionRow } from '../shared';
import type { BreakdownRow } from './memberAnalytics';
import { OTHER_VALUE } from './memberAnalytics';

/**
 * What activating a value row does: `toggle` switches a facet on the member list
 * rendered with it; `navigate` leaves for the Members tab and applies it there.
 */
export type BreakdownRowIntent = 'toggle' | 'navigate';

/** Props for the breakdown report. */
interface BreakdownReportProps {
  /** Pre-computed, sorted rows (top-N + optional "Other"). */
  rows: BreakdownRow[];
  /** Canonical values currently selected as filters (for highlight). */
  activeValues: Set<string>;
  /**
   * Called when a clickable value row is toggled. Omit to render the value rows inert, for
   * surfaces with no member list to filter.
   */
  onRowClick?: (row: BreakdownRow) => void;
  /** Called when the aggregated "Other" row is clicked, to reveal its values. */
  onShowOther?: () => void;
  /**
   * What a value row's activation does. Defaults to `toggle`; pass `navigate`
   * when the click leaves this surface and each row will state where it goes.
   */
  rowIntent?: BreakdownRowIntent;
  /** Optional empty-state message when there are no rows. */
  emptyMessage?: string;
}

/**
 * A labeled list of horizontal proportion bars. A row is clickable when its
 * handler is supplied (`onShowOther` for the aggregated "Other" row,
 * `onRowClick` for every other) and inert otherwise.
 */
const BreakdownReport: React.FC<BreakdownReportProps> = ({
  rows,
  activeValues,
  onRowClick,
  onShowOther,
  rowIntent = 'toggle',
  emptyMessage = 'No data',
}) => {
  if (rows.length === 0) {
    return <p className="text-xs text-neutral-500 py-1">{emptyMessage}</p>;
  }

  return (
    <div className="space-y-1.5">
      {rows.map((row) => {
        const isOther = row.value === OTHER_VALUE;
        const isActive = activeValues.has(row.value);
        // Every row is clickable only when its handler is supplied: the "Other"
        // row needs a details handler, a value row needs a filter toggle.
        const clickable = isOther ? !!onShowOther : !!onRowClick;
        // A navigating row is not a toggle, so it neither carries nor claims a
        // pressed state — and it names its destination in its own accessible
        // name, before activation rather than after it.
        const navigates = clickable && !isOther && rowIntent === 'navigate';

        return (
          <ProportionRow
            key={row.value}
            pct={row.pct}
            active={isActive}
            onClick={
              clickable
                ? () => {
                    if (isOther) onShowOther?.();
                    else onRowClick?.(row);
                  }
                : undefined
            }
            pressed={!isOther && clickable && !navigates ? isActive : undefined}
            ariaLabel={
              navigates
                ? `Filter Members by ${row.label} — ${row.count.toLocaleString()} members. Opens the Members tab.`
                : undefined
            }
          >
            <span
              className={`truncate text-xs ${isActive ? 'font-semibold text-primary-text' : 'text-neutral-800'} ${isOther ? 'italic text-neutral-500' : ''}`}
              title={row.label}
            >
              {row.label}
              {isOther && clickable && (
                <span className="ml-1.5 not-italic text-primary-text">View →</span>
              )}
            </span>
            {/* The destination stated on the row: visible, not hover-only,
                and not colour alone. */}
            {navigates && (
              <span
                aria-hidden="true"
                className="flex-shrink-0 text-xs font-medium text-primary-text"
              >
                Filter Members →
              </span>
            )}
            <span className="flex-shrink-0 text-xs font-medium text-neutral-600 tabular-nums">
              {row.count.toLocaleString()}
              <span className="ml-1 text-neutral-400">{row.pct.toFixed(0)}%</span>
            </span>
          </ProportionRow>
        );
      })}
    </div>
  );
};

export default BreakdownReport;
