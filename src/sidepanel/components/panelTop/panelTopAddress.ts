/**
 * @module sidepanel/components/panelTop/panelTopAddress
 * @description Turns the published {@link PanelAddress} into what the address bar
 * draws, and names the place it describes.
 *
 * Pure: the active tab already decided everything — its section label, its
 * trail, its entity. This only picks the address bar's vocabulary out of it:
 * the section label goes back to the root, each intermediate crumb goes back
 * to its own level, and the name is the entity's or, on a pushed rung with no
 * entity, the view's own label.
 */
import type { PanelAddress } from '../../contexts/PanelAddressContext';
import type { AddressCrumb } from './AddressBar';
import type { PanelTopAddress } from './PanelTop';
import { TAB_DEFS, type TabType } from '../../tabs';
import type { WorkingSetKind } from '../../../shared/storage/workingSetStore';

/**
 * The address bar's data for `address`; with nothing published yet, the active
 * section alone, so the bar is never blank.
 *
 * @param address - The published address, or `null`.
 * @param activeTab - The section on screen, for the fallback label.
 */
export function toPanelTopAddress(
  address: PanelAddress | null,
  activeTab: TabType,
): PanelTopAddress {
  if (!address || address.tabId !== activeTab) {
    return { section: TAB_DEFS.find((def) => def.id === activeTab)?.label ?? activeTab };
  }
  const crumbs: AddressCrumb[] = address.trail.flatMap((crumb, index) =>
    crumb.onSelect
      ? [{ key: `${index}:${crumb.label}`, label: crumb.label, onSelect: crumb.onSelect }]
      : [],
  );
  return {
    section: address.section,
    onSectionClick: address.popToRoot ?? address.onUp,
    crumbs,
    name: address.name ?? address.current,
    id: address.id,
  };
}

/**
 * Identity of the place shown: a change crossfades the path and rolls the mark,
 * an unchanged key is the same place refreshed.
 *
 * @param address - The address bar's data.
 * @param activeTab - The section on screen.
 */
export function addressKeyOf(address: PanelTopAddress, activeTab: TabType): string {
  return `${activeTab}:${address.id ?? address.name ?? ''}`;
}

/** The kind of entity a section's detail rung opens — sections with no detail rung have none. */
const DETAIL_KIND: Partial<Record<TabType, WorkingSetKind>> = {
  groups: 'group',
  users: 'user',
  rules: 'rule',
};

/**
 * The entity the panel shows — kind, id and name — or `null` at a section root or
 * on a pushed rung that describes no entity.
 *
 * @param address - The published address, or `null`.
 */
export function panelEntityOf(
  address: PanelAddress | null,
): { kind: WorkingSetKind; id: string; name: string } | null {
  if (!address?.id || !address.name) return null;
  const kind = DETAIL_KIND[address.tabId];
  return kind ? { kind, id: address.id, name: address.name } : null;
}
