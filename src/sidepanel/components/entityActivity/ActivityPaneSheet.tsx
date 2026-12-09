/**
 * @module sidepanel/components/entityActivity/ActivityPaneSheet
 * @description The pane's detail sheet with the value menu its pressed values open: the sheet
 * reports which value was pressed and where, and this opens `ActivityValueMenu` under it.
 *
 * @remarks
 * - The menu opens in flow, so it is placed into the pressed value's own row inside the sheet.
 *   It closes when the sheet moves to another event, whose values are not the ones it was for.
 * - *Only this* and *Exclude* set the filter, never toggle it.
 *
 * @see docs/activity.md
 */
import React, { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FacetKey } from '../../activity/activityFilterModel';
import ActivityDetailSheet, { type ActivityDetailSheetProps } from './ActivityDetailSheet';
import ActivityValueMenu from './ActivityValueMenu';

/** Props for {@link ActivityPaneSheet}. */
export interface ActivityPaneSheetProps extends Omit<ActivityDetailSheetProps, 'onValueMenu'> {
  /** Set a filter from a pressed value (`useActivityFilters().only`). */
  onFilter: (key: FacetKey, value: string, side: 'include' | 'exclude') => void;
  /** What the pressed value is called, from the facets read; `null` when no event named it. */
  labelOf: (key: FacetKey, value: string) => string | null;
}

/** The value a menu is open for, and the row it sits in. */
interface PressedValue {
  facet: FacetKey;
  value: string;
  host: HTMLElement;
}

/** The sheet and its value menu. */
const ActivityPaneSheet: React.FC<ActivityPaneSheetProps> = ({ onFilter, labelOf, ...sheet }) => {
  const [pressed, setPressed] = useState<PressedValue | null>(null);
  const [forItem, setForItem] = useState(sheet.item?.id ?? null);
  const anchor = useRef<HTMLElement | null>(null);
  if (forItem !== (sheet.item?.id ?? null)) {
    setForItem(sheet.item?.id ?? null);
    setPressed(null);
  }

  const onValueMenu = useCallback(
    (facet: FacetKey, value: string, _label: string, el: HTMLElement) => {
      anchor.current = el;
      const host = el.parentElement;
      if (host) setPressed({ facet, value, host });
    },
    [],
  );

  return (
    <>
      <ActivityDetailSheet {...sheet} onValueMenu={onValueMenu} />
      {pressed &&
        createPortal(
          <ActivityValueMenu
            open
            onClose={() => setPressed(null)}
            returnFocusTo={anchor}
            facet={pressed.facet}
            value={pressed.value}
            label={labelOf(pressed.facet, pressed.value)}
            onFilter={onFilter}
          />,
          pressed.host,
        )}
    </>
  );
};

export default ActivityPaneSheet;
