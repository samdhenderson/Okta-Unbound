/**
 * @module shared/utils/regexQuery
 * @description Parses a `/pattern/flags` search query. It is the one parser for that
 * syntax, so a list that offers it cannot offer a subtly different one.
 *
 * @remarks
 * - The groups and apps filters use it. The users, policies and rules lists take plain
 *   substring queries and do not call it.
 * - It parses with the real `RegExp` constructor, never `eval`.
 * - An invalid pattern counts as "not a regex query".
 */

/**
 * Parse a `/pattern/flags` regex query.
 *
 * The `g` and `y` flags are stripped because they make `.test()` stateful
 * across the many calls one filter pass makes; `i`/`m`/`s`/`u` are preserved.
 *
 * @returns A compiled regex, or `null` when the query is not slash-wrapped or
 * the pattern is invalid. The caller then falls back to substring matching.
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
