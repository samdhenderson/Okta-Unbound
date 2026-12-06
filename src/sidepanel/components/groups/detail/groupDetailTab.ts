/**
 * @module sidepanel/components/groups/detail/groupDetailTab
 * @description The names of a group detail rung's panes, on their own, so the navigation
 * layer can address a pane without importing the rung that renders it.
 *
 * @remarks
 * - Importing the rung here would close an import cycle through the selection store.
 */

/** Which tabbed pane is on screen. A caller may push the group's rung *at* one. */
export type GroupDetailTab = 'members' | 'access' | 'rules' | 'insights' | 'activity';

/**
 * A section inside the Insights pane that a caller may land on directly:
 * opened, scrolled to, and readied for its next press.
 */
export type GroupInsightsSection = 'mfa-coverage';
