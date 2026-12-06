/**
 * @module sidepanel/apiCatalog/pathTemplate
 * @description Reading a catalog path as a template: where its holes are, what kind of thing
 * each one wants, and which template a typed path came from.
 *
 * @remarks
 * - Pure string work over catalog data. Nothing here fetches, and nothing here decides whether
 *   a value is safe to send: that gate is `shared/utils/apiPath`, which the content script can
 *   also reach.
 * - A hole's kind is owned here rather than inferred from the token name at the call site, so
 *   `{userId}` and `{associatedUserId}` can want the same thing without two places agreeing on
 *   a regular expression.
 *
 * @see docs/api-explorer.md
 */
import { CATALOG_ENDPOINTS } from './registry';
import type { CatalogEndpoint } from './types';

/** What kind of entity a hole wants, which decides where suggestions come from. */
export type HoleKind = 'user' | 'group' | 'rule' | 'app' | 'policy' | 'unknown';

/**
 * Token → kind, for every hole the catalog uses.
 *
 * A token missing from this map resolves to `'unknown'`: the hole is still
 * rendered and still typed into, it simply has nowhere to draw suggestions from.
 * That is the honest rendering: an empty picker would claim the org holds no
 * matches (`docs/claims.md`).
 */
export const HOLE_KINDS: Readonly<Record<string, HoleKind>> = {
  userId: 'user',
  groupId: 'group',
  ruleId: 'rule',
  appId: 'app',
  policyId: 'policy',
};

/** One hole in a path, located by character offset in the original string. */
export interface PathHole {
  /** The token, braces excluded: `userId`. */
  readonly token: string;
  /** What it wants. */
  readonly kind: HoleKind;
  /** Index of the opening brace. */
  readonly start: number;
  /** Index one past the closing brace. */
  readonly end: number;
}

/**
 * Locate every `{token}` in a path.
 *
 * @param path - A catalog path, or whatever the reader has typed so far.
 * @returns The holes in the order they appear. Empty when the path has none.
 * @example
 * ```ts
 * parseHoles('/api/v1/groups/{groupId}/users/{userId}').map((hole) => hole.kind);
 * // ['group', 'user']
 * ```
 */
export function parseHoles(path: string): readonly PathHole[] {
  const holes: PathHole[] = [];
  const pattern = /\{([^{}]+)\}/g;
  let match = pattern.exec(path);
  while (match !== null) {
    holes.push({
      token: match[1],
      kind: HOLE_KINDS[match[1]] ?? 'unknown',
      start: match.index,
      end: match.index + match[0].length,
    });
    match = pattern.exec(path);
  }
  return holes;
}

/**
 * Whether a typed path is an instance of a template.
 *
 * Segment-by-segment, with a hole matching exactly one non-empty segment. Length
 * has to match too: `/api/v1/users` is not an instance of `/api/v1/users/{userId}`
 * with the last segment left off, and treating it as one would offer that
 * endpoint's parameters on a listing that does not take them.
 *
 * @param path - The path as typed, query string already removed.
 * @param template - A catalog path.
 */
export function matchesTemplate(path: string, template: string): boolean {
  const typed = path.split('/');
  const expected = template.split('/');
  if (typed.length !== expected.length) return false;

  return expected.every((segment, index) =>
    segment.startsWith('{') && segment.endsWith('}')
      ? typed[index].length > 0
      : typed[index] === segment,
  );
}

/**
 * Find the catalog endpoint a typed path belongs to.
 *
 * @param path - The path as typed, query string already removed.
 * @param method - Narrow to one method when the caller knows it; several
 *   endpoints share a path and differ only by verb.
 * @returns The endpoint, or `null` when the path matches nothing in the catalog. That is an
 *   ordinary state, since the Explorer sends paths the catalog has never heard of.
 */
export function findEndpoint(
  path: string,
  method?: CatalogEndpoint['method'],
): CatalogEndpoint | null {
  const normalised = path.split('?')[0];
  return (
    CATALOG_ENDPOINTS.find(
      (endpoint) =>
        (method === undefined || endpoint.method === method) &&
        matchesTemplate(normalised, endpoint.path),
    ) ?? null
  );
}
