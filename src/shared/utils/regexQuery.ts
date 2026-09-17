/**
 * @module shared/utils/regexQuery
 * @description Parser for rockstar-style `/pattern/flags` search queries.
 *
 * The one parser for that syntax, so a list offering it cannot offer a subtly
 * different one. Adopted by the groups and apps filters (`groupFilters.ts`,
 * `appFilters.ts`); the users, policies and rules lists take plain substring
 * queries and do not call this. Parses with the real `RegExp` constructor —
 * never `eval` — and treats an invalid pattern as "not a regex query".
 */

/**
 * Parse a rockstar-style `/pattern/flags` regex query.
 *
 * The `g` and `y` flags are stripped because they make `.test()` stateful
 * across the many calls one filter pass makes; `i`/`m`/`s`/`u` are preserved.
 *
 * @returns A compiled regex, or `null` when the query is not slash-wrapped or
 * the pattern is invalid — the caller then falls back to substring matching.
 *
 * @example
 * parseRegexQuery('/^sales-/i'); // => a RegExp matching names starting "sales-"
 * parseRegexQuery('sales');      // => null (plain substring query)
 */
export function parseRegexQuery(query: string): RegExp | null {
  const match = query.trim().match(/^\/(.+)\/([gimsuy]*)$/);
  if (!match) return null;
  try {
    return new RegExp(match[1], match[2].replace(/[gy]/g, ''));
  } catch {
    return null;
  }
}
