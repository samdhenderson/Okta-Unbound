/**
 * @module sidepanel/components/home/ask/GrantingGroupPicker
 * @description The group picker a concierge card narrows to one app's assigned
 * groups — "what's inside a group that grants Salesforce?".
 *
 * Every assigned group is listed by name, alphabetically; nothing is ranked or
 * picked for the reader. A list long enough to scan gets a filter. "Choose any
 * group" drops the narrowing and returns the ordinary picker.
 */
import React, { useState } from 'react';
import Button from '../../shared/Button';
import Icon from '../../shared/Icon';
import Input from '../../shared/Input';
import type { EntityRef } from '../../../ask/slots';
import type { ScopedList } from '../../../hooks/useAskScope';

/** Past this many groups, the list gets a filter. */
const FILTER_FROM = 8;

/** Props for {@link GrantingGroupPicker}. */
export interface GrantingGroupPickerProps {
  /** The region's id, which the active pill's `aria-controls` names. */
  id: string;
  /** The app whose groups are offered. */
  app: EntityRef;
  /** Its assigned groups. */
  groups: ScopedList<EntityRef>;
  /** Fill the slot. */
  onPick: (group: EntityRef) => void;
  /** Read the groups again after a failed read. */
  onRetry: () => void;
  /** Offer every group instead. */
  onUnscope: () => void;
}

/**
 * Render the picker.
 *
 * @param props - See {@link GrantingGroupPickerProps}.
 */
const GrantingGroupPicker: React.FC<GrantingGroupPickerProps> = ({
  id,
  app,
  groups,
  onPick,
  onRetry,
  onUnscope,
}) => {
  const [filter, setFilter] = useState('');
  const needle = filter.trim().toLowerCase();

  let body: React.ReactNode;
  if (groups.status === 'loading') {
    body = (
      <p role="status" className="text-xs text-neutral-600">
        Reading the groups {app.name} is assigned to…
      </p>
    );
  } else if (groups.status === 'failed') {
    body = (
      <div className="space-y-2">
        <p role="alert" className="text-xs text-neutral-700">
          The groups {app.name} is assigned to couldn’t be read, so none can be offered.
        </p>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  } else if (groups.items.length === 0) {
    body = (
      <p role="status" className="text-xs text-neutral-600">
        {app.name} is assigned to no group.
      </p>
    );
  } else {
    const shown = needle
      ? groups.items.filter((group) => group.name.toLowerCase().includes(needle))
      : groups.items;
    body = (
      <div className="space-y-2">
        {groups.items.length > FILTER_FROM && (
          <Input
            value={filter}
            onChange={setFilter}
            size="sm"
            type="search"
            ariaLabel={`Filter the groups that grant ${app.name}`}
            placeholder="Filter groups"
            icon={<Icon type="search" size="sm" />}
          />
        )}
        <ul aria-label={`Groups that grant ${app.name}`} className="flex flex-wrap gap-1.5">
          {shown.map((group) => (
            <li key={group.id}>
              <Button size="xs" variant="secondary" onClick={() => onPick(group)}>
                {group.name}
              </Button>
            </li>
          ))}
        </ul>
        {shown.length === 0 && (
          <p className="text-xs text-neutral-600">
            No group that grants {app.name} matches “{filter.trim()}”.
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      id={id}
      role="group"
      aria-label={`Choose a group that grants ${app.name}`}
      className="space-y-2"
    >
      {body}
      <Button variant="link" size="xs" onClick={onUnscope}>
        Choose any group
      </Button>
    </div>
  );
};

export default GrantingGroupPicker;
