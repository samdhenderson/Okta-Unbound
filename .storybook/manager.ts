/**
 * Storybook manager (the chrome around the canvas): applies the site theme.
 * See docs/docs-site.md, "Theme and brand".
 * @module
 */
import { addons } from 'storybook/manager-api';
import { renderLabel } from './folder-pages';
import theme from './theme';

addons.setConfig({
  theme,
  // Every heading starts open and shows its folders; the folders start closed.
  // A folder with an overview page opens it when its name is pressed.
  sidebar: { collapsedRoots: [], renderLabel },
});
