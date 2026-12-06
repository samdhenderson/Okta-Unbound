/**
 * @module sidepanel/export/fromSelection
 * @description Pure helpers for the `from-selection` scoping mode: turning the ticked basket
 * into the requests an export must make, and folding their outcomes back into rows.
 *
 * @remarks
 * - Nothing here fetches. The engine owns the rate-limited scheduler path
 *   (`coreApi.runOperation` / the paginating endpoint walk) and hands each per-tick outcome
 *   back to {@link collectSelectionRows}.
 * - {@link collectSelectionRows} is the single place the "exactly what was ticked"
 *   guarantee is enforced: every ticked entity becomes exactly one request, a request that
 *   came back missing is counted as {@link SelectionRowsResult.missing} rather than
 *   quietly dropped, and no row is invented for an entity nobody ticked.
 * - This module logs nothing and reads no display strings.
 * - The scoping contract is `FromSelectionContext` in `export/types`.
 *
 * @see docs/selection-verbs.md
 */

import { parseOktaList } from '@/shared/schemas/okta';
import type { SelectionBasket, SelectionRef } from '@/sidepanel/selection/selectionStore';
import { buildExportEndpoint } from './endpoint';
import type { EntityExport, FromSelectionContext, SelectionTarget } from './types';

/** One per-tick request the engine must issue for a `from-selection` export. */
export interface SelectionRequest {
  /** The ticked entity this request stands for. */
  ref: SelectionRef;
  /** Resolved origin-relative endpoint, from {@link buildExportEndpoint}. */
  endpoint: string;
  /** Whether the response is a single entity or a collection to walk. */
  rows: 'entity' | 'list';
}

/**
 * What one issued {@link SelectionRequest} came back with.
 *
 * `missing` is the deliberate third state: an entity that 404s was ticked and
 * cannot be exported, which is a fact the reader is owed, not a row silently
 * absent from the file.
 */
export type SelectionOutcome<Row> =
  | {
      /** The request resolved; `rows` may legitimately be empty for a `list` walk. */
      status: 'rows';
      /** The ticked entity this outcome answers for. */
      ref: SelectionRef;
      /** The validated rows it produced. */
      rows: Row[];
    }
  | {
      /** The entity is gone (404) or its response failed validation. */
      status: 'missing';
      /** The ticked entity this outcome answers for. */
      ref: SelectionRef;
    };

/** The rows a `from-selection` export publishes, and what it could not reach. */
export interface SelectionRowsResult<Row> {
  /** Every row that was fetched, de-duplicated by the context's `identity`. */
  rows: Row[];
  /** How many entities were ticked, and so how many requests were issued. */
  requested: number;
  /**
   * The ticked entities that could not be fetched. Stated, never inferred from
   * a row-count shortfall: a `list` walk can legitimately return zero rows.
   */
  missing: SelectionTarget[];
  /** Rows dropped as duplicates of a row already produced by another tick. */
  duplicates: number;
}

/**
 * The descriptor's `from-selection` context, or `null` when it is scoped some
 * other way.
 *
 * @param descriptor - Any export descriptor.
 */
export function selectionContextOf<Row>(
  descriptor: EntityExport<Row>,
): FromSelectionContext<Row> | null {
  return descriptor.context.kind === 'from-selection' ? descriptor.context : null;
}

/**
 * The ticked entities this export can be built from, in pick order.
 *
 * @param descriptor - The export descriptor.
 * @param basket - The current selection basket.
 * @returns The basket entries of an accepted kind; empty for a descriptor that
 *   is not `from-selection`.
 */
export function selectionRefsFor<Row>(
  descriptor: EntityExport<Row>,
  basket: SelectionBasket,
): SelectionRef[] {
  const context = selectionContextOf(descriptor);
  if (!context) return [];
  return basket.picked.filter((ref) => context.kinds.includes(ref.kind));
}

/**
 * Whether this export exists at all right now.
 *
 * A `from-selection` export with an empty partition is **absent**: there is no
 * disabled control and no empty CSV, because an export of nothing is not an
 * export (`docs/claims.md`). Every other scoping mode is always available.
 *
 * @param descriptor - The export descriptor.
 * @param basket - The current selection basket.
 */
export function isExportAvailable<Row>(
  descriptor: EntityExport<Row>,
  basket: SelectionBasket,
): boolean {
  if (descriptor.context.kind !== 'from-selection') return true;
  return selectionRefsFor(descriptor, basket).length > 0;
}

/**
 * The exact set of requests a `from-selection` export must issue: one per ticked
 * entity of an accepted kind, in pick order.
 *
 * @param descriptor - The export descriptor.
 * @param basket - The current selection basket.
 * @returns One request per ticked entity; empty when the partition is empty or
 *   the descriptor is not `from-selection`.
 */
export function buildSelectionRequests<Row>(
  descriptor: EntityExport<Row>,
  basket: SelectionBasket,
): SelectionRequest[] {
  const context = selectionContextOf(descriptor);
  if (!context) return [];
  return selectionRefsFor(descriptor, basket).map((ref) => ({
    ref,
    endpoint: buildExportEndpoint(descriptor, { selectionRef: ref }),
    rows: context.rows,
  }));
}

/**
 * Validate the response to a `rows: 'entity'` request with the descriptor's own
 * zod schema.
 *
 * @param descriptor - The export descriptor supplying the schema.
 * @param data - The untrusted Okta response body.
 * @returns The validated row, or `null` when the payload does not validate (the
 *   caller reports that tick as {@link SelectionOutcome} `missing`).
 */
export function parseSelectionEntity<Row>(
  descriptor: EntityExport<Row>,
  data: unknown,
): Row | null {
  const rows: Row[] = parseOktaList(descriptor.schema, [data], `SELECTION ${descriptor.id}`);
  return rows[0] ?? null;
}

/**
 * Fold the per-tick outcomes into the rows to publish.
 *
 * Each row is first shaped by the context's `withParent`, when it has one, so a
 * member row can carry the group it was read under. De-duplication then uses the
 * context's `identity`, so a user who is in two ticked groups yields one row
 * rather than two identical ones (or two rows, one per membership, when the
 * identity includes the group); without an `identity` every fetched row is kept.
 *
 * @param descriptor - The export descriptor.
 * @param outcomes - One outcome per issued request, in request order.
 * @returns The rows, the number of ticks requested, and the ticks that went missing.
 */
export function collectSelectionRows<Row>(
  descriptor: EntityExport<Row>,
  outcomes: readonly SelectionOutcome<Row>[],
): SelectionRowsResult<Row> {
  const context = selectionContextOf(descriptor);
  const identity = context?.identity;
  const rows: Row[] = [];
  const missing: SelectionTarget[] = [];
  const seen = new Set<string>();
  let duplicates = 0;

  for (const outcome of outcomes) {
    if (outcome.status === 'missing') {
      missing.push({ kind: outcome.ref.kind, id: outcome.ref.id });
      continue;
    }
    for (const fetchedRow of outcome.rows) {
      const row = context?.withParent
        ? context.withParent(fetchedRow, {
            kind: outcome.ref.kind,
            id: outcome.ref.id,
            name: outcome.ref.name,
          })
        : fetchedRow;
      if (identity) {
        const key = identity(row);
        if (seen.has(key)) {
          duplicates += 1;
          continue;
        }
        seen.add(key);
      }
      rows.push(row);
    }
  }

  return { rows, requested: outcomes.length, missing, duplicates };
}
