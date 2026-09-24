/**
 * @module shared/storeLinks
 * @description The Chrome Web Store listing, read from `package.json` the way
 * the GitHub addresses are (`shared/githubLinks`), so a re-listing is one edit.
 *
 * A module of its own rather than another export on `githubLinks`, which is
 * scoped to GitHub by its own docblock. The listing's slug is the package name,
 * which is what the store built the URL from.
 *
 * Read only by the hosted build of the user guide (`guide/host.ts`); the
 * extension has no reason to link to the store it was installed from.
 */
import pkg from '../../package.json' with { type: 'json' };

/** The listing's id, the one part of the address that is not derivable. */
export const CHROME_WEB_STORE_ID: string = pkg.chromeWebStoreId;

/** The listing's full URL. */
export const CHROME_WEB_STORE_URL = `https://chromewebstore.google.com/detail/${pkg.name}/${CHROME_WEB_STORE_ID}`;
