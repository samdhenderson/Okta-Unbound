/**
 * @module sidepanel/components/entityActivity/ActivityControls
 * @description An Activity pane's controls: the range and the kind (each a
 * new read), the list/timeline view, and the filters on who acted and failures
 * (narrowing what was read), with a chip per filter in force.
 *
 * @remarks
 * - A range or kind change reads again and says so on its control, with its cost. Who acted
 *   and *Failed only* never read again.
 * - A filter chip prints the label of the pill that set it.
 * - Pill counts appear only when the window is fully read, because a page is not a total.
 *
 * @see docs/activity.md
 */
import React, { useId, useState } from 'react';
import { FilterPill, FilterToggle, IconButton, Select } from '../shared';
import Icon from '../shared/Icon';
import { formatDay, formatMoment } from '../../../shared/utils/dateFormat';
import {
  ACTIVITY_PRESETS,
  ACTIVITY_PRESET_LABELS,
  type ActivityRangePreset,
} from '../../activity/activityWindow';
import {
  ACTIVITY_KINDS,
  ACTIVITY_KIND_LABELS,
  type ActivityKind,
} from '../../activity/activitySentences';
import { ACTOR_GROUPS, type ActorGroup } from '../../activity/actorAttribution';
import {
  ACTOR_GROUP_LABELS,
  activeFilterCount,
  type ActivityFilterState,
} from '../../activity/activityFilters';
import { READ_COST } from './activityCopy';

/** Props for {@link ActivityControls}. */
export interface ActivityControlsProps {
  /** The preset in force; omitted where the range is a custom window set elsewhere. */
  preset?: ActivityRangePreset;
  onPresetChange?: (preset: ActivityRangePreset) => void;
  /** List or timeline; the toggle is omitted when no timeline is offered. */
  view?: 'list' | 'timeline';
  onViewChange?: (view: 'list' | 'timeline') => void;
  filters: ActivityFilterState;
  onFiltersChange: (filters: ActivityFilterState) => void;
  /** Per-kind and per-actor-group counts, given only when the window is fully read. A kind is a new read. */
  kindCounts: Partial<Record<ActivityKind, number>> | null;
  actorCounts: Partial<Record<ActorGroup, number>> | null;
  /** The kinds present in what was read, so empty kinds offer no pill. */
  presentKinds: ReadonlySet<ActivityKind>;
  /** Something to the left of the range: a view switch, a heading. */
  leading?: React.ReactNode;
}

/** The controls. */
const ActivityControls: React.FC<ActivityControlsProps> = ({
  preset,
  onPresetChange,
  view,
  onViewChange,
  filters,
  onFiltersChange,
  kindCounts,
  actorCounts,
  presentKinds,
  leading,
}) => {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const set = (patch: Partial<ActivityFilterState>) => onFiltersChange({ ...filters, ...patch });
  const counted = (label: string, count: number | undefined) =>
    count === undefined ? label : `${label} ${count.toLocaleString()}`;

  const chips: { label: string; clear: () => void }[] = [];
  if (filters.kind)
    chips.push({
      label: `Kind: ${ACTIVITY_KIND_LABELS[filters.kind]}`,
      clear: () => set({ kind: null }),
    });
  if (filters.actor)
    chips.push({
      label: `Actor: ${ACTOR_GROUP_LABELS[filters.actor]}`,
      clear: () => set({ actor: null }),
    });
  if (filters.failedOnly)
    chips.push({ label: 'Outcome: Failed', clear: () => set({ failedOnly: false }) });
  if (filters.brush) {
    chips.push({
      label: filters.brush.day
        ? `Day: ${formatDay(filters.brush.from)}`
        : `Window: ${formatMoment(filters.brush.from)} – ${formatMoment(filters.brush.to)}`,
      clear: () => set({ brush: null }),
    });
  }

  return (
    <div className="space-y-(--sp-inline)">
      <div className="flex flex-wrap items-center gap-(--sp-inline)">
        {leading}
        <div className="flex-1" />
        {preset && onPresetChange && (
          <span title={`Changing the range reads again. ${READ_COST}`}>
            <Select
              size="sm"
              ariaLabel="Time range"
              value={preset}
              onChange={(value) => onPresetChange(value as ActivityRangePreset)}
              options={ACTIVITY_PRESETS.map((value) => ({
                value,
                label: ACTIVITY_PRESET_LABELS[value],
              }))}
            />
          </span>
        )}
        {view && onViewChange && (
          <IconButton
            label="Timeline"
            variant="ghost"
            size="sm"
            active={view === 'timeline'}
            onClick={() => onViewChange(view === 'list' ? 'timeline' : 'list')}
          >
            <Icon type="chart" size="sm" />
          </IconButton>
        )}
        <FilterToggle
          open={open}
          activeCount={activeFilterCount(filters)}
          onToggle={() => setOpen((value) => !value)}
          controls={panelId}
        />
      </div>

      {open && (
        <div
          id={panelId}
          className="space-y-(--sp-inline) rounded-md border border-neutral-200 bg-white p-(--sp-row-x)"
        >
          <div
            role="group"
            aria-label="Filter by kind"
            className="flex flex-wrap gap-(--sp-inline)"
          >
            <FilterPill active={filters.kind === null} onClick={() => set({ kind: null })}>
              All kinds
            </FilterPill>
            {ACTIVITY_KINDS.filter((kind) => presentKinds.has(kind)).map((kind) => (
              <FilterPill key={kind} active={filters.kind === kind} onClick={() => set({ kind })}>
                {counted(ACTIVITY_KIND_LABELS[kind], kindCounts?.[kind])}
              </FilterPill>
            ))}
          </div>
          <p className="text-xs text-neutral-600">{`Choosing a kind reads again, asking Okta for that kind alone. ${READ_COST}`}</p>
          <div
            role="group"
            aria-label="Filter by who acted"
            className="flex flex-wrap gap-(--sp-inline)"
          >
            <FilterPill active={filters.actor === null} onClick={() => set({ actor: null })}>
              Anyone
            </FilterPill>
            {ACTOR_GROUPS.map((group) => (
              <FilterPill
                key={group}
                active={filters.actor === group}
                onClick={() => set({ actor: group })}
              >
                {counted(ACTOR_GROUP_LABELS[group], actorCounts?.[group])}
              </FilterPill>
            ))}
            <FilterPill
              active={filters.failedOnly}
              onClick={() => set({ failedOnly: !filters.failedOnly })}
            >
              Failed only
            </FilterPill>
          </div>
        </div>
      )}

      {chips.length > 0 && (
        <ul aria-label="Filters in force" className="flex flex-wrap gap-(--sp-inline)">
          {chips.map((chip) => (
            <li
              key={chip.label}
              className="inline-flex items-center gap-1 rounded-full border border-primary-highlight bg-primary-light py-0.5 pl-2.5 pr-0.5 text-xs text-primary-text"
            >
              {chip.label}
              <IconButton
                label={`Clear ${chip.label}`}
                variant="ghost"
                size="sm"
                onClick={chip.clear}
              >
                <Icon type="close" size="xs" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default ActivityControls;
