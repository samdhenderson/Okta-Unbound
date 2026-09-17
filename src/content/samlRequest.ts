/**
 * @module content/samlRequest
 * @description Fetch an app's SSO link and return **only** the base64
 * `SAMLResponse` it contains.
 *
 * This exists because the API-response path cannot carry it: `handleMakeApiRequest`
 * parses a body only when the content type is JSON, and an SSO link answers with
 * an HTML form. Rather than loosen that — which would let every response body in
 * the app become an arbitrary string — this is a separate, narrower action whose
 * answer is one base64 token and nothing else. **The HTML never crosses the
 * message boundary.**
 *
 * It reuses the same two path guards as every other fetch here: same-origin, and
 * a path that parses to itself. It does not go through the background scheduler,
 * and the reason is specific rather than convenient — the scheduler manages Okta's
 * `/api/v1` rate-limit buckets, and this is a sign-on page load, not an API call.
 * It is user-initiated, one at a time, never looped and never batched.
 *
 * **Fetching an SSO link mints a real assertion**, which lands in the org's System
 * Log as an app sign-on by whoever is signed in. That is a side effect worth
 * stating to the reader before it runs, and the UI does (`SamlTracer`).
 */

import type { MessageResponse } from '../shared/types';
import { createLogger } from '../shared/utils/logger';
import { isNormalizedPath } from '../shared/utils/apiPath';
import { isSameOriginPath } from './apiRequest';

const log = createLogger('Content');

/**
 * Largest SSO page this will read, in characters — `String.length`, not bytes. A
 * sign-on form is a few kilobytes either way; the cap exists to bound the read,
 * not to meter it.
 */
const MAX_PAGE_CHARS = 5_000_000;

/**
 * Pull the `SAMLResponse` out of a sign-on page.
 *
 * Parsed with `DOMParser`, never with a regular expression over markup: the
 * document is untrusted, and a pattern that reads "value=" out of arbitrary HTML
 * finds whatever an attacker arranges for it to find. Parsing into a detached
 * document runs no scripts and loads no subresources.
 *
 * @param html - The fetched page.
 * @returns The base64 token, or `null` when the page carries none.
 */
function readSamlResponse(html: string): string | null {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const field = document.querySelector('input[name="SAMLResponse"]');
  const value = field?.getAttribute('value')?.trim();
  return value ? value : null;
}

/**
 * Fetch an app's SSO link and return its assertion.
 *
 * @param endpoint - Same-origin path of the app's SSO link, query string
 *   included. Absolute URLs are refused: the origin is this page's, never the
 *   message's.
 * @returns The base64 `SAMLResponse`, or a failure naming what happened. Never
 *   the page, never a fragment of it, never a header.
 */
export async function handleExtractSamlResponse(
  endpoint: string,
): Promise<MessageResponse<string>> {
  if (!isSameOriginPath(endpoint)) {
    log.warn('Rejected SAML extraction: endpoint is not a same-origin path');
    return { success: false, error: 'Rejected request: endpoint must be a same-origin path' };
  }

  if (!isNormalizedPath(endpoint)) {
    log.warn('Rejected SAML extraction: endpoint path does not survive normalization');
    return { success: false, error: 'Rejected request: endpoint path is not normalized' };
  }

  try {
    // No XSRF header and no JSON accept header: this is a page load, not an API
    // call. The session cookie is what authenticates it, exactly as it would in a
    // tab.
    const response = await fetch(window.location.origin + endpoint, {
      method: 'GET',
      credentials: 'include',
      redirect: 'follow',
    });

    log.debug('SSO link fetched', { status: response.status, ok: response.ok });

    if (!response.ok) {
      return { success: false, error: `Okta answered ${response.status} for that SSO link` };
    }

    const html = await response.text();
    if (html.length > MAX_PAGE_CHARS) {
      return { success: false, error: 'That sign-on page is too large to read' };
    }

    const assertion = readSamlResponse(html);
    if (!assertion) {
      // The page loaded and carried no assertion. That is a real answer — an app
      // with a non-SAML sign-on mode has none to give — and not an error to
      // dress up as one.
      return { success: false, error: 'That sign-on response carried no SAML assertion' };
    }

    return { success: true, data: assertion };
  } catch {
    // Deliberately no error detail: a fetch failure message can carry the URL,
    // and the URL of a sign-on request is not something to widen the exposure of.
    log.error('SSO link fetch failed');
    return { success: false, error: 'Could not reach that SSO link' };
  }
}
