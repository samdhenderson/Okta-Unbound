/**
 * @module shared/utils/redact
 * @description Pattern-based redaction of PII and Okta entity identifiers from arbitrary JSON,
 * for the API Explorer's response viewer. For every string leaf of a parsed value it swaps the
 * live org's hostname, email addresses, phone numbers and Okta-id-shaped substrings for stable
 * placeholders (`<EMAIL>`, `<GROUP_ID>`, …), so a response can be copied out without live-org
 * data.
 *
 * @remarks
 * - A value is redacted for its shape, never for the key it sits under, which catches
 *   identifiers that turn up unpredictably in `_links` and `_embedded`.
 * - It does not catch unstructured PII with no matching pattern, such as a bare city or
 *   person name. It is a "safe enough to paste" tool, not a compliance-grade DLP system.
 * - Numbers, booleans and `null` are left untouched.
 *
 * @see docs/api-explorer.md
 */

/** One redaction pass over a JSON value, plus how many substitutions it made. */
export interface RedactionResult {
  data: unknown;
  redactedCount: number;
}

/** Matches an email address anywhere inside a longer string. */
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/**
 * Matches a phone number that carries a separator (space/dash/dot, or a leading
 * `+`) between digit groups. Deliberately does not match a bare unseparated digit
 * run, which would false-positive on counts, timestamps, and numeric ids.
 */
const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g;

/**
 * Known Okta entity id prefixes mapped to a readable placeholder label. `rst` is
 * included alongside `00p` because this codebase's own `POLICY_ID_PATTERN`
 * (`useOktaApi/policyOperations.ts`) already treats both as policy ids.
 */
const KNOWN_OKTA_ID_PREFIXES: ReadonlyArray<readonly [prefix: string, label: string]> = [
  ['00u', 'USER_ID'],
  ['00g', 'GROUP_ID'],
  ['0oa', 'APP_ID'],
  ['00p', 'POLICY_ID'],
  ['rst', 'POLICY_ID'],
  ['aus', 'AUTH_SERVER_ID'],
];

/**
 * Matches a known-prefix Okta id; capture group 1 is the prefix. The 17-char
 * fixed body (not a range) reflects Okta's actual generated-id length. Every
 * known prefix here is 3 characters, so the full match is exactly 20 characters,
 * same as a real Okta id.
 */
const KNOWN_ID_RE = new RegExp(
  `\\b(${KNOWN_OKTA_ID_PREFIXES.map(([prefix]) => prefix).join('|')})[A-Za-z0-9]{17}\\b`,
  'g',
);

/**
 * Fallback for an Okta-id-shaped token whose prefix isn't in
 * {@link KNOWN_OKTA_ID_PREFIXES}: a 3-character lowercase-start prefix plus
 * exactly 17 alphanumerics (20 total), Okta's real generated-id length rather
 * than an open-ended minimum. An unrelated 20-char lowercase-start token can
 * still be relabelled; that residual risk is accepted.
 */
const GENERIC_ID_RE = /\b[a-z][a-z0-9]{2}[A-Za-z0-9]{17}\b/g;

/** Escape a string for safe interpolation into a `RegExp` source. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Best-effort hostname extraction from an Okta org origin (`https://acme.okta.com`
 * → `acme.okta.com`). Falls back to stripping a leading scheme if `URL` parsing
 * fails, so a bare hostname passed in by mistake still works.
 */
function extractHostname(oktaOrigin: string): string | null {
  try {
    return new URL(oktaOrigin).hostname || null;
  } catch {
    const stripped = oktaOrigin.replace(/^[a-z]+:\/\//i, '').split('/')[0];
    return stripped || null;
  }
}

/**
 * Redact one string value, in order: org hostname, email, phone, known Okta id
 * prefixes, then the generic id fallback. Order matters: email before phone so
 * a phone-shaped digit run inside an email local-part is claimed by the email
 * match, and known ids before the fallback so a recognised prefix keeps its
 * specific label.
 */
function redactString(input: string, orgHostname: string | null, bump: () => void): string {
  let out = input;

  if (orgHostname) {
    const hostRe = new RegExp(escapeRegExp(orgHostname), 'g');
    out = out.replace(hostRe, () => {
      bump();
      return '<OKTA_ORG>';
    });
  }

  out = out.replace(EMAIL_RE, () => {
    bump();
    return '<EMAIL>';
  });

  out = out.replace(PHONE_RE, () => {
    bump();
    return '<PHONE>';
  });

  out = out.replace(KNOWN_ID_RE, (_match, prefix: string) => {
    bump();
    const label = KNOWN_OKTA_ID_PREFIXES.find(([p]) => p === prefix)?.[1] ?? 'OKTA_ID';
    return `<${label}>`;
  });

  out = out.replace(GENERIC_ID_RE, () => {
    bump();
    return '<OKTA_ID>';
  });

  return out;
}

/** Recursively redact every string leaf of an arbitrary JSON value. */
function walk(value: unknown, orgHostname: string | null, bump: () => void): unknown {
  if (typeof value === 'string') return redactString(value, orgHostname, bump);
  if (Array.isArray(value)) return value.map((item) => walk(item, orgHostname, bump));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, walk(item, orgHostname, bump)]),
    );
  }
  // Numbers, booleans, and null are left untouched — status enums, counts, and
  // flags aren't PII and stay useful signal in the redacted view.
  return value;
}

/**
 * Percent-decode one URL component; a malformed escape leaves it as it was.
 * `+` is a space in a query value and a literal plus in a path segment.
 */
function decodeComponent(raw: string, plusIsSpace: boolean): string {
  try {
    return decodeURIComponent(plusIsSpace ? raw.replace(/\+/g, ' ') : raw);
  } catch {
    return raw;
  }
}

/**
 * Redact an origin-relative request URL. Each path segment and query value is
 * percent-decoded before the patterns run, so an encoded email (`%40`) or a
 * phone number with encoded separators (`%20`) is caught. A part the patterns
 * change is kept decoded and redacted; an untouched part keeps its original
 * encoding.
 *
 * @param endpoint - A path with an optional query string, e.g. `/api/v1/users?q=a%40b.co`.
 * @returns The redacted endpoint.
 */
export function redactEndpoint(endpoint: string): string {
  const redactPart = (raw: string, plusIsSpace: boolean): string => {
    const decoded = decodeComponent(raw, plusIsSpace);
    const redacted = redactString(decoded, null, () => undefined);
    return redacted === decoded ? raw : redacted;
  };

  const queryStart = endpoint.indexOf('?');
  const path = queryStart === -1 ? endpoint : endpoint.slice(0, queryStart);
  const redactedPath = path
    .split('/')
    .map((segment) => redactPart(segment, false))
    .join('/');
  if (queryStart === -1) return redactedPath;

  const redactedQuery = endpoint
    .slice(queryStart + 1)
    .split('&')
    .map((pair) => {
      const equals = pair.indexOf('=');
      if (equals === -1) return redactPart(pair, true);
      return `${pair.slice(0, equals)}=${redactPart(pair.slice(equals + 1), true)}`;
    })
    .join('&');
  return `${redactedPath}?${redactedQuery}`;
}

/**
 * Redact PII and Okta entity ids from an arbitrary parsed JSON value.
 *
 * @param value - Parsed JSON (object, array, or primitive) to redact.
 * @param oktaOrigin - The live org's origin, used to scrub the org's own
 * hostname out of embedded URLs. Omit when unavailable; hostname redaction is
 * then skipped.
 * @returns The redacted value plus a count of substitutions made.
 */
export function redactJson(value: unknown, oktaOrigin?: string): RedactionResult {
  let redactedCount = 0;
  const orgHostname = oktaOrigin ? extractHostname(oktaOrigin) : null;
  const data = walk(value, orgHostname, () => {
    redactedCount += 1;
  });
  return { data, redactedCount };
}
