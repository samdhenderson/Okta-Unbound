/**
 * @module shared/utils/apiPath
 * @description Two guards over request paths: whether a value may be dropped into
 * a path, and whether the assembled path is the path it appears to be.
 *
 * Lives in `shared/` rather than beside the panel because the content script —
 * which is the thing that actually fetches — needs the second of them, and a guard
 * that only the caller runs is a guard the next caller forgets.
 *
 * The distinction that matters: `oktaId.ts` tells you a value **is** a recognised
 * Okta id. That is an affirmation, and it is the wrong gate here, because plenty
 * of legitimate path values are not Okta ids — `me` on `/api/v1/users/me`, a login
 * on `/api/v1/apps/{appId}/users/{userLogin}`, a policy id whose prefix `oktaId`
 * deliberately does not claim. Gating on recognition would refuse correct
 * requests. These functions gate on **harm** instead: a value may be anything that
 * cannot change which resource the path addresses.
 */

/** The longest a single path segment may be. Okta ids are 20; logins are longer. */
const MAX_SEGMENT_LENGTH = 256;

/** Characters that would end the segment and start something else. */
const STRUCTURAL = /[/?#%\\]/;

/**
 * Whitespace and control characters, which never belong in a path segment.
 *
 * The lint rule that flags control characters in a pattern is right nearly
 * everywhere and wrong here: matching them is the entire job.
 */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\s\u0000-\u001f\u007f]/;

/**
 * Whether a value may be substituted into a path as one segment.
 *
 * @param value - The candidate, as the reader typed or picked it.
 * @returns `true` when the value cannot change the shape of the path.
 * @example
 * ```ts
 * isSafePathSegment('00uFAKE000000000000');   // true
 * isSafePathSegment('me');                     // true — and a real Okta path
 * isSafePathSegment('../../admin/users');      // false
 * ```
 */
export function isSafePathSegment(value: string): boolean {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > MAX_SEGMENT_LENGTH) return false;
  if (STRUCTURAL.test(value) || CONTROL.test(value)) return false;
  // `.` and `..` address a directory rather than a resource; both are refused
  // even though neither contains a structural character.
  return value !== '.' && value !== '..';
}

/** Why a substitution was refused, as a reason code rather than a sentence. */
export type SubstitutionError =
  | { readonly reason: 'unfilled'; readonly token: string }
  | { readonly reason: 'unsafe'; readonly token: string };

/** The outcome of filling a path template. */
export type SubstitutionResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly error: SubstitutionError };

/**
 * Fill every `{token}` in a template with the value given for it.
 *
 * Each accepted value is `encodeURIComponent`-ed, so a login containing `@` or a
 * `+` survives as one segment instead of being read as structure.
 *
 * @param template - A path with `{token}` holes.
 * @param values - Value per token. A missing token is an error, not an empty
 *   segment — a path with a hole silently removed addresses a different resource.
 * @returns The filled path, or the first token that refused and why.
 * @example
 * ```ts
 * substitutePathHoles('/api/v1/users/{userId}', { userId: 'ada@example.com' });
 * // { ok: true, path: '/api/v1/users/ada%40example.com' }
 * ```
 */
export function substitutePathHoles(
  template: string,
  values: Readonly<Record<string, string>>,
): SubstitutionResult {
  let error: SubstitutionError | null = null;

  const path = template.replace(/\{([^{}]+)\}/g, (_match, token: string) => {
    if (error) return '';
    const value = values[token];
    if (value === undefined || value === '') {
      error = { reason: 'unfilled', token };
      return '';
    }
    if (!isSafePathSegment(value)) {
      error = { reason: 'unsafe', token };
      return '';
    }
    return encodeURIComponent(value);
  });

  return error ? { ok: false, error } : { ok: true, path };
}

/**
 * Whether a path's own text is what the URL parser makes of it.
 *
 * The second half of the same-origin guard. `isSameOriginPath` proves the request
 * cannot leave the org; this proves it cannot address a different resource *within*
 * the org than the one it appears to name — `/api/v1/../admin/users` is same-origin
 * and reads as an API call, and resolves to `/admin/users`.
 *
 * Only the path is normalised. The query string is left exactly as assembled,
 * because Okta's `search` and `filter` expressions carry spaces and quotes that a
 * round-trip comparison would reject and `fetch` encodes correctly anyway.
 *
 * @param endpoint - A same-origin path, query string included.
 * @param origin - Base to resolve against. Defaults to the current origin.
 * @returns `true` when the path survives a parse unchanged.
 */
export function isNormalizedPath(
  endpoint: string,
  origin: string = window.location.origin,
): boolean {
  if (typeof endpoint !== 'string' || !endpoint.startsWith('/')) return false;

  const queryAt = endpoint.indexOf('?');
  const pathPart = queryAt === -1 ? endpoint : endpoint.slice(0, queryAt);

  try {
    return new URL(pathPart, origin).pathname === pathPart;
  } catch {
    return false;
  }
}
