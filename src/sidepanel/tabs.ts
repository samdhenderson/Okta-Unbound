/**
 * @module sidepanel/tabs
 * @description Central registry of the side panel's top-level tabs.
 *
 * Single source of truth for the tab id union, the display order/labels the
 * navigation bar renders, and the migration of retired tab ids persisted by
 * older versions. Adding a top-level section means adding one entry here.
 *
 * {@link TAB_DEFS} is every section; {@link RAIL_TAB_DEFS} is the subset the
 * icon rail gives a permanent glyph to. They differ by {@link TabDef.railHidden},
 * which Explorer, History and Selection carry: the first two are reached through
 * the ⌘K palette, Selection also through `ContextBar`'s count (ADR-0005). Anything
 * enumerating sections — the palette, the id migration, a destination label —
 * reads `TAB_DEFS`; only the rail reads the shorter list.
 */
import type { IconType } from './components/shared/Icon';
import { FEATURE_FLAGS } from './featureFlags';

/** Identifier for each top-level side-panel tab. */
export type TabType =
  | 'home'
  | 'rules'
  | 'users'
  | 'groups'
  | 'apps'
  | 'policies'
  | 'export'
  | 'explorer'
  | 'history'
  | 'selection';

/** One top-level tab: its stable id, its visible label, and its rail glyph. */
export interface TabDef {
  /** Stable id, persisted in `chrome.storage.local` and matched on restore. */
  id: TabType;
  /**
   * Visible label. Also the tab's accessible name in the icon rail, where it is
   * the only text an inactive (icon-only) tab exposes — keep it short enough to
   * unfurl inside a 360px panel.
   */
  label: string;
  /**
   * Glyph shown by the `rail` variant of the shared `Tabs` strip. Every name
   * must already exist in the {@link IconType} registry; the rail is icon-first,
   * so a tab without a distinct glyph is not addable here.
   */
  icon: IconType;
  /**
   * Set when this section has no seat in the icon rail. The tab is otherwise
   * ordinary: a real `TabType`, persisted and restored, linkable, and listed in
   * the palette.
   */
  railHidden?: true;
}

/**
 * The top-level tabs in display order, with their visible labels and rail glyphs.
 *
 * @remarks The `policies` label is `'Policies'`, not `'Auth Policies'` — the rail
 * unfurls one label at a time and the shorter word survives a 360px panel. The
 * export descriptor's `displayName: 'Auth Policies'` is a separate concept.
 */
const ALL_TAB_DEFS: ReadonlyArray<TabDef> = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'users', label: 'Users', icon: 'user' },
  { id: 'groups', label: 'Groups', icon: 'users' },
  { id: 'apps', label: 'Apps', icon: 'app' },
  { id: 'rules', label: 'Rules', icon: 'bolt' },
  { id: 'policies', label: 'Policies', icon: 'shield' },
  { id: 'export', label: 'Export', icon: 'download' },
  // Power-user sections: reached through ⌘K, no permanent rail seat.
  { id: 'explorer', label: 'Explorer', icon: 'terminal', railHidden: true },
  { id: 'history', label: 'History', icon: 'clipboard', railHidden: true },
  // Reached from `ContextBar`'s Selection count, which appears only when the
  // basket has something in it (ADR-0005).
  { id: 'selection', label: 'Selection', icon: 'clipboard-check', railHidden: true },
];

/** Sections withheld from this build by {@link FEATURE_FLAGS}. */
const FLAGGED_OFF: ReadonlySet<TabType> = new Set(FEATURE_FLAGS.explorer ? [] : ['explorer']);

/**
 * The top-level tabs in display order, with their visible labels and rail glyphs.
 *
 * A section behind a `false` {@link FEATURE_FLAGS} entry is absent here, which
 * is what makes it unreachable: the palette, the rail and the persisted-tab
 * migration all enumerate this list, and a saved id that is not in it restores
 * to `'home'`.
 */
export const TAB_DEFS: ReadonlyArray<TabDef> = ALL_TAB_DEFS.filter(
  (def) => !FLAGGED_OFF.has(def.id),
);

/**
 * The tabs the icon rail actually renders, in display order. A strict subset of
 * {@link TAB_DEFS}, never a second registry — reading this where a section
 * enumeration is meant makes a rail-hidden section unreachable.
 */
export const RAIL_TAB_DEFS: ReadonlyArray<TabDef> = TAB_DEFS.filter((def) => !def.railHidden);

/** Retired tab ids from earlier versions mapped to their current equivalents. */
const LEGACY_TAB_MAP: Readonly<Record<string, TabType>> = {
  overview: 'home',
  dashboard: 'home',
  operations: 'home',
  security: 'home',
  undo: 'history',
};

/**
 * Resolve a persisted tab id (which may predate the current tab set) to a valid
 * {@link TabType}.
 *
 * Current ids pass through unchanged; retired ids map to their successors; any
 * unrecognized value falls back to `'home'`, where a first-time user lands.
 *
 * @param saved - The raw tab id read from `chrome.storage.local`.
 * @returns A valid current tab id.
 */
export function migrateLegacyTabId(saved: string): TabType {
  if (TAB_DEFS.some((tab) => tab.id === saved)) {
    return saved as TabType;
  }
  return LEGACY_TAB_MAP[saved] ?? 'home';
}
