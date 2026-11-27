/**
 * @module sidepanel/components/apps/detail/appDetailTab
 * @description The names of an app detail rung's panes, on their own so the
 * navigation layer can address a pane without importing the rung that renders it.
 */

/** Which tabbed pane is on screen. Access is the one an app opens on. */
export type AppDetailTab = 'access' | 'profiles' | 'activity';

/** Narrow a tab strip's key to an {@link AppDetailTab}. */
export function isAppDetailTab(key: string): key is AppDetailTab {
  return key === 'access' || key === 'profiles' || key === 'activity';
}
