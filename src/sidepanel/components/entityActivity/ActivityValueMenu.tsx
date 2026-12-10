/**
 * @module sidepanel/components/entityActivity/ActivityValueMenu
 * @description The menu a pressed value opens, on a row's line 2 or in the detail sheet: Only
 * this, Exclude, then Copy. It opens in flow, under the thing that was pressed.
 *
 * @remarks
 * - A thin layer over the shared `Menu`, so focus, Escape and the keys are the shared ones.
 * - `onFilter` sets, it does not toggle: pressing *Only this* twice does the same thing twice.
 *   A caller extends the menu with `extraItems` (Open, Open in Okta) that sit before Copy.
 * - Copy says what it copies: *Copy name*, or *Copy ID* when no event named it, *Copy IP*,
 *   *Copy event type*, *Copy country*.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Menu, type MenuAlign, type MenuItem } from '../shared';
import type { FacetKey } from '../../activity/activityFilterModel';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';

/** Props for {@link ActivityValueMenu}. */
export interface ActivityValueMenuProps {
  open: boolean;
  onClose: () => void;
  /** The pressed value; focus returns here on close. */
  returnFocusTo: React.RefObject<HTMLElement | null>;
  facet: FacetKey;
  value: string;
  /** The name an event gave it; `null` when none did. */
  label: string | null;
  onFilter: (key: FacetKey, value: string, side: 'include' | 'exclude') => void;
  extraItems?: readonly MenuItem[];
  align?: MenuAlign;
  id?: string;
}

/** What Copy puts on the clipboard, in the menu's own words. */
function copyWord(facet: FacetKey, label: string | null): string {
  if (facet === 'sourceIp') return 'IP';
  if (facet === 'eventType') return 'event type';
  if (facet === 'country') return 'country';
  return label === null ? 'ID' : 'name';
}

/** The value menu. */
const ActivityValueMenu: React.FC<ActivityValueMenuProps> = ({
  open,
  onClose,
  returnFocusTo,
  facet,
  value,
  label,
  onFilter,
  extraItems = [],
  align = 'start',
  id,
}) => {
  const { copy } = useCopyToClipboard();
  const name = label ?? value;
  return (
    <Menu
      id={id}
      open={open}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      align={align}
      label={`Actions for ${name}`}
      items={[
        { id: 'only', label: 'Only this', onSelect: () => onFilter(facet, value, 'include') },
        { id: 'exclude', label: 'Exclude', onSelect: () => onFilter(facet, value, 'exclude') },
        ...extraItems,
        { id: 'copy', label: `Copy ${copyWord(facet, label)}`, onSelect: () => void copy(name) },
      ]}
    />
  );
};

export default ActivityValueMenu;
