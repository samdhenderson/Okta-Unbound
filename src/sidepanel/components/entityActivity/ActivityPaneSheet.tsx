/**
 * @module sidepanel/components/entityActivity/ActivityPaneSheet
 * @description The pane's detail sheet with the value menu its pressed values open: the sheet
 * reports which value was pressed and where, and this opens `ActivityValueMenu` under it.
 *
 * @remarks
 * - The menu opens in flow, so it is placed into the pressed value's own row inside the sheet.
 *   It closes when the sheet moves to another event, whose values are not the ones it was for.
 * - *Only this* and *Exclude* set the filter, never toggle it. An entity the model built an
 *   Okta target for also offers *Open in Okta*, as a menu item.
 *
 * @see docs/activity.md
 */
import React, { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FacetKey } from '../../activity/activityFilterModel';
import { oktaAdminEntityUrl, type OktaAdminTarget } from '../../../shared/utils/oktaUrl';
import ActivityDetailSheet, { type ActivityDetailSheetProps } from './ActivityDetailSheet';
import type { MenuItem } from '../shared';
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
  okta: OktaAdminTarget | null;
}

/** *Open in Okta*, when the origin and target make a correct URL. */
function openInOkta(origin: string | null, target: OktaAdminTarget | null): MenuItem[] {
  const url = target ? oktaAdminEntityUrl(origin, target) : null;
  if (!url) return [];
  return [
    {
      id: 'open-in-okta',
      label: 'Open in Okta',
      onSelect: () => window.open(url, '_blank', 'noopener,noreferrer'),
    },
  ];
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
    (
      facet: FacetKey,
      value: string,
      _label: string,
      el: HTMLElement,
      okta?: OktaAdminTarget | null,
    ) => {
      anchor.current = el;
      // The row holding the button (`data-menu-host`, else its parent): the menu opens in flow under it.
      const host = el.closest<HTMLElement>('[data-menu-host]') ?? el.parentElement;
      if (host) setPressed({ facet, value, host, okta: okta ?? null });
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
            extraItems={openInOkta(sheet.oktaOrigin, pressed.okta)}
          />,
          pressed.host,
        )}
    </>
  );
};

export default ActivityPaneSheet;
