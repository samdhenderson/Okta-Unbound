/**
 * @module shared/utils/oktaUrl
 * @description Okta URL detection and Admin Console deep links. Reach for it for any host
 * check on a URL and any "Open in Okta" link.
 *
 * @remarks
 * - Every host check parses a hostname. Substring matching on a URL is banned.
 * - A deep link that cannot be built correctly is `null`, never a broken URL.
 *
 * @see docs/security.md
 */

import { oktaIdKind } from './oktaId';

/** An app type key (`acme_crm`, `oidc_client`): word characters only. */
const APP_TYPE_KEY_RE = /^\w+$/;

/** Okta domain suffixes the extension operates on (matches manifest host permissions). */
const OKTA_DOMAINS = ['okta.com', 'oktapreview.com', 'okta-emea.com'] as const;

/**
 * Whether `url` points at an Okta org (commercial, preview, or EMEA).
 *
 * Matches the parsed **hostname** (exact or dot-separated subdomain) over HTTPS
 * only, so `https://okta.com.evil.com/` cannot pass. This check gates which tab
 * the extension treats as the authenticated Okta session. Nullish and
 * unparseable input are not Okta, so callers can pass `tab.url` directly.
 *
 * @returns `true` if the URL's hostname is a known Okta domain.
 *
 * @example
 * isOktaUrl('https://acme.okta.com/admin'); // => true
 * isOktaUrl('https://okta.com.evil.com/'); // => false
 * isOktaUrl(undefined); // => false
 */
export function isOktaUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  let hostname: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    hostname = parsed.hostname;
  } catch {
    return false;
  }
  return OKTA_DOMAINS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

/**
 * The Okta org origin a URL belongs to, the key the org snapshot is scoped by.
 * Same parsing rules as {@link isOktaUrl}, so no caller slices an origin out of
 * a URL string by hand.
 *
 * @returns The `https://host` origin when the URL is an Okta org, else `null`.
 *
 * @example
 * oktaOriginOf('https://acme.okta.com/admin/groups'); // => 'https://acme.okta.com'
 * oktaOriginOf('https://okta.com.evil.com/'); // => null
 */
export function oktaOriginOf(url: string | null | undefined): string | null {
  if (!isOktaUrl(url)) return null;
  try {
    return new URL(url as string).origin;
  } catch {
    return null;
  }
}

/**
 * What to deep-link to. Its members are the only entity kinds that have an
 * Okta Admin Console deep link at all.
 *
 * A union rather than a `(type, id)` pair because an app's Admin Console route
 * is keyed by the app **type** (its Okta `name`, e.g. `oidc_client`) as well as
 * its instance id, and the id alone cannot produce a working URL.
 */
export type OktaAdminTarget =
  | { type: 'group'; id: string | null | undefined }
  | { type: 'user'; id: string | null | undefined }
  | {
      type: 'app';
      id: string | null | undefined;
      /**
       * The app's Okta `name`: the app type key, not its display label.
       * Nullish when the org did not report one (`oktaAppListItemSchema` catches
       * the field), in which case no link is built rather than a broken one.
       */
      name: string | null | undefined;
      /**
       * Open the app on its **Assignments** tab, where the Admin Console's
       * *Convert assignments* lives. Built only from a well-formed `0oa` id, an
       * app type key of word characters, and an origin that parses as an Okta
       * org; anything else builds no link.
       */
      tab?: 'assignments';
    };

/** One path segment: letters, digits, `_` and `-`, so no `/`, `.`, `#` or `?`. */
const ID_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;

/**
 * Build the Okta Admin Console deep link for a single entity, so every "Open in
 * Okta" affordance targets the same paths.
 *
 * @param origin - The Okta org origin (e.g. `https://acme.okta.com`), or nullish.
 * @returns The absolute admin URL, or `null` when any part of the target is
 * missing or unsafe, since a link that cannot be built correctly is not rendered
 * at all. The origin must parse as an Okta org and the id must be one URL-safe
 * token, so neither can steer the link to another host or path.
 *
 * @example
 * oktaAdminEntityUrl('https://acme.okta.com', { type: 'user', id: '00u1' });
 * // => .../admin/user/profile/view/00u1
 * oktaAdminEntityUrl('https://acme.okta.com', { type: 'app', id: '0oa1', name: 'oidc_client' });
 * // => .../admin/app/oidc_client/instance/0oa1
 */
export function oktaAdminEntityUrl(
  origin: string | null | undefined,
  target: OktaAdminTarget,
): string | null {
  if (!origin || !target.id) return null;
  if (oktaOriginOf(origin) !== origin) return null;
  if (!ID_SEGMENT_RE.test(target.id)) return null;
  switch (target.type) {
    case 'group':
      return `${origin}/admin/group/${target.id}`;
    case 'user':
      return `${origin}/admin/user/profile/view/${target.id}`;
    case 'app':
      // No app type key, no link. The Admin Console has no id-only app route, so
      // the alternative is a URL that resolves to an error page.
      // The type key is a path segment too. A custom app's key can carry the org's
      // subdomain, hyphen included (`dev-123_myapp_1`).
      if (!target.name || !ID_SEGMENT_RE.test(target.name)) return null;
      if (target.tab === 'assignments') {
        if (oktaIdKind(target.id) !== 'app' || !APP_TYPE_KEY_RE.test(target.name)) return null;
        return `${origin}/admin/app/${target.name}/instance/${target.id}/#tab-assignments`;
      }
      return `${origin}/admin/app/${target.name}/instance/${target.id}`;
  }
}
