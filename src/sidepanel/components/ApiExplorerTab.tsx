/**
 * @module sidepanel/components/ApiExplorerTab
 * @description API Explorer tab: fire a read-only GET request and inspect the response.
 *
 * GET-only: it reuses `makeApiRequest` exactly as every other feature does (same
 * same-origin-path guard, same method allow-list, same scheduler), with no new
 * message action and no write surface. The response viewer defaults to the
 * values-free Shape view; Redacted and Raw are one click away.
 *
 * The path field is a combobox over the endpoint and parameter catalog
 * (`apiCatalog/`), so the tab stops assuming its reader has ~60 paths and a
 * parameter vocabulary memorised. It suggests; it never sends anything on its own.
 */
import React from 'react';
import { AlertMessage, Badge, Button, EmptyState, JsonViewer, PageHeader, Tabs } from './shared';
import { FEATURE_FLAGS } from '../featureFlags';
import { useApiExplorer } from '../hooks/useApiExplorer';
import PathCombobox from './explorer/PathCombobox';
import SamlTracer from './explorer/SamlTracer';
import { useHoleCandidates, type TabEntity } from '../hooks/useHoleCandidates';
import type { Suggestion } from '../apiCatalog/suggest';

/** Props for {@link ApiExplorerTab}. */
export interface ApiExplorerTabProps {
  /** Chrome tab id of the connected Okta tab; sending is disabled when null. */
  targetTabId: number | null;
  /** Okta org origin, used to redact it out of embedded response URLs. */
  oktaOrigin?: string;
  /**
   * Whether this is the visible tab. Tabs stay mounted, so a hidden Explorer must
   * not search for path suggestions nobody is looking at
   * (`docs/state-management.md`).
   */
  isActive?: boolean;
  /**
   * The entity the connected Okta tab is showing, when it is showing one. The
   * cheapest answer to a `{groupId}` hole is the group already on screen, and
   * this is how it gets here — detected once in `App`, not re-detected here.
   */
  tabEntity?: TabEntity | null;
}

const statusVariant = (
  status: number | undefined,
): 'success' | 'warning' | 'danger' | 'neutral' => {
  if (status === undefined) return 'neutral';
  if (status >= 200 && status < 300) return 'success';
  if (status >= 400 && status < 500) return 'warning';
  if (status >= 500) return 'danger';
  return 'neutral';
};

/**
 * Renders the API Explorer: a locked-to-GET request bar and a response viewer
 * that switches between a values-free Shape outline, a redacted value tree, and
 * the raw response.
 */
const ApiExplorerTab: React.FC<ApiExplorerTabProps> = ({
  targetTabId,
  oktaOrigin,
  isActive = true,
  tabEntity,
}) => {
  const { path, setPath, send, isLoading, error, clearError, result } = useApiExplorer({
    targetTabId,
    oktaOrigin,
  });

  // Which sub-tab is showing. Two different questions about the same org: what an
  // endpoint returns, and what an assertion claims.
  const [pane, setPane] = React.useState<'request' | 'saml'>('request');

  // Which hole the caret is in, reported by the field. Held here because finding
  // ids for it needs the org snapshot and the API, and the field knows about
  // neither.
  const [hole, setHole] = React.useState<Suggestion['hole'] | null>(null);
  const { candidates } = useHoleCandidates({
    kind: hole?.kind ?? null,
    query: hole?.query ?? '',
    tabEntity,
    targetTabId,
    oktaOrigin,
    enabled: isActive,
  });

  const canSend = Boolean(targetTabId) && path.trim().length > 0 && !isLoading;

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      <PageHeader
        title="API Explorer"
        subtitle="Fire a read-only GET request and inspect the response"
        tabId="explorer"
        isActive={isActive}
      />

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        {FEATURE_FLAGS.samlTracer && (
          <Tabs
            ariaLabel="Explorer panes"
            activeKey={pane}
            onChange={(key) => setPane(key as 'request' | 'saml')}
            tabs={[
              { key: 'request', label: 'Request' },
              { key: 'saml', label: 'SAML' },
            ]}
          />
        )}

        {FEATURE_FLAGS.samlTracer && pane === 'saml' && (
          <SamlTracer isActive={isActive} targetTabId={targetTabId} oktaOrigin={oktaOrigin} />
        )}

        <div className={pane === 'request' ? 'space-y-(--sp-rung)' : 'hidden'}>
          <div className="flex items-center gap-2">
            <Badge variant="neutral" solid title="Read-only for now — writes are a future feature">
              GET
            </Badge>
            <PathCombobox
              value={path}
              onChange={setPath}
              onSend={send}
              canSend={canSend}
              placeholder="/api/v1/apps?expand=user/{userId}"
              candidates={candidates}
              onHoleChange={setHole}
            />
            <Button variant="primary" onClick={send} disabled={!canSend} loading={isLoading}>
              Send
            </Button>
          </div>

          {error && (
            <AlertMessage message={{ text: error, type: 'danger' }} onDismiss={clearError} />
          )}

          {result && (
            <div className="flex items-center gap-2">
              <Badge variant={statusVariant(result.status)} testId="explorer-status-badge">
                {result.status ?? 'unknown'}
              </Badge>
            </div>
          )}

          {result ? (
            <JsonViewer
              raw={result.raw}
              redacted={result.redacted}
              redactedCount={result.redactedCount}
              shape={result.shape}
            />
          ) : (
            !error && (
              <EmptyState
                icon="search"
                title="No request sent yet"
                description="Type a same-origin Okta API path (e.g. /api/v1/apps?expand=user/{userId}) and press Send."
              />
            )
          )}
        </div>
      </div>
    </div>
  );
};

export default ApiExplorerTab;
