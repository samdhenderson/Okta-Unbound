/**
 * @module sidepanel/components/entityActivity/ActivityFilterChips
 * @description The filters in force, one removable chip each, ending in Clear filters.
 *
 * @remarks
 * - A chip prints the word of the facet the reader pressed (`Actor`, `Kind`…), `Not` for an
 *   exclude. An id no event named prints truncated, in mono, with the full id in `title`.
 * - Search is not a chip: its field shows it. Clear filters empties the search too.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Button, IconButton } from '../shared';
import Icon from '../shared/Icon';
import type { ActivityFilters } from '../../activity/activityFilterModel';
import { chipsOf, removeChip, type LabelOf } from './activityFilterEdits';

/** Props for {@link ActivityFilterChips}. */
export interface ActivityFilterChipsProps {
  filters: ActivityFilters;
  labelOf: LabelOf;
  onChange: (filters: ActivityFilters) => void;
  /** Clear filters: every filter and the search text. */
  onClear: () => void;
  /** Why the kind was picked out of the read here, for the kind chip's `title`. */
  kindTitle?: string | null;
}

/** The chips. Renders nothing when no chip is in force. */
const ActivityFilterChips: React.FC<ActivityFilterChipsProps> = ({
  filters,
  labelOf,
  onChange,
  onClear,
  kindTitle = null,
}) => {
  const chips = chipsOf(filters, labelOf);
  if (chips.length === 0) return null;
  return (
    <ul
      aria-label="Filters in force"
      className="flex flex-wrap items-center gap-(--sp-inline) px-(--sp-row-x) pt-(--sp-inline)"
    >
      {chips.map((chip) => {
        const printed = chip.prefix ? `${chip.prefix}: ${chip.text}` : chip.text;
        return (
          <li
            key={chip.id}
            title={
              chip.ref.type === 'value' && chip.ref.key === 'kind' && kindTitle
                ? kindTitle
                : chip.title
            }
            className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-primary-highlight bg-primary-light py-0.5 pl-2 pr-0.5 text-xs text-primary-text"
          >
            <span className="min-w-0 truncate">
              {chip.prefix && `${chip.prefix}: `}
              <span className={chip.mono ? 'font-mono' : undefined}>{chip.text}</span>
            </span>
            <IconButton
              label={`Remove ${printed}`}
              variant="subtle"
              size="sm"
              onClick={() => onChange(removeChip(filters, chip.ref))}
            >
              <Icon type="close" size="sm" />
            </IconButton>
          </li>
        );
      })}
      <li>
        <Button variant="link" size="xs" onClick={onClear}>
          Clear filters
        </Button>
      </li>
    </ul>
  );
};

export default ActivityFilterChips;
