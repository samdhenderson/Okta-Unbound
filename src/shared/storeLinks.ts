/**
 * @module shared/storeLinks
 * @description The Chrome Web Store listing, read from `package.json` the way the GitHub
 * addresses are, so a re-listing is one edit.
 *
 * @remarks
 * - This is a module of its own, kept apart from `shared/githubLinks`, which holds GitHub
 *   addresses only.
 * - The URL's slug is the package name.
 * - Read only by the hosted build of the user guide (`guide/host.ts`). The extension has no
 *   reason to link to the store it was installed from.
 *
 * @see docs/guide.md
 */
import pkg from '../../package.json' with { type: 'json' };

/** The listing's id, the one part of the address that is not derivable. */
export const CHROME_WEB_STORE_ID: string = pkg.chromeWebStoreId;

/** The listing's full URL. */
export const CHROME_WEB_STORE_URL = `https://chromewebstore.google.com/detail/${pkg.name}/${CHROME_WEB_STORE_ID}`;
