/**
 * @module sidepanel/hooks/useExportTab
 * @description Orchestration hook for the descriptor-driven Export tab.
 *
 * Owns the `pick | configure` state machine and every piece of export state the
 * tab's presentational components render. All Okta reads route through the injected
 * `api` (the rate-limited scheduler path); the hook never calls Okta directly, and
 * it is generic over the descriptor contract — a new
 * {@link module:sidepanel/export/types.EntityExport} needs no change here.
 *
 * A descriptor either names a list endpoint or declares `source: { kind: 'snapshot' }`
 * and joins its rows out of the already-mounted org snapshot; this hook is the single
 * place that branch lives. The snapshot path issues nothing — it reads handles that
 * expose no `sync` — and never probes for a match-count. Its source returns a
 * `CountResolution`, and an `unavailable` verdict means there is no export:
 * {@link UseExportTab.canExport} is false and the tab renders
 * {@link UseExportTab.snapshotNote} instead of a Download control.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useProgress } from '../contexts/ProgressContext';
import { useExportPresets } from './useExportPresets';
import { buildExportEndpoint } from '../export/endpoint';
import { listDescriptors } from '../export/registry';
import { selectionContextOf, selectionRefsFor } from '../export/fromSelection';
import { useSelection } from '../selection/useSelection';
import type { SelectionBasket } from '../selection/selectionStore';
import type { SelectionTarget } from '../export/types';
import type { EntityExport, ExportColumn, EntityContextOption } from '../export/types';
import type { ExportApiDeps } from '../export/types.deps';
import type { OrgSnapshotView } from '../export/snapshot';
import { createLogger } from '../../shared/utils/logger';
import { type CountResolution, type OrgFigureStatus } from '../export/countResolution';

const log = createLogger('useExportTab');

/** First-page probe result used to drive the filter box match-count. */
export interface ExportMatchCount {
  /** Rows on the first page (0 reveals a filter typo). */
  count: number;
  /** Whether more pages exist beyond the first (true total is larger). */
  hasMore: boolean;
}

/** Result of a paginated export read. */
interface FetchResult<Row> {
  rows: Row[];
  fetched: number;
  dropped: number;
  capped: boolean;
}

/** What a `from-selection` read returned: the rows, plus the ticks behind them. */
interface SelectionFetchResult<Row> extends FetchResult<Row> {
  /** How many entities were ticked, and so how many requests were issued. */
  requested: number;
  /** The ticked entities that could not be read. */
  missing: SelectionTarget[];
  /** Rows dropped as duplicates of a row another tick already produced. */
  duplicates: number;
}

/**
 * The subset of the `useOktaApi` facade the Export tab consumes. Declared
 * structurally so the full facade object is assignable without re-deriving its
 * ~40 operation signatures.
 */
export interface ExportTabApi {
  /** Fetch every row for a resolved endpoint, paginating on the `Link` header. */
  fetchExportRows: <Row>(
    descriptor: EntityExport<Row>,
    resolvedEndpoint: string,
    onPage?: (rowsSoFar: number) => void,
  ) => Promise<FetchResult<Row>>;
  /**
   * Read a `from-selection` export: one scheduler-routed request per ticked
   * entity, folded into rows plus the ticks that could not be read.
   */
  fetchSelectionExportRows: <Row>(
    descriptor: EntityExport<Row>,
    basket: SelectionBasket,
    onProgress?: (rowsSoFar: number) => void,
  ) => Promise<SelectionFetchResult<Row>>;
  /** Probe the first page for the live match-count. */
  countExportRows: <Row>(
    descriptor: EntityExport<Row>,
    resolvedEndpoint: string,
  ) => Promise<ExportMatchCount>;
  /** Project the fetched rows to CSV and download them. */
  runExport: <Row>(args: {
    descriptor: EntityExport<Row>;
    rows: Row[];
    enabledColumnIds: string[];
    contextLabel?: string;
    resolution?: CountResolution;
    selection?: { requested: number; missing: number };
  }) => Promise<void>;
}

/** Arguments for {@link useExportTab}. */
export interface UseExportTabOptions {
  /** The export operations from `useOktaApi` (scheduler-routed reads + download). */
  api: ExportTabApi;
  /** The descriptor registry built from {@link module:sidepanel/export/registry.buildRegistry}. */
  registry: Record<string, EntityExport>;
  /** Live search functions, used to resolve a search-to-select descriptor's context search. */
  deps: ExportApiDeps;
  /**
   * The mounted org snapshot, for snapshot-sourced descriptors. Read-only: with no
   * snapshot mounted those descriptors report as unavailable rather than fetching to
   * repair it. Memoize it; the join re-runs on a new identity.
   */
  snapshot?: OrgSnapshotView;
  /** Okta org origin used to build per-row deep links in the preview. */
  oktaOrigin?: string;
  /** Whether an Okta tab is connected; export/preview are disabled when false. */
  hasConnectedTab: boolean;
  /** Report a user-facing error (or `null` to clear). Owned by the tab shell. */
  onError: (message: string | null) => void;
  /**
   * Whether the Export tab is the visible one. The tab stays mounted while hidden, and
   * the match-count probe re-fires on a new `api` identity; gating it keeps a hidden
   * tab from probing Okta. Defaults to `true`.
   */
  enabled?: boolean;
}

/** The `pick` (entity hub) or `configure` (build the export) phase. */
export type ExportPhase = 'pick' | 'configure';

/** Everything {@link useExportTab} returns for the presentational components. */
export interface UseExportTab {
  /** Current phase of the export flow. */
  phase: ExportPhase;
  /** Ordered descriptors for the entity hub. */
  descriptors: EntityExport[];
  /** The active descriptor, or `null` in the `pick` phase. */
  descriptor: EntityExport | null;
  /** Enter the `configure` phase for the given descriptor id. */
  selectEntity: (id: string) => void;
  /** Return to the entity hub, discarding the in-progress configuration. */
  backToPick: () => void;

  /** Enabled column ids. */
  enabledColumnIds: Set<string>;
  /** Enabled columns, in catalog order (headers + projection order). */
  enabledColumns: ExportColumn<unknown>[];
  /** Number of enabled columns. */
  enabledCount: number;
  /** Toggle one column on/off. */
  toggleColumn: (id: string) => void;

  /** Chosen context entity id (search-to-select), or `null`. */
  contextId: string | null;
  /** Chosen context entity label, folded into the filename. */
  contextLabel: string | null;
  /** Set (or clear) the search-to-select context entity. */
  setContext: (option: EntityContextOption | null) => void;
  /** Search for context entities for the active descriptor. */
  contextSearch: (query: string) => Promise<EntityContextOption[]>;

  /** Raw filter expression from the filter box. */
  filterText: string;
  /** Update the raw filter expression (invalidates any loaded preview). */
  setFilterText: (text: string) => void;
  /** Debounced first-page match-count, or `null` while unknown. */
  matchCount: ExportMatchCount | null;
  /** Whether a match-count probe is in flight. */
  matchCountLoading: boolean;

  /** Saved presets for the active entity, newest first. */
  presets: ReturnType<typeof useExportPresets>['presets'];
  /** Id of the currently applied preset, or `null`. */
  activePresetId: string | null;
  /** Apply a saved preset's column selection + filter. */
  applyPreset: (id: string) => void;
  /** Save the current selection under a name. */
  savePreset: (name: string) => Promise<void>;
  /** Delete a saved preset by id. */
  deletePreset: (id: string) => Promise<void>;

  /** Fetched preview rows (shared by Preview + Download), or `null`. */
  previewRows: unknown[] | null;
  /** Total raw rows the server returned (before validation). */
  fetched: number;
  /** Rows skipped for failing schema validation. */
  dropped: number;
  /** Whether the descriptor's row cap was hit. */
  capped: boolean;
  /** Fetch rows and populate the preview. */
  loadPreview: () => Promise<void>;
  /** Download the CSV, reusing preview rows when present. */
  download: () => Promise<void>;
  /** Whether a fetch/export is in flight (disables the action buttons). */
  isBusy: boolean;

  /** Whether Preview/Download are allowed. */
  canExport: boolean;
  /** Whether an Okta tab is connected. */
  hasConnectedTab: boolean;

  /**
   * How many entities are ticked for a `from-selection` descriptor — the exact
   * number of rows-worth of entities this export will read, known before a
   * single request. `null` for every other scoping mode: an export that is not
   * selection-scoped has no tick count, and absent is not zero.
   */
  selectionCount: number | null;
  /** The plural noun for those ticked entities (`'users'`), or `null`. */
  selectionLabel: string | null;
  /**
   * The shortfall of the last `from-selection` read: how many ticks were issued
   * and how many of them could not be read. `null` until a read has happened,
   * and `null` when every tick resolved.
   *
   * It does **not** block the download. The rows that were read are true rows
   * the reader ticked, so withholding them would answer a question nobody asked;
   * instead the shortfall is stated here and stamped into the filename
   * (`…-5-ticked-2-missing-….csv`), so the reader knows what the file is before
   * they open it.
   */
  selectionShortfall: { requested: number; missing: number } | null;

  /**
   * For a snapshot-sourced descriptor, whether its answer may be published —
   * `null` for every endpoint descriptor.
   *
   * `'reading'` means wait, `'unavailable'` means there is no export, and
   * `'partial'` means the rows ship with the shortfall stated on each one.
   */
  snapshotStatus: OrgFigureStatus | null;
  /**
   * The sentence explaining {@link UseExportTab.snapshotStatus} — what the
   * number is out of, or which read is missing. `null` when there is nothing to
   * say.
   */
  snapshotNote: string | null;
}

/** Coerce an unknown thrown value into a display message. */
function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Drive the Export tab: the `pick | configure` state machine plus all export
 * configuration and the shared preview rows.
 *
 * @param options - Injected api, registry, deps, origin, connection + error sink.
 * @returns State and actions for the Export tab's presentational components.
 */
export function useExportTab({
  api,
  registry,
  deps,
  snapshot,
  oktaOrigin: _oktaOrigin,
  hasConnectedTab,
  onError,
  enabled = true,
}: UseExportTabOptions): UseExportTab {
  const { startProgress, updateProgress, completeProgress } = useProgress();

  const [phase, setPhase] = useState<ExportPhase>('pick');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [enabledColumnIds, setEnabledColumnIds] = useState<Set<string>>(new Set());
  const [contextId, setContextId] = useState<string | null>(null);
  const [contextLabel, setContextLabel] = useState<string | null>(null);
  const [filterText, setFilterTextState] = useState('');
  const [matchCount, setMatchCount] = useState<ExportMatchCount | null>(null);
  const [matchCountLoading, setMatchCountLoading] = useState(false);
  const [previewRows, setPreviewRows] = useState<unknown[] | null>(null);
  const [fetched, setFetched] = useState(0);
  const [dropped, setDropped] = useState(0);
  const [capped, setCapped] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [selectionShortfall, setSelectionShortfall] = useState<{
    requested: number;
    missing: number;
  } | null>(null);

  // The basket decides what is on offer: a from-selection descriptor is listed
  // only while its partition holds something, so an export of nothing is absent
  // rather than a disabled row.
  const { basket } = useSelection();
  const descriptors = useMemo(() => listDescriptors(registry, basket), [registry, basket]);
  const descriptor = selectedId ? (registry[selectedId] ?? null) : null;

  const selectionContext = descriptor ? selectionContextOf(descriptor) : null;
  const selectionRefs = useMemo(
    () => (descriptor && selectionContext ? selectionRefsFor(descriptor, basket) : []),
    [descriptor, selectionContext, basket],
  );

  const snapshotSource = descriptor?.source?.kind === 'snapshot' ? descriptor.source : null;

  // Run eagerly rather than on Preview: its verdict decides whether a Download
  // control may be rendered at all. Pure, synchronous, and zero requests.
  const snapshotResult = useMemo(
    () => (snapshotSource && snapshot ? snapshotSource.read(snapshot) : null),
    [snapshotSource, snapshot],
  );

  const validColumnIds = useMemo(
    () => descriptor?.columnCatalog.map((column) => column.id) ?? [],
    [descriptor],
  );
  const { presets, save, remove, loadLastUsed, saveLastUsed, reconcile } = useExportPresets(
    descriptor?.id ?? '',
    validColumnIds,
  );

  const enabledColumns = useMemo(
    () => descriptor?.columnCatalog.filter((column) => enabledColumnIds.has(column.id)) ?? [],
    [descriptor, enabledColumnIds],
  );
  const orderedEnabledIds = useMemo(
    () => enabledColumns.map((column) => column.id),
    [enabledColumns],
  );

  const selectEntity = useCallback(
    (id: string) => {
      const next = registry[id];
      if (!next) return;
      setSelectedId(id);
      setPhase('configure');
      setEnabledColumnIds(
        new Set(next.columnCatalog.filter((column) => column.defaultEnabled).map((c) => c.id)),
      );
      setFilterTextState('');
      setContextId(null);
      setContextLabel(null);
      setPreviewRows(null);
      setFetched(0);
      setDropped(0);
      setCapped(false);
      setActivePresetId(null);
      setMatchCount(null);
      setSelectionShortfall(null);
      onError(null);
    },
    [registry, onError],
  );

  // Hydrate the last-used selection once per entity, overriding the seeded
  // defaults. Guarded by a ref so user edits are never clobbered mid-session.
  const hydratedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!descriptor) return;
    if (hydratedRef.current === descriptor.id) return;
    hydratedRef.current = descriptor.id;
    void (async () => {
      const last = await loadLastUsed();
      if (last && last.enabledColumnIds.length > 0) {
        setEnabledColumnIds(new Set(last.enabledColumnIds));
        // The filter is deliberately NOT restored from last-used — a raw filter
        // may carry PII, so it is only persisted in explicit, deletable presets.
        setFilterTextState('');
      }
    })();
  }, [descriptor, loadLastUsed]);

  const backToPick = useCallback(() => {
    setPhase('pick');
    setSelectedId(null);
    hydratedRef.current = null;
    setPreviewRows(null);
    setActivePresetId(null);
    setMatchCount(null);
    setSelectionShortfall(null);
    onError(null);
  }, [onError]);

  // Unticking the last entity of an accepted kind removes the export itself, so
  // the tab leaves the configure phase rather than rendering a control that
  // cannot produce a file.
  useEffect(() => {
    if (phase !== 'configure') return;
    if (!selectionContext) return;
    if (selectionRefs.length > 0) return;
    backToPick();
  }, [phase, selectionContext, selectionRefs.length, backToPick]);

  const toggleColumn = useCallback((id: string) => {
    setEnabledColumnIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setActivePresetId(null);
  }, []);

  const setFilterText = useCallback((text: string) => {
    setFilterTextState(text);
    setPreviewRows(null);
    setActivePresetId(null);
  }, []);

  const setContext = useCallback((option: EntityContextOption | null) => {
    setContextId(option?.id ?? null);
    setContextLabel(option?.label ?? null);
    setPreviewRows(null);
  }, []);

  // Choose the deps search matching the descriptor's context. The label is the
  // only data-driven signal, so an "App …" context uses `searchApps` when
  // available; everything else falls back to group search.
  const contextSearch = useCallback(
    (query: string): Promise<EntityContextOption[]> => {
      const context = descriptor?.context;
      if (!context || context.kind !== 'search-to-select') return Promise.resolve([]);
      if (/app/i.test(context.label) && deps.searchApps) return deps.searchApps(query);
      return deps.searchGroups(query);
    },
    [descriptor, deps],
  );

  // Debounced live match-count. Ignores stale responses via a monotonic request
  // id and only probes once an endpoint can actually be built.
  const matchReqRef = useRef(0);
  useEffect(() => {
    // Never probe from a hidden tab: the count is a live hint for a filter box
    // nobody can see, and the effect re-fires on a `targetTabId` change.
    if (!enabled) return;
    // A snapshot-sourced descriptor has no endpoint to probe. Guarded on the source
    // rather than on `filter.kind`, so a filtered snapshot descriptor cannot reach
    // the wire from here either.
    if (snapshotSource) {
      setMatchCount(null);
      return;
    }
    // A from-selection export has no filter box and no whole-org endpoint to
    // probe: the only honest pre-download figure is the tick count, which is
    // already known without a request.
    if (!descriptor || descriptor.context.kind === 'from-selection') {
      setMatchCount(null);
      return;
    }
    if (descriptor.filter.kind === 'none') {
      setMatchCount(null);
      return;
    }
    if (descriptor.context.kind === 'search-to-select' && !contextId) {
      setMatchCount(null);
      return;
    }
    const reqId = ++matchReqRef.current;
    setMatchCountLoading(true);
    const timer = setTimeout(async () => {
      try {
        const endpoint = buildExportEndpoint(descriptor, {
          contextId: contextId ?? undefined,
          filterText,
        });
        const result = await api.countExportRows(descriptor, endpoint);
        if (matchReqRef.current === reqId) setMatchCount(result);
      } catch {
        // Redacted: the error can echo the admin's raw filter (which may carry
        // PII) back from Okta's error body. Log the entity only — never the error.
        log.warn('Match-count probe failed', { entity: descriptor.id });
        if (matchReqRef.current === reqId) setMatchCount(null);
      } finally {
        if (matchReqRef.current === reqId) setMatchCountLoading(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [enabled, descriptor, snapshotSource, contextId, filterText, api]);

  const applyPreset = useCallback(
    (id: string) => {
      const preset = presets.find((p) => p.id === id);
      if (!preset) return;
      setEnabledColumnIds(new Set(reconcile(preset.enabledColumnIds)));
      setFilterTextState(preset.filterText ?? '');
      setPreviewRows(null);
      setActivePresetId(id);
    },
    [presets, reconcile],
  );

  const savePreset = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const preset = await save(trimmed, orderedEnabledIds, filterText || undefined);
      if (preset) setActivePresetId(preset.id);
    },
    [save, orderedEnabledIds, filterText],
  );

  const deletePreset = useCallback(
    async (id: string) => {
      await remove(id);
      setActivePresetId((prev) => (prev === id ? null : prev));
    },
    [remove],
  );

  // The last from-selection read's shape, for `download` to stamp into the
  // filename. A ref, not state: `download` may reuse preview rows fetched in an
  // earlier render and must still name the cohort that produced them.
  const lastSelectionRef = useRef<{ requested: number; missing: number } | null>(null);

  const fetchRows = useCallback(
    async (target: EntityExport): Promise<unknown[]> => {
      // The snapshot arm: no endpoint, no request, nothing to wait for.
      // `snapshotResult` is already computed; this publishes it as the preview.
      if (snapshotResult) {
        lastSelectionRef.current = null;
        setPreviewRows(snapshotResult.rows);
        setFetched(snapshotResult.rows.length + snapshotResult.dropped);
        setDropped(snapshotResult.dropped);
        setCapped(false);
        return snapshotResult.rows;
      }
      // The from-selection arm: one request per ticked entity, fanned out by the
      // engine over the scheduler. `runOperation` owns its own progress
      // lifecycle, so the tab does not start a second one.
      if (target.context.kind === 'from-selection') {
        const result = await api.fetchSelectionExportRows(target, basket);
        setPreviewRows(result.rows);
        setFetched(result.fetched);
        setDropped(result.dropped);
        setCapped(result.capped);
        lastSelectionRef.current = {
          requested: result.requested,
          missing: result.missing.length,
        };
        setSelectionShortfall(
          result.missing.length > 0
            ? { requested: result.requested, missing: result.missing.length }
            : null,
        );
        return result.rows;
      }
      lastSelectionRef.current = null;
      const endpoint = buildExportEndpoint(descriptor as EntityExport, {
        contextId: contextId ?? undefined,
        filterText,
      });
      startProgress(`Export: ${target.displayName}`, 'Fetching…', 0, true);
      try {
        const result = await api.fetchExportRows(target, endpoint, (n) => updateProgress(n));
        setPreviewRows(result.rows);
        setFetched(result.fetched);
        setDropped(result.dropped);
        setCapped(result.capped);
        return result.rows;
      } finally {
        completeProgress();
      }
    },
    [
      descriptor,
      snapshotResult,
      basket,
      contextId,
      filterText,
      api,
      startProgress,
      updateProgress,
      completeProgress,
    ],
  );

  const loadPreview = useCallback(async () => {
    if (!descriptor) return;
    setIsBusy(true);
    onError(null);
    try {
      await fetchRows(descriptor);
    } catch (error) {
      onError(toMessage(error));
    } finally {
      setIsBusy(false);
    }
  }, [descriptor, fetchRows, onError]);

  const download = useCallback(async () => {
    if (!descriptor) return;
    setIsBusy(true);
    onError(null);
    try {
      const rows = previewRows ?? (await fetchRows(descriptor));
      await api.runExport({
        descriptor,
        rows,
        enabledColumnIds: orderedEnabledIds,
        contextLabel: contextLabel ?? undefined,
        // Carried through so the engine can force the completeness column and
        // mark the filename. Undefined for every endpoint descriptor.
        resolution: snapshotResult?.resolution,
        // Names the cohort in the filename, and stamps the shortfall on its face
        // when a tick could not be read. Undefined for every other scoping mode.
        selection: lastSelectionRef.current ?? undefined,
      });
      await saveLastUsed(orderedEnabledIds);
    } catch (error) {
      onError(toMessage(error));
    } finally {
      setIsBusy(false);
    }
  }, [
    descriptor,
    previewRows,
    fetchRows,
    api,
    orderedEnabledIds,
    contextLabel,
    saveLastUsed,
    filterText,
    snapshotResult,
    onError,
  ]);

  const contextReady = descriptor?.context.kind !== 'search-to-select' || contextId !== null;
  // A snapshot-sourced descriptor's answer must be publishable before either control
  // is offered. `value === null` covers both `reading` and `unavailable`.
  const snapshotReady =
    snapshotSource === null || (snapshotResult?.resolution.value ?? null) !== null;
  const canExport =
    enabledColumns.length > 0 && hasConnectedTab && contextReady && snapshotReady && !isBusy;

  return {
    phase,
    descriptors,
    descriptor,
    selectEntity,
    backToPick,

    enabledColumnIds,
    enabledColumns,
    enabledCount: enabledColumns.length,
    toggleColumn,

    contextId,
    contextLabel,
    setContext,
    contextSearch,

    filterText,
    setFilterText,
    matchCount,
    matchCountLoading,

    presets,
    activePresetId,
    applyPreset,
    savePreset,
    deletePreset,

    previewRows,
    fetched,
    dropped,
    capped,
    loadPreview,
    download,
    isBusy,

    canExport,
    hasConnectedTab,

    selectionCount: selectionContext ? selectionRefs.length : null,
    selectionLabel: selectionContext?.label ?? null,
    selectionShortfall,

    snapshotStatus: snapshotSource ? (snapshotResult?.resolution.status ?? 'unavailable') : null,
    snapshotNote: snapshotSource
      ? (snapshotResult?.resolution.note ??
        'The org snapshot has not been read yet, so there is nothing to export.')
      : null,
  };
}
