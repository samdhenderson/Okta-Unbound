/**
 * @module sidepanel/components/history/HistoryFilterRow
 * @description The History tab's search and filter row: a search field over the names and ids
 * each entry stores, and three filter pills (All, Undoable, Failed).
 *
 * @remarks
 * - Fully controlled. The viewer owns the query and the axis.
 * - The filtering is `filterRuns` (`historyRuns`), which reads an entry's status and
 *   undoability verdict, never its copy.
 * - At the 360px floor the field takes its own line, and the pills wrap beneath it.
 */
import React from 'react';
import { FilterPill, Input } from '../shared';
import Icon from '../shared/Icon';
import type { HistoryFilter } from './historyRuns';

/** Props for {@link HistoryFilterRow}. */
export interface HistoryFilterRowProps {
  /** The search field's text. */
  query: string;
  /** Called with the new text on each keystroke. */
  onQueryChange: (query: string) => void;
  /** The active filter axis. */
  filter: HistoryFilter;
  /** Called with the axis a pill selects. */
  onFilterChange: (filter: HistoryFilter) => void;
}

/** The three axes, in the order the pills render. */
const FILTERS: ReadonlyArray<{ value: HistoryFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'undoable', label: 'Undoable' },
  { value: 'failed', label: 'Failed' },
];

/** Render the History search field and its filter pills. */
const HistoryFilterRow: React.FC<HistoryFilterRowProps> = ({
  query,
  onQueryChange,
  filter,
  onFilterChange,
}) => (
  <div className="flex flex-wrap items-center gap-(--sp-toolbar)">
    <div className="min-w-48 flex-1">
      <Input
        type="search"
        value={query}
        onChange={onQueryChange}
        ariaLabel="Search history"
        placeholder="Search names and ids"
        icon={<Icon type="search" size="md" className="text-neutral-400" />}
        fullWidth
      />
    </div>
    <div className="flex items-center gap-(--sp-inline)" role="group" aria-label="Show">
      {FILTERS.map(({ value, label }) => (
        <FilterPill key={value} active={filter === value} onClick={() => onFilterChange(value)}>
          {label}
        </FilterPill>
      ))}
    </div>
  </div>
);

export default HistoryFilterRow;
