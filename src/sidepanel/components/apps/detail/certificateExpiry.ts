/**
 * @module sidepanel/components/apps/detail/certificateExpiry
 * @description When an app's signing certificate expires, decided from the key Okta says
 * the app signs with, or why that cannot be said.
 *
 * @remarks
 * - Pure. The app's `credentials.signing.kid` names the key in use. The app's key
 *   credentials (`GET /api/v1/apps/{id}/credentials/keys`) carry each key's `expiresAt`.
 * - An app keeps every key it ever generated in that list. The expiry is read off the
 *   matching `kid`, never off the first or the latest.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Under this many days to expiry, the certificate fact turns to `warning`. */
export const CERTIFICATE_WARNING_DAYS = 30;

/** Sign-on modes Okta documents a signing certificate for. */
const SIGNING_MODES = new Set(['SAML_2_0', 'SAML_1_1', 'WS_FEDERATION', 'OPENID_CONNECT']);

/** One key credential, as the read hands it over. */
export interface CertificateKey {
  kid?: string;
  expiresAt?: string;
}

/**
 * What can be said about the certificate.
 *
 * - `expires`: the signing key's expiry, with how it reads now: `ok`, `warning`
 *   under {@link CERTIFICATE_WARNING_DAYS} days, `danger` once past.
 * - `not-reported`: the app signs, but Okta named no key, no matching key, or
 *   no date for it.
 */
export type CertificateExpiry =
  | {
      kind: 'expires';
      expiresAt: string;
      /** Whole days until expiry, rounded down; negative once expired. */
      daysLeft: number;
      severity: 'ok' | 'warning' | 'danger';
    }
  | { kind: 'not-reported' };

/**
 * Whether the app has a signing certificate to speak of: a signing key id on
 * its row, or a sign-on mode Okta documents signing for. An app with neither
 * (a bookmark, a password app) gets no certificate fact at all.
 *
 * @param signingKid - The app's `credentials.signing.kid`, when present.
 * @param signOnMode - The app's sign-on mode, when reported.
 */
export function hasSigningCertificate(
  signingKid: string | undefined,
  signOnMode: string | undefined,
): boolean {
  return signingKid !== undefined || (signOnMode !== undefined && SIGNING_MODES.has(signOnMode));
}

/**
 * Decide the certificate fact.
 *
 * @param keys - The app's key credentials.
 * @param signingKid - The key id the app signs with; `undefined` when its row named none.
 * @param now - The instant to measure from, in epoch millis.
 * @returns When the signing certificate expires, or `not-reported`.
 */
export function certificateExpiry(
  keys: readonly CertificateKey[],
  signingKid: string | undefined,
  now: number,
): CertificateExpiry {
  if (signingKid === undefined) return { kind: 'not-reported' };
  const key = keys.find((candidate) => candidate.kid === signingKid);
  const expiresAt = key?.expiresAt;
  const at = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  if (!expiresAt || Number.isNaN(at)) return { kind: 'not-reported' };

  const daysLeft = Math.floor((at - now) / DAY_MS);
  const severity = at <= now ? 'danger' : daysLeft < CERTIFICATE_WARNING_DAYS ? 'warning' : 'ok';
  return { kind: 'expires', expiresAt, daysLeft, severity };
}
