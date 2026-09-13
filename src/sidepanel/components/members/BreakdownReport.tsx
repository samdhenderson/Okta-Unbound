/**
 * @module sidepanel/components/members/BreakdownReport
 * @description Dependency-free list of horizontal proportion bars for a value distribution.
 *
 * Bars are plain divs sized by percentage. Both handlers are optional and a row
 * is interactive only when its handler is wired, so a read-only surface renders
 * the same report with no dead affordances.
 *
 * {@link BreakdownReportProps.rowIntent} distinguishes a row that toggles a facet
 * on the list beneath it from one that *leaves* for the Members tab. In
 * `navigate` mode a row states its destination and the filter it will apply on
 * the row itself, visibly and in the accessible name, and drops `aria-pressed`:
 * it is no longer a toggle, so it must not announce a pressed state.
 */
import React from 'react';
import type { BreakdownRow } from './memberAnalytics';
import { OTHER_VALUE } from './memberAnalytics';

/**
 * What activating a value row does: `toggle` switches a facet on the member list
 * rendered with it; `navigate` leaves for the Members tab and applies it there.
 */
export type BreakdownRowIntent = 'toggle' | 'navigate';

/** Props for {@link BreakdownReport}. */
interface BreakdownReportProps {
  /** Pre-computed, sorted rows (top-N + optional "Other"). */
  rows: BreakdownRow[];
  /** Canonical values currently selected as filters (for highlight). */
  activeValues: Set<string>;
  /**
   * Called when a clickable value row is toggled. **Omit to render the value rows
   * inert**, for surfaces with no member list to filter.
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
 * handler is supplied — `onShowOther` for the aggregated "Other" row,
 * `onRowClick` for every other — and inert otherwise.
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
          // A row-shaped raw <button> (the data-viz exception): a proportion bar
          // sized by percentage, not a list row — `ListRow` owns chrome only and
          // has no slot for the absolutely-positioned fill under the label.
          // `.press-subtle` for the same wide-target reason `ListRow` uses it.
          <button
            key={row.value}
            type="button"
            disabled={!clickable}
            onClick={() => {
              if (isOther) onShowOther?.();
              else onRowClick?.(row);
            }}
            className={`
              press-subtle relative w-full text-left rounded-md px-2.5 py-1.5
              transition-colors duration-(--dur-instant)
              ${clickable ? 'cursor-pointer hover:bg-neutral-50' : 'cursor-default'}
              ${isActive ? 'ring-1 ring-primary bg-primary-light/40' : ''}
            `
              .trim()
              .replace(/\s+/g, ' ')}
            aria-pressed={!isOther && clickable && !navigates ? isActive : undefined}
            aria-label={
              navigates
                ? `Filter Members by ${row.label} — ${row.count.toLocaleString()} members. Opens the Members tab.`
                : undefined
            }
          >
            {/* Proportion bar background */}
            <div
              className="absolute inset-y-0 left-0 rounded-md bg-neutral-100"
              style={{ width: '100%' }}
            />
            <div
              className={`absolute inset-y-0 left-0 rounded-md ${isActive ? 'bg-primary-highlight' : 'bg-primary-light'}`}
              style={{ width: `${Math.max(row.pct, 1.5)}%` }}
            />
            {/* Foreground content */}
            <div className="relative flex items-center justify-between gap-3">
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
            </div>
          </button>
        );
      })}
    </div>
  );
};

export default BreakdownReport;
