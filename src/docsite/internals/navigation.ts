/**
 * @module docsite/internals/navigation
 * @description Links between docs pages: Storybook's manager owns the URL, so a page asks it to navigate.
 * @see docs/docs-site.md
 */
import { createContext, useContext } from 'react';
import { addons } from 'storybook/preview-api';
import { NAVIGATE_URL } from 'storybook/internal/core-events';

/**
 * Ask the Storybook manager to open `href` (`?path=/docs/<id>--docs#anchor`).
 * False when there is no channel (outside Storybook): the caller lets the browser follow it.
 */
export function navigateDocs(href: string): boolean {
  try {
    addons.getChannel().emit(NAVIGATE_URL, href);
    return true;
  } catch {
    return false;
  }
}

/**
 * The URL a docs link carries for open-in-new-tab and copy-link. The preview is an
 * iframe beside the manager's index page, so `./?path=…` reaches the manager.
 */
export const managerUrl = (href: string): string => (href.startsWith('?') ? `./${href}` : href);

/** The anchor the manager's URL names, if any: a page opens with that entry expanded. */
export function currentHash(): string {
  try {
    return decodeURIComponent((window.parent ?? window).location.hash.slice(1));
  } catch {
    return '';
  }
}

/** Opens an entry on the current page: expands it and reveals it if it is hidden. */
export type Reveal = (anchor: string) => void;

export const RevealContext = createContext<Reveal | null>(null);

/** The page's reveal function, or null outside a module page. */
export const useReveal = (): Reveal | null => useContext(RevealContext);
