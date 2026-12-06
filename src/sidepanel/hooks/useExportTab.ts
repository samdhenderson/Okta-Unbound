/**
 * @module sidepanel/hooks/useExportTab
 * @description Orchestration hook for the descriptor-driven Export tab. It owns the
 * `pick | configure` state machine and every piece of export state the tab's presentational
 * components render.
 *
 * @remarks
 * - All Okta reads route through the injected `api` (the rate-limited scheduler path); the hook
 *   never calls Okta directly.
 * - It is generic over the descriptor contract: a new
 *   {@link module:sidepanel/export/types.EntityExport} needs no change here.
 * - A descriptor either names a list endpoint or declares `source: { kind: 'snapshot' }` and
 *   joins its rows out of the already-mounted org snapshot; this hook is the single place that
 *   branch lives.
 * - The snapshot path issues nothing (it reads handles that expose no `sync`) and never probes
 *   for a match-count. Its source returns a `CountResolution`, and an `unavailable` verdict
 *   means there is no export: {@link UseExportTab.block} is `snapshot-unavailable` and the tab
 *   renders {@link UseExportTab.snapshotNote} instead of the footer.
 * - The filter (builder rows, hand-typed text or a `q` value) is `useExportFilter`; its
 *   expression drives a debounced first-page probe whose answer is a count, Okta's 400
 *   (`rejection`), or a failure.
 * - Every reason Preview and Download are off is one typed {@link UseExportTab.block}; no gate
 *   reads copy.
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
import { readFailureOf, type ReadFailure } from '../../shared/readFailure';
import { type CountResolution, type OrgFigureStatus } from '../export/countResolution';
import type { OktaUserProfileSchema } from '../../shared/schemas/okta';
import type { CountOutcome, ExportCountState } from '../export/exportCount';
import { exportBlockOf, type ExportBlock } from '../export/exportBlock';
import type { FilterCondition, FilterJoin } from '../export/filter/compile';
import { useExportFilter, type UseExportFilter } from './useExportFilter';
import { useExportProfileFields, type ProfileFieldsState } from './useExportProfileFields';

const log = createLogger('useExportTab');

/** How long typing must pause before the filter is probed. */
const PROBE_DEBOUNCE_MS = 400;

/** No custom fields: the stable empty list. */
const NO_CUSTOM_FIELDS: never[] = [];

/** The last probe's answer, and the expression it answered. */
interface ProbeResult {
  /** The resolved endpoint the probe read; a stale answer is ignored. */
  endpoint: string;
  outcome: CountOutcome;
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
  /** Probe the first page for the live match-count, or Okta's 400. */
  countExportRows: <Row>(
    descriptor: EntityExport<Row>,
    resolvedEndpoint: string,
  ) => Promise<CountOutcome>;
  /**
   * Read the org's user-profile schema, for an export that lists custom user
   * attributes. Omitted when no Okta tab is connected.
   */
  getUserProfileSchema?: () => Promise<OktaUserProfileSchema | null>;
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

/** An id-scoped export: exactly these entities, from where the reader picked them. */
export interface ExportIdScope {
  /** The Okta ids, in the order the list showed them. */
  ids: string[];
  /** Where they came from, completing "the N groups from …" (e.g. `the Groups list`). */
  from: string;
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

  /**
   * The id scope an arrival handed over (the Groups list's *Export list*): the
   * export is exactly these entities, kept out of the descriptor's whole-org walk
   * by {@link EntityExport.rowId}. `null` when the export is not id-scoped.
   */
  idScope: ExportIdScope | null;
  /** Scope the active descriptor to these ids, or clear the scope with `null`. */
  setIdScope: (scope: ExportIdScope | null) => void;
  /** How many of the scoped ids the walk did not find, or `null` before a read. */
  idScopeMissing: number | null;

  /** The filter: builder rows, hand-typed text, or a `q` value, and what is sent. */
  filter: UseExportFilter;
  /** Whether the org's custom user attributes are listed, or `null` when not applicable. */
  profileFields: ProfileFieldsState | null;
  /** Okta's 400 for the current filter, or `null`. */
  rejection: { summary: string; causes: string[] } | null;
  /** Whether the Advanced disclosure is open. */
  advancedOpen: boolean;
  setAdvancedOpen: (open: boolean) => void;
  /** Builder edits; each invalidates any loaded preview and the active preset. */
  addCondition: () => void;
  updateCondition: (id: string, patch: Partial<Omit<FilterCondition, 'id'>>) => void;
  removeCondition: (id: string) => void;
  setJoin: (join: FilterJoin) => void;
  setRawText: (text: string) => void;
  restoreConditions: () => void;
  setQText: (text: string) => void;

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
  /**
   * The last preview or download that failed, with its reason code, or `null`.
   * What the tab renders: the `onError` message can be Okta's own text.
   */
  runFailure: { readonly step: 'preview' | 'download'; readonly failure: ReadFailure } | null;
  /** Run the failed step again (the alert's Retry). */
  retryRun: () => void;
  /** Download the CSV, reusing preview rows when present. */
  download: () => Promise<void>;
  /** Whether a fetch/export is in flight (disables the action buttons). */
  isBusy: boolean;

  /** The one reason Preview and Download are off, or `null` when they are on. */
  block: ExportBlock | null;
  /** What the footer can state about how many rows the export holds. */
  count: ExportCountState;
  /** Whether an Okta tab is connected. */
  hasConnectedTab: boolean;

  /**
   * How many entities are ticked for a `from-selection` descriptor: the exact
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
   * For a snapshot-sourced descriptor, whether its answer may be published,
   * or `null` for every endpoint descriptor.
   *
   * `'reading'` means wait, `'unavailable'` means there is no export, and
   * `'partial'` means the rows ship with the shortfall stated on each one.
   */
  snapshotStatus: OrgFigureStatus | null;
  /**
   * The sentence explaining {@link UseExportTab.snapshotStatus}: what the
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
  oktaOrigin,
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
  const [idScope, setIdScope] = useState<ExportIdScope | null>(null);
  const [idScopeMissing, setIdScopeMissing] = useState<number | null>(null);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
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

  const filterSupport = descriptor?.filter ?? null;
  const declaredFields =
    filterSupport?.kind === 'search' || filterSupport?.kind === 'filter'
      ? filterSupport.fields
      : NO_CUSTOM_FIELDS;
  const profileFields = useExportProfileFields({
    wanted:
      (filterSupport?.kind === 'search' || filterSupport?.kind === 'filter') &&
      filterSupport.profileSchema === 'user',
    declared: declaredFields,
    getUserProfileSchema: hasConnectedTab ? api.getUserProfileSchema : undefined,
    oktaOrigin,
    isActive: enabled,
  });
  const filter = useExportFilter({
    filter: filterSupport,
    customFields: profileFields?.status === 'ready' ? profileFields.fields : NO_CUSTOM_FIELDS,
  });
  const filterExpression = filter.expression;
  const filterReset = filter.reset;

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
      filterReset();
      setAdvancedOpen(false);
      setContextId(null);
      setContextLabel(null);
      setIdScope(null);
      setIdScopeMissing(null);
      setPreviewRows(null);
      setFetched(0);
      setDropped(0);
      setCapped(false);
      setActivePresetId(null);
      setProbe(null);
      setSelectionShortfall(null);
      onError(null);
    },
    [registry, onError, filterReset],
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
        filterReset();
      }
    })();
  }, [descriptor, loadLastUsed, filterReset]);

  const backToPick = useCallback(() => {
    setPhase('pick');
    setSelectedId(null);
    hydratedRef.current = null;
    setPreviewRows(null);
    setActivePresetId(null);
    setProbe(null);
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

  // Every filter edit invalidates the loaded preview and the active preset: the
  // rows on screen and the preset's name no longer describe what Download sends.
  const filterEdited = useCallback(() => {
    setPreviewRows(null);
    setActivePresetId(null);
  }, []);
  const {
    addCondition: addFilterCondition,
    updateCondition: updateFilterCondition,
    removeCondition: removeFilterCondition,
    setJoin: setFilterJoin,
    setRawText: setFilterRawText,
    restoreConditions: restoreFilterConditions,
    setQText: setFilterQText,
    load: loadFilter,
  } = filter;
  const addCondition = useCallback(() => {
    addFilterCondition();
    filterEdited();
  }, [addFilterCondition, filterEdited]);
  const updateCondition = useCallback(
    (id: string, patch: Partial<Omit<FilterCondition, 'id'>>) => {
      updateFilterCondition(id, patch);
      filterEdited();
    },
    [updateFilterCondition, filterEdited],
  );
  const removeCondition = useCallback(
    (id: string) => {
      removeFilterCondition(id);
      filterEdited();
    },
    [removeFilterCondition, filterEdited],
  );
  const setJoin = useCallback(
    (join: FilterJoin) => {
      setFilterJoin(join);
      filterEdited();
    },
    [setFilterJoin, filterEdited],
  );
  const setRawText = useCallback(
    (text: string) => {
      setFilterRawText(text);
      filterEdited();
    },
    [setFilterRawText, filterEdited],
  );
  const restoreConditions = useCallback(() => {
    restoreFilterConditions();
    filterEdited();
  }, [restoreFilterConditions, filterEdited]);
  const setQText = useCallback(
    (text: string) => {
      setFilterQText(text);
      filterEdited();
    },
    [setFilterQText, filterEdited],
  );

  const applyIdScope = useCallback((scope: ExportIdScope | null) => {
    setIdScope(scope);
    setIdScopeMissing(null);
    setPreviewRows(null);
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

  // The endpoint the live probe reads, or `null` when no probe applies:
  // - a snapshot source has no endpoint (guarded on the source, not on
  //   `filter.kind`, so a filtered snapshot descriptor cannot reach the wire);
  // - a from-selection export's only honest figure is its tick count, known
  //   without a request;
  // - an export with no filter is not probed;
  // - a search-to-select export has nothing to read until its scope is chosen;
  // - an unfinished builder row is not sent.
  const probeEndpoint = useMemo(() => {
    if (snapshotSource || !descriptor) return null;
    if (descriptor.context.kind === 'from-selection') return null;
    if (descriptor.filter.kind === 'none') return null;
    if (descriptor.context.kind === 'search-to-select' && !contextId) return null;
    if (filter.firstIssue) return null;
    return buildExportEndpoint(descriptor, {
      contextId: contextId ?? undefined,
      filterText: filterExpression,
    });
  }, [snapshotSource, descriptor, contextId, filter.firstIssue, filterExpression]);

  // Debounced first-page probe. A stale answer is ignored by comparing the
  // endpoint it answered with the endpoint now wanted.
  const wantedEndpointRef = useRef<string | null>(null);
  useEffect(() => {
    wantedEndpointRef.current = probeEndpoint;
    // Never probe from a hidden tab: the count is a live hint nobody can see,
    // and the effect re-fires on a new `api` identity.
    if (!enabled || !descriptor || probeEndpoint === null) return;
    const endpoint = probeEndpoint;
    const timer = setTimeout(async () => {
      let outcome: CountOutcome;
      try {
        outcome = await api.countExportRows(descriptor, endpoint);
      } catch {
        // Redacted: the error can echo the admin's filter (which may carry PII)
        // back from Okta's error body. The entity only — never the error.
        log.warn('Match-count probe failed', { entity: descriptor.id });
        outcome = { kind: 'failed' };
      }
      if (wantedEndpointRef.current === endpoint) setProbe({ endpoint, outcome });
    }, PROBE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, descriptor, probeEndpoint, api]);

  const settled = probe !== null && probe.endpoint === probeEndpoint ? probe.outcome : null;
  const rejection =
    settled?.kind === 'rejected' ? { summary: settled.summary, causes: settled.causes } : null;
  // Only a non-empty filter waits on its probe: an unfiltered list has nothing
  // Okta could reject, so its count is a hint, not a gate.
  const checking = probeEndpoint !== null && settled === null;

  // A snapshot-sourced descriptor's answer must be publishable before either
  // control is offered. `value === null` covers both `reading` and `unavailable`.
  const snapshotState: 'ready' | 'reading' | 'unavailable' =
    snapshotSource === null || (snapshotResult?.resolution.value ?? null) !== null
      ? 'ready'
      : snapshotResult?.resolution.status === 'reading'
        ? 'reading'
        : 'unavailable';
  const block = exportBlockOf({
    hasConnectedTab,
    contextReady: descriptor?.context.kind !== 'search-to-select' || contextId !== null,
    firstIssue: filter.firstIssue,
    filterRejected: rejection !== null,
    filterChecking: checking && filterExpression !== '',
    enabledColumnCount: enabledColumns.length,
    snapshot: snapshotState,
  });

  let count: ExportCountState;
  if (snapshotResult) count = { kind: 'snapshot', count: snapshotResult.rows.length };
  else if (idScope && descriptor?.rowId) {
    const n = idScope.ids.length;
    const noun = descriptor.displayName.toLowerCase();
    count = {
      kind: 'scoped',
      count: n,
      noun: n === 1 ? noun.replace(/s$/, '') : noun,
      from: idScope.from,
    };
  } else if (selectionContext) {
    count = {
      kind: 'cohort',
      count: selectionRefs.length,
      noun:
        selectionRefs.length === 1
          ? selectionContext.label.replace(/s$/, '')
          : selectionContext.label,
    };
  } else if (probeEndpoint === null) count = { kind: 'unprobed' };
  else if (settled === null) count = { kind: 'checking' };
  else if (settled.kind === 'counted') {
    count = { ...settled, raw: filter.handTyped };
  } else count = { kind: 'unread' };

  const applyPreset = useCallback(
    (id: string) => {
      const preset = presets.find((p) => p.id === id);
      if (!preset) return;
      setEnabledColumnIds(new Set(reconcile(preset.enabledColumnIds)));
      // Presets store the expression as text; rows when it parses, Advanced
      // (verbatim, with the reason) when it does not.
      if (loadFilter(preset.filterText ?? '') === 'advanced') setAdvancedOpen(true);
      setPreviewRows(null);
      setActivePresetId(id);
    },
    [presets, reconcile, loadFilter],
  );

  const savePreset = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const preset = await save(trimmed, orderedEnabledIds, filterExpression || undefined);
      if (preset) setActivePresetId(preset.id);
    },
    [save, orderedEnabledIds, filterExpression],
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
        filterText: filterExpression,
      });
      startProgress(`Export: ${target.displayName}`, 'Fetching…', 0, true);
      try {
        const result = await api.fetchExportRows(target, endpoint, (n) => updateProgress(n));
        // An id-scoped export keeps exactly the scoped entities the walk found, and
        // states how many it did not: a group deleted since the list was read is
        // a shortfall to name, never a row to invent.
        const rowId = target.rowId;
        let rows = result.rows;
        if (idScope && rowId) {
          const wanted = new Set(idScope.ids);
          rows = rows.filter((row) => wanted.has(rowId(row)));
          setIdScopeMissing(wanted.size - rows.length);
        }
        setPreviewRows(rows);
        setFetched(result.fetched);
        setDropped(result.dropped);
        setCapped(result.capped);
        return rows;
      } finally {
        completeProgress();
      }
    },
    [
      descriptor,
      snapshotResult,
      basket,
      contextId,
      idScope,
      filterExpression,
      api,
      startProgress,
      updateProgress,
      completeProgress,
    ],
  );

  const [runFailure, setRunFailure] = useState<UseExportTab['runFailure']>(null);

  const loadPreview = useCallback(async () => {
    // The footer disables both verbs while a block applies; this is the same
    // gate for any other caller.
    if (!descriptor || block) return;
    setIsBusy(true);
    onError(null);
    setRunFailure(null);
    try {
      await fetchRows(descriptor);
    } catch (error) {
      onError(toMessage(error));
      setRunFailure({ step: 'preview', failure: readFailureOf(error) });
    } finally {
      setIsBusy(false);
    }
  }, [descriptor, block, fetchRows, onError]);

  const download = useCallback(async () => {
    if (!descriptor || block) return;
    setIsBusy(true);
    onError(null);
    setRunFailure(null);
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
      setRunFailure({ step: 'download', failure: readFailureOf(error) });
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
    block,
    snapshotResult,
    onError,
  ]);

  const retryRun = useCallback(() => {
    if (runFailure?.step === 'preview') void loadPreview();
    else if (runFailure?.step === 'download') void download();
  }, [runFailure, loadPreview, download]);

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

    idScope,
    setIdScope: applyIdScope,
    idScopeMissing,

    filter,
    profileFields,
    rejection,
    advancedOpen,
    setAdvancedOpen,
    addCondition,
    updateCondition,
    removeCondition,
    setJoin,
    setRawText,
    restoreConditions,
    setQText,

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
    runFailure,
    retryRun,
    isBusy,

    block,
    count,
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
