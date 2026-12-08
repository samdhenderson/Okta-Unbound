/**
 * @module sidepanel/components/panelTop/sectionSwitcherModel
 * @description The path field's section switcher, as data: one row per section, saying where
 * that section's tab was left.
 *
 * @see docs/page-shell.md
 */
import type { PanelPlaces } from '../../contexts/PanelAddressContext';
import type { TabDef, TabType } from '../../tabs';
import type { IconType } from '../shared/Icon';

/** One section in the switcher. */
export interface SwitcherRow {
  /** The section. */
  tabId: TabType;
  /** Its label, from `TAB_DEFS`. */
  label: string;
  /** Its glyph, the one Go to shows. */
  icon: IconType;
  /**
   * Where the tab was left: the entity's name, or a pushed view's own name.
   * `null` when the tab is at its root or has never been opened, which the
   * switcher draws as a dash, not a control.
   */
  place: string | null;
  /** Whether this is the section on screen. */
  isCurrent: boolean;
}

/**
 * The switcher's rows, in `sections` order.
 *
 * @param sections - The sections to list: `TAB_DEFS`, as Go to lists them.
 * @param places - Each tab's last published address.
 * @param activeTab - The section on screen.
 */
export function switcherRows(
  sections: ReadonlyArray<TabDef>,
  places: PanelPlaces,
  activeTab: TabType,
): SwitcherRow[] {
  return sections.map(({ id, label, icon }) => {
    const entry = places.get(id);
    return {
      tabId: id,
      label,
      icon,
      place: entry?.name ?? entry?.current ?? null,
      isCurrent: id === activeTab,
    };
  });
}
