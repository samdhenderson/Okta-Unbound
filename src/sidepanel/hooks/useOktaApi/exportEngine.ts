/**
 * @module hooks/useOktaApi/exportEngine
 * @description The descriptor-driven Export Engine operations.
 *
 * Reads any Okta collection over the rate-limited scheduler path (paginating via
 * the `Link` header), validates each page in the side panel with
 * {@link parseOktaList} (the generic `makeApiRequest` path returns raw JSON), then
 * projects the chosen columns to an escaped CSV and downloads it. Adding an entity
 * is writing an {@link EntityExport} descriptor — this engine never changes.
 *
 * A descriptor may instead declare `source: { kind: 'snapshot' }`, in which case
 * its rows are joined out of the org snapshot by the tab and handed to
 * `runExport` directly; `fetchAllRows` and `countRows` never see one. Such a
 * descriptor's `partial` verdict force-includes the completeness column and marks
 * the filename. Every cell goes through `escapeCSV`.
 *
 * A `from-selection` descriptor is read by `fetchSelectionRows`: one request per
 * ticked entity, fanned out through `coreApi.runOperation` so the scheduler owns
 * the concurrency, and folded back by
 * {@link module:sidepanel/export/fromSelection.collectSelectionRows}.
 *
 * @see {@link module:sidepanel/export/types} for the descriptor contract.
 */

import type { CoreApi } from './core';
import type { AuditLogEntry } from './types';
import type { EntityExport, CellValue } from '@/sidepanel/export/types';
import type { SelectionBasket } from '@/sidepanel/selection/selectionStore';
import {
  buildSelectionRequests,
  collectSelectionRows,
  parseSelectionEntity,
  type SelectionOutcome,
  type SelectionRequest,
  type SelectionRowsResult,
} from '@/sidepanel/export/fromSelection';
import { OperationCancelledError } from '@/shared/scheduler/cancellation';
import { parseNextLink, nextPageUrl } from '@/shared/utils/oktaPagination';
import { openingWalkEstimate, refinedWalkEstimate } from '@/shared/scheduler/planEstimate';
import { parseOktaList, readOktaRejection } from '@/shared/schemas/okta';
import type { CountOutcome } from '@/sidepanel/export/exportCount';
import {
  generateCSV,
  downloadCSV,
  sanitizeFilename,
  getDateForFilename,
} from '@/shared/utils/csvUtils';
import { auditStore } from '@/shared/storage/auditStore';
import { createLogger } from '@/shared/utils/logger';
import { failedRequestError } from '@/shared/readFailure';
import { type CountResolution } from '@/sidepanel/export/countResolution';

const log = createLogger('useOktaApi');

/** Default hard cap on rows fetched per export when a descriptor sets no `maxRows`. */
const DEFAULT_MAX_ROWS = 50_000;

/**
 * The two statuses that mean a ticked entity is gone rather than unreadable.
 *
 * Only these are folded into {@link SelectionRowsResult.missing}. Every other
 * failure — 401, 403, 429, a transport error — says nothing about the entity and
 * fails the whole export, because a CSV silently shaped by an expired session is
 * the confidently-wrong answer `docs/claims.md` forbids.
 */
const ENTITY_GONE_STATUSES: readonly number[] = [404, 410];

/** Result of a paginated export read. */
export interface FetchAllResult<Row> {
  /** Validated rows (malformed rows dropped and counted in `dropped`). */
  rows: Row[];
  /** Total raw rows the server returned across all pages (before validation). */
  fetched: number;
  /** How many rows failed schema validation and were skipped. */
  dropped: number;
  /** Whether the `maxRows` cap was hit before pagination finished. */
  capped: boolean;
}

/** The status Okta answers a filter it cannot run with. */
const HTTP_BAD_REQUEST = 400;

/** Arguments for {@link createExportEngineOperations}'s `runExport`. */
export interface RunExportArgs<Row> {
  /** The descriptor being exported. */
  descriptor: EntityExport<Row>;
  /** Already-fetched, validated rows (preview reuses these; no refetch). */
  rows: Row[];
  /** Ids of the columns to include, in catalog order. */
  enabledColumnIds: string[];
  /** Optional label (e.g. a group name) folded into the filename. */
  contextLabel?: string;
  /**
   * For a snapshot-sourced descriptor, the verdict its source returned. A
   * `partial` verdict forces the completeness column into the file and marks the
   * filename `-partial`. Omitted for endpoint descriptors.
   */
  resolution?: CountResolution;
  /**
   * For a `from-selection` descriptor, how many entities were ticked and how
   * many of them could not be fetched. Marks the filename — see
   * {@link createExportEngineOperations}. Omitted for every other scoping mode.
   */
  selection?: { requested: number; missing: number };
}

/** What a `from-selection` export read: the rows, and everything it could not reach. */
export interface SelectionFetchResult<Row> extends SelectionRowsResult<Row> {
  /** Total raw rows the server returned across every tick (before validation). */
  fetched: number;
  /** Rows that failed schema validation and were skipped. */
  dropped: number;
  /** Whether the `maxRows` cap was hit before every tick was read. */
  capped: boolean;
}

/**
 * Build the export-engine operations bound to a {@link CoreApi} transport.
 *
 * @param coreApi - Shared transport surface (scheduler-routed requests + audit).
 * @returns `{ fetchAllRows, fetchSelectionRows, countRows, runExport }`.
 */
export function createExportEngineOperations(coreApi: CoreApi) {
  /**
   * Fetch every row for a resolved endpoint, paginating on the `Link` header.
   *
   * Uses `'low'` priority so bulk export reads never starve interactive UI, checks
   * cancellation between pages, and validates each page in the side panel.
   *
   * @param descriptor - The entity descriptor (supplies the schema and cap).
   * @param resolvedEndpoint - First-page endpoint from `buildExportEndpoint`.
   * @param onPage - Optional callback with the running row count after each page.
   * @returns Validated rows plus dropped/capped diagnostics.
   */
  const fetchAllRows = async <Row>(
    descriptor: EntityExport<Row>,
    resolvedEndpoint: string,
    onPage?: (rowsSoFar: number) => void,
  ): Promise<FetchAllResult<Row>> => {
    const cap = descriptor.maxRows ?? DEFAULT_MAX_ROWS;
    const context = `EXPORT ${descriptor.id}`;

    // The filter decides how many rows match, so the plan declares a floor of
    // one page and raises it as each `Link` header promises another, settling
    // exact when the walk ends. No probe request is spent on the total.
    return coreApi.withPlan(
      `Export: ${descriptor.displayName}`,
      [{ endpoint: resolvedEndpoint, method: 'GET', estimate: openingWalkEstimate() }],
      async (plan) => {
        const rows: Row[] = [];
        let fetched = 0;
        let dropped = 0;
        let capped = false;
        let pages = 0;
        let nextUrl: string | null = resolvedEndpoint;

        while (nextUrl) {
          coreApi.checkCancelled();
          const response = await coreApi.makeApiRequest(nextUrl, {
            method: 'GET',
            priority: 'low',
            reason: `Export: ${descriptor.displayName}`,
            // The query carries the admin's filter values; record the path alone.
            logQuery: false,
            planId: plan.planId,
          });
          if (!response.success) {
            throw failedRequestError(response, `Export fetch failed (${descriptor.id})`);
          }
          pages++;

          const rawLength = Array.isArray(response.data) ? response.data.length : 0;
          fetched += rawLength;
          const page = parseOktaList(descriptor.schema, response.data, context) as Row[];
          dropped += rawLength - page.length;
          rows.push(...page);
          onPage?.(rows.length);
          coreApi.callbacks.onResult?.({ message: `Loaded ${rows.length} rows…`, type: 'info' });

          if (rows.length >= cap) {
            capped = true;
            rows.length = cap;
            break;
          }
          // Guarded: stops on an empty page or a non-advancing rel="next" cursor,
          // keyed off the RAW page length so an all-malformed page still advances.
          nextUrl = nextPageUrl(nextUrl, response.headers?.link, rawLength);
          plan.refine(resolvedEndpoint, refinedWalkEstimate(pages, nextUrl !== null));
        }

        // Hitting the row cap ends the walk, and the estimate has to agree or
        // the bar keeps promising pages the cap just cancelled.
        if (capped) plan.refine(resolvedEndpoint, refinedWalkEstimate(pages, false));

        return { rows, fetched, dropped, capped };
      },
    );
  };

  /**
   * Probe the first page for the live match-count under the filter box.
   *
   * Deliberately fetches a single page (cheap per pause in typing). Never
   * throws: a 400 is Okta rejecting the filter, returned with its own
   * summary and causes so the tab can show them under the filter and turn
   * Download off; any other failure is `failed`, which says nothing about the
   * filter.
   *
   * @param descriptor - The entity descriptor (named in the request reason).
   * @param resolvedEndpoint - First-page endpoint from `buildExportEndpoint`.
   * @returns See {@link CountOutcome}.
   */
  const countRows = async <Row>(
    descriptor: EntityExport<Row>,
    resolvedEndpoint: string,
  ): Promise<CountOutcome> => {
    const response = await coreApi.makeApiRequest(resolvedEndpoint, {
      method: 'GET',
      priority: 'low',
      reason: `Count matches: ${descriptor.displayName}`,
      // The query carries the admin's filter values; record the path alone.
      logQuery: false,
    });
    if (!response.success) {
      // A 400 is Okta refusing the filter itself. Its summary and causes are
      // re-validated here (they crossed a message boundary) and returned as
      // data for the screen — never logged, never thrown into a banner.
      if (response.status === HTTP_BAD_REQUEST) {
        return { kind: 'rejected', ...readOktaRejection(response.error, response.errorCauses) };
      }
      return { kind: 'failed' };
    }
    // Rows Okta returned on the first page, before validation: the count is of
    // matches, and a row the schema drops still matched.
    // Anything but a list is not an answer, and is never reported as zero.
    if (!Array.isArray(response.data)) return { kind: 'failed' };
    return {
      kind: 'counted',
      count: response.data.length,
      hasMore: parseNextLink(response.headers?.link) !== null,
    };
  };

  /**
   * Read a `from-selection` export: one request per ticked entity, in the
   * basket's pick order, over the rate-limited fan-out.
   *
   * Every request goes through `coreApi.runOperation`, so the scheduler bounds
   * the concurrency, the activity bar carries the exact cost up front (the item
   * list is in hand — nothing is estimated), and cancellation is honoured
   * between ticks. A `rows: 'list'` tick walks its own `Link` header.
   *
   * **A ticked entity that is gone is counted, never dropped.** A 404/410 (or a
   * response that fails the descriptor's zod schema) resolves that tick as
   * {@link SelectionOutcome} `missing`; any other failure throws, because a
   * smaller CSV produced by an expired session would be a confidently-wrong
   * answer rather than a shortfall.
   *
   * @param descriptor - A `from-selection` descriptor.
   * @param basket - The current selection basket.
   * @param onProgress - Optional callback with the running row count.
   * @returns The de-duplicated rows, how many ticks were requested, and which of
   *   them could not be read.
   * @throws {OperationCancelledError} If the operation was cancelled.
   */
  const fetchSelectionRows = async <Row>(
    descriptor: EntityExport<Row>,
    basket: SelectionBasket,
    onProgress?: (rowsSoFar: number) => void,
  ): Promise<SelectionFetchResult<Row>> => {
    const requests = buildSelectionRequests(descriptor, basket);
    const cap = descriptor.maxRows ?? DEFAULT_MAX_ROWS;
    const context = `EXPORT ${descriptor.id}`;

    if (requests.length === 0) {
      return {
        rows: [],
        requested: 0,
        missing: [],
        duplicates: 0,
        fetched: 0,
        dropped: 0,
        capped: false,
      };
    }

    let fetched = 0;
    let dropped = 0;
    let capped = false;
    let rowsSoFar = 0;

    const batch = await coreApi.runOperation<SelectionRequest, SelectionOutcome<Row>>(
      `Export: ${descriptor.displayName}`,
      requests,
      async (request, _index, planId) => {
        coreApi.checkCancelled();
        const rows: Row[] = [];
        let nextUrl: string | null = request.endpoint;

        while (nextUrl) {
          const response = await coreApi.makeApiRequest(nextUrl, {
            method: 'GET',
            priority: 'low',
            reason: `Export: ${descriptor.displayName}`,
            planId,
          });

          if (!response.success) {
            if (!ENTITY_GONE_STATUSES.includes(response.status)) {
              throw failedRequestError(response, `Export fetch failed (${descriptor.id})`);
            }
            // Identifier + outcome only; no response body, no profile fields.
            log.warn('Ticked entity is gone; counted as missing', {
              entity: descriptor.id,
              kind: request.ref.kind,
              id: request.ref.id,
              status: response.status,
            });
            return { status: 'missing', ref: request.ref };
          }

          if (request.rows === 'entity') {
            fetched += 1;
            const row = parseSelectionEntity(descriptor, response.data);
            if (!row) {
              dropped += 1;
              return { status: 'missing', ref: request.ref };
            }
            rows.push(row);
            break;
          }

          const rawLength = Array.isArray(response.data) ? response.data.length : 0;
          fetched += rawLength;
          const page = parseOktaList(descriptor.schema, response.data, context) as Row[];
          dropped += rawLength - page.length;
          rows.push(...page);

          if (rows.length >= cap) {
            capped = true;
            break;
          }
          // Guarded on the RAW page length, so an all-malformed page still advances.
          nextUrl = nextPageUrl(nextUrl, response.headers?.link, rawLength);
          coreApi.checkCancelled();
        }

        rowsSoFar += rows.length;
        onProgress?.(rowsSoFar);
        return { status: 'rows', ref: request.ref, rows };
      },
      {
        // Exact, not estimated: one request per tick, and a list tick's extra
        // pages refine nothing the reader would act on.
        plan: { endpoint: requests[0].endpoint, method: 'GET', requestsPerItem: 1 },
        message: (progress) =>
          `Read ${progress.completed} of ${progress.total} ticked ${descriptor.context.kind === 'from-selection' ? descriptor.context.label : 'entities'}…`,
      },
    );

    if (batch.cancelled) throw new OperationCancelledError();
    const rejected = batch.results.find((result) => result.status === 'rejected');
    if (rejected) {
      throw rejected.error instanceof Error ? rejected.error : new Error(String(rejected.error));
    }

    const outcomes = batch.results.flatMap((result) => (result.value ? [result.value] : []));
    const collected = collectSelectionRows(descriptor, outcomes);
    if (collected.rows.length > cap) {
      collected.rows.length = cap;
      capped = true;
    }
    return { ...collected, fetched, dropped, capped };
  };

  /**
   * Project rows through the enabled columns, download the CSV, and audit it.
   *
   * @param args - Descriptor, fetched rows, enabled column ids, optional label.
   */
  const runExport = async <Row>(args: RunExportArgs<Row>): Promise<void> => {
    const { descriptor, rows, enabledColumnIds, contextLabel, resolution, selection } = args;
    const startTime = Date.now();

    // When a snapshot-sourced answer is a floor, the column carrying why it is a
    // floor goes into the file even if the reader deselected it: a CSV outlives
    // the screen that would have caveated it. Appended last, so an existing
    // column order — and any saved preset — is undisturbed.
    const snapshotSource = descriptor.source?.kind === 'snapshot' ? descriptor.source : null;
    const isPartial = snapshotSource !== null && resolution?.status === 'partial';
    const forcedId = isPartial ? snapshotSource.completenessColumnId : undefined;
    const columns = descriptor.columnCatalog.filter(
      (column) => enabledColumnIds.includes(column.id) || column.id === forcedId,
    );
    const headers = columns.map((column) => column.label);
    const dataRows: CellValue[][] = rows.map((row) =>
      columns.map((column) => {
        const raw = column.accessor(row);
        if (column.format) return column.format(raw, row);
        return raw == null ? '' : String(raw);
      }),
    );

    const csv = generateCSV(headers, dataRows);
    const stem = sanitizeFilename(contextLabel ?? descriptor.displayName);
    // Identifiable before it is opened: a floor and a total must not share a
    // filename in a downloads folder.
    const partialMarker = isPartial ? '-partial' : '';
    // A selection-scoped file names the cohort it is, and says on its face when
    // it is short of it: the shortfall does not block the download (the rows
    // that were read are true rows the reader ticked), so the filename is what
    // guarantees the reader knows before they open it.
    const selectionMarker = selection
      ? `-${selection.requested}-ticked${selection.missing > 0 ? `-${selection.missing}-missing` : ''}`
      : '';
    downloadCSV(
      csv,
      `${stem}-${descriptor.id}${selectionMarker}${partialMarker}-${getDateForFilename()}.csv`,
    );

    await logExportAudit(coreApi, descriptor, rows.length, startTime);
  };

  return { fetchAllRows, fetchSelectionRows, countRows, runExport };
}

/**
 * Record a successful export to the audit trail (fire-and-forget); write failures
 * are swallowed. An unresolved actor is recorded as `performedBy: null` /
 * `actorResolution: 'unavailable'`, never as a placeholder identity.
 */
async function logExportAudit(
  coreApi: CoreApi,
  descriptor: EntityExport,
  rowCount: number,
  startTime: number,
): Promise<void> {
  try {
    const actor = await coreApi.getCurrentUser();
    const entry: AuditLogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date(),
      action: 'export',
      groupId: descriptor.id,
      groupName: descriptor.displayName,
      performedBy: actor.kind === 'resolved' ? actor.email : null,
      actorResolution: actor.kind === 'resolved' ? 'resolved' : 'unavailable',
      affectedUsers: [],
      result: 'success',
      details: {
        usersSucceeded: rowCount,
        usersFailed: 0,
        apiRequestCount: 1,
        durationMs: Date.now() - startTime,
      },
    };
    // Throws: an IndexedDB audit write; no Okta text. Fixed string only (D-187).
    auditStore.logOperation(entry).catch(() => log.error('Failed to log export audit'));
  } catch {
    // Throws: building the audit entry from local export state; no Okta call. Fixed string only (D-187).
    log.error('Failed to build export audit entry');
  }
}
