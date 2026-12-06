/**
 * @module sidepanel/apiCatalog/resolve
 * @description Answers "which parameters does this endpoint take", so no caller does
 * scope arithmetic.
 *
 * @remarks
 * - A library parameter declares the endpoints it belongs to. An endpoint may add its own
 *   parameters and may correct the library's. This is the one place those three facts are
 *   combined.
 * - The order is fixed: library parameters first, in name order, then the endpoint's own,
 *   with overrides applied on the way past.
 * - An endpoint's own parameter of the same name wins outright. An override adjusts a
 *   value. A local parameter replaces the entry.
 *
 * @see docs/api-explorer.md
 */
import { CATALOG_ENDPOINTS_BY_ID, CATALOG_PARAMS } from './registry';
import type { CatalogEndpoint, CatalogParam, ParamScope } from './types';

/** Whether a scope covers an endpoint. */
function scopeCovers(scope: ParamScope, endpoint: CatalogEndpoint): boolean {
  switch (scope.kind) {
    case 'all-collections':
      return endpoint.collection;
    case 'endpoints':
      return scope.ids.includes(endpoint.id);
    case 'prefix':
      return scope.prefixes.some((prefix) => endpoint.path.startsWith(prefix));
  }
}

/**
 * Every parameter one endpoint accepts, with that endpoint's corrections applied.
 *
 * @param endpointId - The endpoint's catalog id.
 * @returns Its parameters, or an empty list when the id is unknown.
 * @example
 * ```ts
 * resolveParams('groups.members.list').find((p) => p.name === 'limit')?.defaultValue;
 * // '1000': this collection's default, not the API-wide 200
 * ```
 */
export function resolveParams(endpointId: string): readonly CatalogParam[] {
  const endpoint = CATALOG_ENDPOINTS_BY_ID.get(endpointId);
  if (!endpoint) return [];

  const local = endpoint.params ?? [];
  const localNames = new Set(local.map((param) => param.name));

  const inherited = CATALOG_PARAMS.filter(
    (param) => !localNames.has(param.name) && scopeCovers(param.appliesTo, endpoint),
  ).map((param) => {
    const override = endpoint.paramOverrides?.[param.name];
    return override ? { ...param, ...override } : param;
  });

  return [...inherited, ...local];
}
