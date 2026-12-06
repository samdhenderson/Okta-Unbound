/**
 * @module sidepanel/components/export/ExportTab
 * @description The Export tab: a descriptor-driven hub for downloading Okta reports.
 *
 * @remarks
 * - Builds the {@link ExportApiDeps} from `useOktaApi`, assembles the descriptor registry,
 *   and drives the flow through {@link useExportTab}. A `pick` phase lists exportable
 *   entities grouped by kind ({@link EntityPicker}); a `configure` phase
 *   ({@link ExportConfigure}) composes the scope, filter builder, columns, presets,
 *   preview, and the sticky footer.
 * - No entity-specific code lives here, so a new descriptor needs no tab change.
 * - A snapshot-sourced descriptor joins its rows out of the collections the shell already
 *   mounts, so the tab projects `useOrgEntityIndex`'s handles onto the narrow
 *   {@link module:sidepanel/export/snapshot.OrgSnapshotView}. That projection carries no
 *   `sync`, so nothing here can fetch from the snapshot.
 * - A `from-selection` descriptor reaches the hub only while its partition of the
 *   selection basket is non-empty, so there is no picker and no filter box for one: just
 *   the cohort it will read, stated before a request is spent, and the shortfall stated
 *   after, when a ticked entity could not be read.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader, AlertMessage, ReadFailureAlert } from '../shared';
import { useOktaApi } from '../../hooks/useOktaApi';
import type { OperationResult } from '../../hooks/useOktaApi/types';
import { useExportTab } from '../../hooks/useExportTab';
import { useOrgEntityIndex } from '../../contexts/OrgEntityIndexContext';
import { buildRegistry } from '../../export/registry';
import type { OrgSnapshotView } from '../../export/snapshot';
import type { ExportApiDeps } from '../../export/types.deps';
import EntityPicker from './EntityPicker';
import ExportConfigure from './ExportConfigure';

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
  /**
   * Scope a whole-org descriptor to exactly these entity ids: the Groups list's
   * *Export list*, which forwards the rows its filters left. Honoured only by a
   * descriptor with `rowId`.
   */
  ids?: string[];
  /** Where {@link ExportRequest.ids} came from, completing "the N groups from …". */
  idsFrom?: string;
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

  const { descriptor, selectEntity, setContext, setIdScope } = tab;

  // Fulfil a one-shot deep-link (e.g. Overview's "Export Members"): select the
  // requested descriptor and seed its context so the tab opens pre-scoped.
  const handledExportRef = useRef<string | null>(null);
  useEffect(() => {
    if (!exportRequest) {
      handledExportRef.current = null;
      return;
    }
    const key = `${exportRequest.descriptorId}:${exportRequest.contextId ?? ''}:${(exportRequest.ids ?? []).join(',')}`;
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
    // After selecting: choosing a descriptor clears any scope.
    if (exportRequest.ids) {
      setIdScope({ ids: exportRequest.ids, from: exportRequest.idsFrom ?? 'the list' });
    }
    onExportRequestConsumed?.();
  }, [exportRequest, selectEntity, setContext, setIdScope, onExportRequestConsumed]);

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      <PageHeader
        title="Export"
        subtitle="Download reports across your org"
        tabId="export"
        isActive={isActive}
      />

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        {tab.runFailure ? (
          <ReadFailureAlert
            subject={
              tab.runFailure.step === 'preview'
                ? 'The preview did not load.'
                : 'The export did not finish.'
            }
            failure={tab.runFailure.failure}
            onRetry={tab.retryRun}
            onDismiss={() => setError(null)}
          />
        ) : (
          // A failed run renders above from its reason code; the message that came
          // with it can be Okta's own text, so it stays unshown.
          error && (
            <AlertMessage
              message={{ type: 'danger', text: error }}
              onDismiss={() => setError(null)}
            />
          )
        )}

        {tab.phase === 'pick' || !descriptor ? (
          <EntityPicker descriptors={tab.descriptors} onSelect={tab.selectEntity} />
        ) : (
          <ExportConfigure tab={tab} oktaOrigin={oktaOrigin} isActive={isActive} />
        )}
      </div>
    </div>
  );
};

export default ExportTab;
