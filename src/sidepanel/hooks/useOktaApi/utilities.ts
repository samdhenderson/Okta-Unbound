/**
 * @module sidepanel/hooks/useOktaApi/utilities
 * @description Shared utility functions for API operations.
 *
 * @remarks
 * - The pagination primitives (`parseNextLink`, `nextPageUrl`) live in
 *   `shared/utils/oktaPagination` and are re-exported here for the barrel.
 */

export { parseNextLink, nextPageUrl } from '@/shared/utils/oktaPagination';

/**
 * Recursively merge one app profile over another.
 *
 * @param baseProfile - Starting profile; copied, never mutated.
 * @param overrideProfile - Values layered on top of the base.
 * @param arrayStrategy - How to combine array-valued fields: `'replace'` (default)
 * swaps the whole array; `'merge'` unions and de-dupes with the base array.
 * @returns A new profile object with overrides applied.
 * @remarks `null`/`undefined` override values are skipped so the base value survives;
 * nested plain objects recurse with the same strategy; all other values are replaced.
 */
export function deepMergeProfiles(
  baseProfile: Record<string, unknown>,
  overrideProfile: Record<string, unknown>,
  arrayStrategy: 'merge' | 'replace' = 'replace',
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...baseProfile };

  for (const [key, overrideValue] of Object.entries(overrideProfile)) {
    const baseValue = result[key];

    if (overrideValue === null || overrideValue === undefined) {
      continue;
    }

    if (Array.isArray(overrideValue)) {
      if (arrayStrategy === 'merge' && Array.isArray(baseValue)) {
        result[key] = [...new Set([...baseValue, ...overrideValue])];
      } else {
        result[key] = [...overrideValue];
      }
    } else if (
      typeof overrideValue === 'object' &&
      typeof baseValue === 'object' &&
      !Array.isArray(baseValue)
    ) {
      result[key] = deepMergeProfiles(
        (baseValue as Record<string, unknown> | null) || {},
        overrideValue as Record<string, unknown>,
        arrayStrategy,
      );
    } else {
      result[key] = overrideValue;
    }
  }

  return result;
}
