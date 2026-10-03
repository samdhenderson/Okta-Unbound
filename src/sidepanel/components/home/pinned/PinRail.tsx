/**
 * @module sidepanel/components/home/pinned/PinRail
 * @description The Pinned card's pins as a row of toggles: one is selected,
 * and selecting another shows its facts below. A kind filter sits above it
 * once the pins span more than one kind.
 */
import React from 'react';
import FilterPill from '../../shared/FilterPill';
import Icon from '../../shared/Icon';
import { KIND_ICON } from '../jumpDestinations';
import type { WorkingSetKind, WorkingSetRef } from '../../../../shared/storage/workingSetStore';
import type { PinFilter } from '../../../hooks/useHomePinned';

/** The filter label for each kind, plural. */
const KIND_FILTER_LABEL: Readonly<Record<WorkingSetKind, string>> = {
  group: 'Groups',
  user: 'Users',
  app: 'Apps',
  rule: 'Rules',
};

/** Props for {@link PinRail}. */
export interface PinRailProps {
  /** The kinds present among the pins. */
  kinds: WorkingSetKind[];
  /** The filter in force. */
  filter: PinFilter;
  /** Choose a filter. */
  onFilter: (filter: PinFilter) => void;
  /** The pins the filter shows. */
  pins: WorkingSetRef[];
  /** The selected pin. */
  selected: WorkingSetRef | null;
  /** Select a pin. */
  onSelect: (pin: WorkingSetRef) => void;
}

const same = (a: WorkingSetRef | null, b: WorkingSetRef) => a?.kind === b.kind && a.id === b.id;

/**
 * Render the filter and the rail.
 *
 * @param props - See {@link PinRailProps}.
 */
const PinRail: React.FC<PinRailProps> = ({ kinds, filter, onFilter, pins, selected, onSelect }) => (
  <div className="space-y-2">
    {kinds.length > 1 && (
      <div role="group" aria-label="Show pins" className="flex flex-wrap gap-1.5">
        <FilterPill active={filter === 'all'} onClick={() => onFilter('all')}>
          All
        </FilterPill>
        {kinds.map((kind) => (
          <FilterPill key={kind} active={filter === kind} onClick={() => onFilter(kind)}>
            {KIND_FILTER_LABEL[kind]}
          </FilterPill>
        ))}
      </div>
    )}
    <ul aria-label="Pins" className="flex flex-wrap gap-1.5">
      {pins.map((pin) => (
        <li key={`${pin.kind}:${pin.id}`} className="max-w-full">
          <FilterPill active={same(selected, pin)} onClick={() => onSelect(pin)} title={pin.name}>
            <span className="inline-flex min-w-0 max-w-48 items-center gap-1.5">
              <Icon type={KIND_ICON[pin.kind]} size="sm" className="shrink-0" />
              <span className="truncate">{pin.name}</span>
            </span>
          </FilterPill>
        </li>
      ))}
    </ul>
  </div>
);

export default PinRail;
