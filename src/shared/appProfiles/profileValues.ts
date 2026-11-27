/**
 * @module shared/appProfiles/profileValues
 * @description Canonical form for one app-profile attribute value, so two
 * values compare by what they hold rather than by how Okta happened to send
 * them.
 *
 * Three distinctions are kept on purpose:
 *
 * - **Absent is `null`.** A missing key and an explicit `null` are the same
 *   fact — Okta reports "no value" as `null` — and both canonicalise to `null`.
 * - **Empty is not absent.** `""` and `[]` are values a user can hold (Okta:
 *   never-populated is `null`, populated-then-cleared is `""`), so neither
 *   collapses into `null`.
 * - **An array is a set.** Order and duplicates carry no meaning for a
 *   multi-valued app attribute, so arrays are de-duplicated and sorted by
 *   {@link valueKey}.
 *
 * Values are app-profile data — **PII**. Render them; never log them.
 */

/** A scalar an app-profile attribute can hold. */
export type ProfileScalar = string | number | boolean;

/**
 * A canonical attribute value: `null` (absent), a scalar, a sorted
 * de-duplicated array of scalars, or — for a value of a shape the schema did
 * not promise (an object, a nested array) — its stable JSON, so it still
 * compares by content and never equals a scalar.
 */
export type CanonicalValue =
  null | ProfileScalar | readonly ProfileScalar[] | { readonly json: string };

/** Whether `value` is a canonical array (a set of scalars). */
export function isCanonicalArray(value: CanonicalValue): value is readonly ProfileScalar[] {
  return Array.isArray(value);
}

/** Stable JSON with object keys sorted, for a value of an unpromised shape. */
function stableJson(raw: unknown): string {
  if (Array.isArray(raw)) return `[${raw.map(stableJson).join(',')}]`;
  if (raw !== null && typeof raw === 'object') {
    const entries = Object.entries(raw as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(raw ?? null);
}

function isScalar(raw: unknown): raw is ProfileScalar {
  return typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean';
}

/**
 * Canonicalise one raw attribute value.
 *
 * @param raw - The value off an app-user or app-group `profile` (untrusted).
 * @returns The {@link CanonicalValue}. Pure; never throws.
 */
export function canonicalValue(raw: unknown): CanonicalValue {
  if (raw === null || raw === undefined) return null;
  if (isScalar(raw)) return raw;
  if (Array.isArray(raw) && raw.every(isScalar)) {
    const byKey = new Map<string, ProfileScalar>();
    for (const item of raw) byKey.set(JSON.stringify(item), item);
    return [...byKey.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, item]) => item);
  }
  return { json: stableJson(raw) };
}

/**
 * The comparison key of a canonical value. Two values are equal exactly when
 * their keys are: `"1"` and `1` differ, `""` and `null` differ, `["a","b"]` and
 * `["b","a"]` do not.
 */
export function valueKey(value: CanonicalValue): string {
  if (value === null) return 'null';
  if (isCanonicalArray(value)) return `[${value.map((item) => JSON.stringify(item)).join(',')}]`;
  if (typeof value === 'object') return `json:${value.json}`;
  return JSON.stringify(value);
}

/** Whether two canonical values hold the same thing. */
export function sameValue(a: CanonicalValue, b: CanonicalValue): boolean {
  return valueKey(a) === valueKey(b);
}
