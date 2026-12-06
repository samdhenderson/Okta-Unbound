/**
 * @module sidepanel/tabs
 * @description The registry of the side panel's top-level tabs: the tab id union, the display
 * order, the labels and glyphs the launchpad's **Go to** grid renders, and the migration of
 * retired tab ids persisted by older versions.
 *
 * @remarks
 * - Adding a top-level section means adding one entry here.
 * - Anything enumerating sections reads {@link TAB_DEFS}: Go to (every section, Selection
 *   included), the id migration, a destination label.
 *
 * @see docs/page-shell.md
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

/** One top-level tab: its stable id, its visible label, and its glyph. */
export interface TabDef {
  /** Stable id, persisted in `chrome.storage.local` and matched on restore. */
  id: TabType;
  /**
   * Visible label: the section's button in Go to and its name in the address.
   * Keep it short enough to sit in a Go to cell inside a 360px panel.
   */
  label: string;
  /** Glyph beside the label in Go to, from the {@link IconType} registry. */
  icon: IconType;
}

/**
 * Every top-level tab in display order, before {@link FEATURE_FLAGS} filtering.
 *
 * @remarks The `policies` label is `'Policies'`, not `'Auth Policies'`, because the
 * shorter word fits a Go to cell in a 360px panel. The export descriptor's
 * `displayName: 'Auth Policies'` is a separate concept.
 */
const ALL_TAB_DEFS: ReadonlyArray<TabDef> = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'users', label: 'Users', icon: 'user' },
  { id: 'groups', label: 'Groups', icon: 'users' },
  { id: 'apps', label: 'Apps', icon: 'app' },
  { id: 'rules', label: 'Rules', icon: 'bolt' },
  { id: 'policies', label: 'Policies', icon: 'shield' },
  { id: 'export', label: 'Export', icon: 'download' },
  { id: 'explorer', label: 'Explorer', icon: 'terminal' },
  { id: 'history', label: 'History', icon: 'clipboard' },
  // In Go to as well as behind the selection count: the count appears only
  // while something is ticked, and Go to is how saved Collections are reached
  // with nothing ticked.
  { id: 'selection', label: 'Selection', icon: 'clipboard-check' },
];

/** Sections withheld from this build by {@link FEATURE_FLAGS}. */
const FLAGGED_OFF: ReadonlySet<TabType> = new Set(FEATURE_FLAGS.explorer ? [] : ['explorer']);

/**
 * The top-level tabs in display order, with their visible labels and glyphs.
 *
 * A section behind a `false` {@link FEATURE_FLAGS} entry is absent here, which
 * is what makes it unreachable: Go to and the persisted-tab migration both
 * enumerate this list, and a saved id that is not in it restores to `'home'`.
 */
export const TAB_DEFS: ReadonlyArray<TabDef> = ALL_TAB_DEFS.filter(
  (def) => !FLAGGED_OFF.has(def.id),
);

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
