/**
 * @module sidepanel/export/endpoint
 * @description Pure helper that assembles the Okta list endpoint for an export.
 *
 * @remarks
 * - It combines a descriptor's base endpoint (or its context-built endpoint, for
 *   `search-to-select` entities), its `defaultQuery`, and the admin's optional raw filter
 *   expression into one origin-relative path.
 * - The filter value is encoded with `URLSearchParams`, so it is a safe query parameter on
 *   the same-origin authenticated GET that the content script issues.
 */

import type { EntityExport, SelectionTarget } from './types';

/** Inputs that resolve a descriptor to a concrete first-page endpoint. */
export interface EndpointOptions {
  /** Chosen context entity id (required for `search-to-select` descriptors). */
  contextId?: string;
  /** Raw filter expression from the filter box (ignored when the descriptor has no filter). */
  filterText?: string;
  /** The ticked entity this request is for (required for `from-selection` descriptors). */
  selectionRef?: SelectionTarget;
}

/**
 * Build the first-page list endpoint for a descriptor.
 *
 * @returns An origin-relative path (e.g. `/api/v1/users?limit=200&search=...`).
 * @throws If a `search-to-select` descriptor is missing a `contextId`, a
 *   `from-selection` descriptor is missing a `selectionRef`, or a `whole-org`
 *   descriptor has no `endpoint`.
 */
export function buildExportEndpoint(
  descriptor: EntityExport,
  options: EndpointOptions = {},
): string {
  // A from-selection export is exactly what was ticked: its endpoint is built
  // per ticked entity, it carries its own query params (a single-entity GET
  // takes no `limit`), and the filter box never applies — a filter could only
  // remove rows the reader explicitly chose.
  if (descriptor.context.kind === 'from-selection') {
    if (!options.selectionRef) {
      throw new Error(`Export "${descriptor.id}" requires a ticked ${descriptor.context.label}.`);
    }
    const base = descriptor.context.endpoint(options.selectionRef);
    return withQuery(base, descriptor.context.query ?? {});
  }

  let base: string;
  if (descriptor.context.kind === 'search-to-select') {
    if (!options.contextId) {
      throw new Error(`Export "${descriptor.id}" requires a selected ${descriptor.context.label}.`);
    }
    base = descriptor.context.endpoint(options.contextId);
  } else {
    if (!descriptor.endpoint) {
      throw new Error(`Export "${descriptor.id}" has no endpoint.`);
    }
    base = descriptor.endpoint;
  }

  const params: Record<string, string | number> = { ...descriptor.defaultQuery };
  if (descriptor.filter.kind !== 'none' && options.filterText?.trim()) {
    params[descriptor.filter.kind] = options.filterText.trim();
  }

  return withQuery(base, params);
}

/** Append `params` to `base` as an encoded query string (no `?` when empty). */
function withQuery(base: string, params: Record<string, string | number>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${base}?${query}` : base;
}
