/**
 * @module sidepanel/components/export/ExportTab
 * @description The Export tab: a descriptor-driven hub for downloading Okta reports.
 *
 * Builds the {@link ExportApiDeps} from `useOktaApi`, assembles the descriptor
 * registry, and drives the flow through {@link useExportTab}. A `pick` phase
 * lists exportable entities; a `configure` phase composes the context picker,
 * filter box, column picker, preset controls, actions, and preview table. No
 * entity-specific code lives here, so a new descriptor needs no tab change.
 *
 * A snapshot-sourced descriptor joins its rows out of the collections the shell
 * already mounts, so the tab projects `useOrgEntityIndex`'s handles onto the
 * narrow {@link module:sidepanel/export/snapshot.OrgSnapshotView}. That
 * projection carries no `sync`, so nothing here can fetch from the snapshot.
 *
 * A `from-selection` descriptor reaches the hub only while its partition of the
 * selection basket is non-empty, so there is no picker and no filter box for one
 * — just the cohort it will read, stated before a request is spent, and the
 * shortfall stated after, when a ticked entity could not be read.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader, AlertMessage, Button } from '../shared';
import { useOktaApi } from '../../hooks/useOktaApi';
import type { OperationResult } from '../../hooks/useOktaApi/types';
import { useExportTab } from '../../hooks/useExportTab';
import { useOrgEntityIndex } from '../../contexts/OrgEntityIndexContext';
import { buildRegistry } from '../../export/registry';
import type { OrgSnapshotView } from '../../export/snapshot';
import type { ExportApiDeps } from '../../export/types.deps';
import EntityPicker from './EntityPicker';
import ExportContextBar from './ExportContextBar';
import ExportFilterBox from './ExportFilterBox';
import ColumnPicker from './ColumnPicker';
import PresetControls from './PresetControls';
import ExportPreviewTable from './ExportPreviewTable';

/**
 * A one-shot request to open the Export tab pre-scoped to a descriptor, and
 * optionally to a context entity (e.g. Overview's "Export Members").
 *
 * Context is optional because a whole-org descriptor has none; absent context
 * selects the descriptor and clears the context.
 */
export interface ExportRequest {
  /** Descriptor id to select (e.g. `'group-memberships'`). */
  descriptorId: string;
  /** The context entity's Okta id (e.g. the group id). Omitted for whole-org descriptors. */
  contextId?: string;
  /** The context entity's display label (folded into the export filename). */
  contextLabel?: string;
}

/** Props for {@link ExportTab}. */
interface ExportTabProps {
  /** Chrome tab id of the connected Okta tab; export/preview are disabled when absent. */
  targetTabId?: number;
  /** Okta org origin used to build per-row deep links in the preview. */
  oktaOrigin?: string;
  /** One-shot request to open pre-scoped to a descriptor + context; cleared once consumed. */
  exportRequest?: ExportRequest | null;
  /** Invoked once {@link ExportTabProps.exportRequest} has been applied. */
  onExportRequestConsumed?: () => void;
  /**
   * Whether this is the selected top-level tab. The tab stays mounted while
   * hidden (a half-configured export survives leaving it), so the live
   * match-count probe is suspended until it is shown again. Defaults to `true`.
   */
  isActive?: boolean;
}

/**
 * The plural noun a tick count reads with.
 *
 * A descriptor's `label` is plural (`'users'`), which misreads at one. Nothing
 * here is inferred: the count is exact and only the noun agrees with it.
 *
 * @param count - How many entities are ticked.
 * @param label - The descriptor's plural noun.
 */
function tickedNoun(count: number, label: string): string {
  return count === 1 ? label.replace(/s$/, '') : label;
}

/** Renders the Export tab and orchestrates the descriptor-driven export flow. */
const ExportTab: React.FC<ExportTabProps> = ({
  targetTabId,
  oktaOrigin,
  exportRequest,
  onExportRequestConsumed,
  isActive = true,
}) => {
  const [error, setError] = useState<string | null>(null);

  // Must be stable: useOktaApi memoizes its operations on this callback's identity.
  const handleResult = useCallback(({ message, type }: OperationResult) => {
    if (type === 'error') setError(message);
  }, []);

  const api = useOktaApi({ targetTabId: targetTabId ?? null, onResult: handleResult });

  const deps: ExportApiDeps = useMemo(
    () => ({
      searchGroups: async (query: string) => {
        const groups = await api.searchGroups(query);
        return groups.map((group) => ({
          id: group.id,
          label: group.name,
          sublabel: group.type,
        }));
      },
      searchApps: async (query: string) => {
        const apps = await api.searchApps(query);
        return apps.map((app) => ({
          id: app.id,
          label: app.label,
          sublabel: app.status,
        }));
      },
    }),
    [api],
  );

  const registry = useMemo(() => buildRegistry(deps), [deps]);

  // Narrowed on purpose: `OrgSnapshotView` has no `sync`, so a report descriptor
  // cannot fetch to repair an unread collection — it reports it as unread.
  const index = useOrgEntityIndex();
  const snapshot = useMemo<OrgSnapshotView>(
    () => ({
      groups: index.groups,
      rules: index.rules,
      apps: index.apps,
      appGroups: index.appGroups,
    }),
    [index.groups, index.rules, index.apps, index.appGroups],
  );

  const tab = useExportTab({
    api,
    registry,
    deps,
    snapshot,
    oktaOrigin,
    hasConnectedTab: targetTabId != null,
    onError: setError,
    enabled: isActive,
  });

  const { descriptor, selectEntity, setContext } = tab;

  // Fulfil a one-shot deep-link (e.g. Overview's "Export Members"): select the
  // requested descriptor and seed its context so the tab opens pre-scoped.
  const handledExportRef = useRef<string | null>(null);
  useEffect(() => {
    if (!exportRequest) {
      handledExportRef.current = null;
      return;
    }
    const key = `${exportRequest.descriptorId}:${exportRequest.contextId ?? ''}`;
    if (handledExportRef.current === key) return;
    handledExportRef.current = key;
    selectEntity(exportRequest.descriptorId);
    setContext(
      exportRequest.contextId
        ? {
            id: exportRequest.contextId,
            label: exportRequest.contextLabel ?? exportRequest.contextId,
          }
        : null,
    );
    onExportRequestConsumed?.();
  }, [exportRequest, selectEntity, setContext, onExportRequestConsumed]);

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      <PageHeader
        title="Export"
        subtitle="Download reports across your org"
        tabId="export"
        isActive={isActive}
      />

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        {!tab.hasConnectedTab && (
          <AlertMessage message={{ type: 'danger', text: 'Connect an Okta tab to export.' }} />
        )}

        {error && (
          <AlertMessage
            message={{ type: 'danger', text: error }}
            onDismiss={() => setError(null)}
          />
        )}

        {tab.phase === 'pick' || !descriptor ? (
          <EntityPicker descriptors={tab.descriptors} onSelect={tab.selectEntity} />
        ) : (
          <div className="space-y-(--sp-rung)">
            <Button variant="secondary" size="sm" icon="minus" onClick={tab.backToPick}>
              All exports
            </Button>

            <div>
              <h2 className="text-lg font-semibold text-neutral-900">{descriptor.displayName}</h2>
              <p className="mt-0.5 text-sm text-neutral-600">{descriptor.description}</p>
            </div>

            {/* The cohort, stated before a single request: a from-selection
                export reads exactly the ticked entities, so its size is known
                up front and needs no probe. */}
            {tab.selectionCount !== null && tab.selectionLabel !== null && (
              <p className="text-sm text-neutral-700">
                {`This export is exactly the ${tab.selectionCount} ${tickedNoun(
                  tab.selectionCount,
                  tab.selectionLabel,
                )} ticked in the selection basket.`}
              </p>
            )}

            {/* The shortfall, stated with its real count. It does not block the
                download — the rows that were read are rows the reader ticked —
                and the filename carries the same shortfall, so the file is
                identifiable before it is opened. */}
            {tab.selectionShortfall && tab.selectionLabel !== null && (
              <AlertMessage
                message={{
                  type: 'warning',
                  text: `${tab.selectionShortfall.missing} of the ${tab.selectionShortfall.requested} ticked ${tickedNoun(
                    tab.selectionShortfall.requested,
                    tab.selectionLabel,
                  )} could not be read from Okta and are not in this file. Its name records the shortfall.`,
                }}
              />
            )}

            {descriptor.context.kind === 'search-to-select' && (
              <ExportContextBar
                key={descriptor.id}
                label={descriptor.context.label}
                placeholder={descriptor.context.placeholder}
                search={tab.contextSearch}
                onSelect={tab.setContext}
                initialSelected={
                  tab.contextId
                    ? { id: tab.contextId, label: tab.contextLabel ?? tab.contextId }
                    : null
                }
              />
            )}

            {descriptor.filter.kind !== 'none' && (
              <ExportFilterBox
                value={tab.filterText}
                onChange={tab.setFilterText}
                help={descriptor.filter.help}
                placeholder={descriptor.filter.placeholder}
                matchCount={tab.matchCount}
                matchCountLoading={tab.matchCountLoading}
                disabled={descriptor.context.kind === 'search-to-select' && tab.contextId === null}
              />
            )}

            <ColumnPicker
              catalog={descriptor.columnCatalog}
              enabled={tab.enabledColumnIds}
              onToggle={tab.toggleColumn}
            />

            <PresetControls
              presets={tab.presets}
              activePresetId={tab.activePresetId}
              onApply={tab.applyPreset}
              onSave={tab.savePreset}
              onDelete={tab.deletePreset}
              canSave={tab.enabledCount > 0}
            />

            {/* A report whose collections cannot support an answer has no
                export — the controls are omitted, not disabled, and the note
                says which read is missing. */}
            {tab.snapshotStatus === 'unavailable' ? (
              <AlertMessage message={{ type: 'info', text: tab.snapshotNote ?? '' }} />
            ) : (
              <div className="space-y-2">
                {tab.snapshotStatus === 'partial' && tab.snapshotNote && (
                  <AlertMessage message={{ type: 'warning', text: tab.snapshotNote }} />
                )}
                <div className="flex items-center gap-3">
                  <Button
                    variant="secondary"
                    onClick={tab.loadPreview}
                    disabled={!tab.canExport}
                    loading={tab.isBusy}
                  >
                    Preview
                  </Button>
                  <Button
                    variant="primary"
                    icon="download"
                    onClick={tab.download}
                    disabled={!tab.canExport}
                    loading={tab.isBusy}
                  >
                    Download CSV
                  </Button>
                </div>
              </div>
            )}

            {tab.previewRows !== null && (
              <ExportPreviewTable
                columns={tab.enabledColumns}
                rows={tab.previewRows}
                fetched={tab.fetched}
                dropped={tab.dropped}
                capped={tab.capped}
                linkify={descriptor.linkify}
                oktaOrigin={oktaOrigin}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ExportTab;
