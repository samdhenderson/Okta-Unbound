/**
 * @module sidepanel/hooks/useOktaApi/samlOperations
 * @description Ask an app for a SAML assertion: read its sign-on link, then have the content
 * script follow that link and hand back the `SAMLResponse` alone.
 *
 * @remarks
 * - Two steps, and they are different kinds of request. First, `GET /api/v1/apps/{appId}`
 *   through `makeApiRequest`, so the read is rate-limited like every other Okta API call.
 * - Second, the sign-on link itself through `sendMessage`, because it is a page load rather than
 *   an API call: it answers with HTML, which `makeApiRequest` deliberately will not parse. The
 *   content script (`content/samlRequest`) returns one base64 token and nothing else, so the
 *   page never crosses the message boundary.
 * - This mints a real assertion. Following an app's sign-on link is signing in to that app as
 *   whoever holds the session, and it lands in the org's System Log as an app sign-on. The UI
 *   states that before the control that causes it (`SamlTracer`), not after.
 *
 * @see docs/security.md
 */

import { z } from 'zod';
import type { CoreApi } from './core';
import { createLogger } from '@/shared/utils/logger';

const log = createLogger('useOktaApi');

/** Why a trace could not produce an assertion, as a reason code. */
export type SamlTraceReason =
  /** No Okta tab is connected. */
  | 'disconnected'
  /** The app could not be read. */
  | 'app-unreadable'
  /** The app has no sign-on link to follow. */
  | 'no-sso-link'
  /** The org origin is not known yet, so no link can be checked against it. */
  | 'origin-unknown'
  /** The content script refused the path, or the sign-on request carried no assertion. */
  | 'fetch-failed';

/** The outcome of a trace. */
export type SamlTraceResult =
  | { readonly ok: true; readonly assertion: string }
  | { readonly ok: false; readonly reason: SamlTraceReason };

/**
 * The part of an app row this module reads.
 *
 * `_links` is `z.unknown()` on the shared app schema, because what Okta embeds
 * varies per endpoint and a reader is expected to validate what it pulls out. This
 * is that reader: the array is confirmed to be an array before it is walked, so a
 * malformed embed is an answer rather than a thrown `TypeError` from `.map`.
 * `href` stays `unknown` on purpose: {@link ssoPathFrom} is the thing that decides
 * whether a value is a usable link.
 */
const appLinksSchema = z.object({
  _links: z
    .object({
      appLinks: z.array(z.object({ href: z.unknown() })).optional(),
    })
    .optional(),
});

/**
 * Turn an app's sign-on link into a same-origin path.
 *
 * Okta returns an absolute URL. Only the path crosses to the content script,
 * because the origin there is always the page's own, and a message that could name
 * an origin would be a message that could redirect an authenticated fetch.
 *
 * Parsed without a base, so a value that is not an absolute URL is refused
 * outright rather than resolved into a path against the org: `_links` comes off
 * an Okta response, and every Okta response is untrusted.
 *
 * @param href - An `_links.appLinks[].href` value, unvalidated.
 * @param oktaOrigin - The org origin the link must belong to.
 * @returns The path with its query string, or `null` when the link is not this
 * org's, or not an absolute URL at all.
 */
export function ssoPathFrom(href: unknown, oktaOrigin: string | undefined): string | null {
  if (typeof href !== 'string' || href.length === 0) return null;
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (oktaOrigin && url.origin !== oktaOrigin) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

/** What {@link createSamlOperations} returns. */
export interface SamlOperations {
  /**
   * Sign in to one app and return the assertion Okta issues.
   *
   * @param appId - Okta app instance id (`0oa…`).
   * @param oktaOrigin - The org origin. Required in practice: without it no link
   * can be checked against the org, and the trace refuses rather than following
   * one on trust.
   * @returns The base64 `SAMLResponse`, or a reason code. Never a message written
   * for a reader; the copy lives in the component (`docs/claims.md`).
   */
  fetchAppAssertion: (appId: string, oktaOrigin?: string) => Promise<SamlTraceResult>;
}

/**
 * Build the SAML operations for one connected tab.
 *
 * @param core - The shared transport surface.
 */
export function createSamlOperations(core: CoreApi): SamlOperations {
  const fetchAppAssertion = async (
    appId: string,
    oktaOrigin?: string,
  ): Promise<SamlTraceResult> => {
    if (core.targetTabId === null) return { ok: false, reason: 'disconnected' };
    // Without an origin there is nothing to check a link against. The content
    // script would still refuse a foreign path, but that redundancy is a second
    // line, not this one's excuse to skip its own.
    if (!oktaOrigin) return { ok: false, reason: 'origin-unknown' };

    const app = await core.makeApiRequest(`/api/v1/apps/${encodeURIComponent(appId)}`, {
      method: 'GET',
      priority: 'interactive',
      reason: 'Read app sign-on link',
    });

    if (!app.success) {
      log.error('Could not read app for SAML trace', { appId });
      return { ok: false, reason: 'app-unreadable' };
    }

    const parsed = appLinksSchema.safeParse(app.data);
    if (!parsed.success) {
      // The call succeeded and the body is not an app. Nothing can be said about
      // whether this app has a sign-on link, so it is not said.
      log.error('App response did not validate for SAML trace', { appId });
      return { ok: false, reason: 'app-unreadable' };
    }

    const links = parsed.data._links?.appLinks ?? [];
    const path = links.map((link) => ssoPathFrom(link.href, oktaOrigin)).find(Boolean);
    if (!path) {
      log.info('App has no sign-on link', { appId });
      return { ok: false, reason: 'no-sso-link' };
    }

    try {
      const response = await core.sendMessage<string>({
        action: 'extractSamlResponse',
        endpoint: path,
      });

      if (!response?.success || typeof response.data !== 'string') {
        log.error('SAML extraction returned no assertion', { appId });
        return { ok: false, reason: 'fetch-failed' };
      }

      return { ok: true, assertion: response.data };
    } catch {
      log.error('SAML extraction failed', { appId });
      return { ok: false, reason: 'fetch-failed' };
    }
  };

  return { fetchAppAssertion };
}
