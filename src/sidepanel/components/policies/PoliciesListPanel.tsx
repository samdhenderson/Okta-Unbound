/**
 * @module sidepanel/components/policies/PoliciesListPanel
 * @description The Auth Policies tab's list region: loading, empty, and populated states.
 *
 * Wraps a {@link ScrollableList} of {@link PolicyCard}s, staggered in via
 * `.rise-in-stagger`, and picks the right empty state: "nothing loaded" (which
 * also carries the admin-role caveat, since a `403` on the policies endpoint is
 * indistinguishable from an org with no policies) vs. "nothing matches the
 * search". The row shape is known ahead of a load, so the loading state is a
 * {@link Skeleton} rather than the default spinner.
 *
 * A thin Select-all/Deselect-all control line sits above the list, drawn only
 * once there is a list to act on. `onSelectAll` is a request, not a resolved
 * outcome — the tab reports a refusal (the basket's cap) through its own
 * `AlertMessage`.
 */
import React, { memo } from 'react';
import { useStaggerReveal } from '../../hooks/useStaggerReveal';
import PolicyCard from './PolicyCard';
import Button from '../shared/Button';
import ScrollableList from '../shared/ScrollableList';
import EmptyState from '../shared/EmptyState';
import Skeleton from '../shared/Skeleton';
import type { OktaPolicyListItem, OktaPolicyRule } from '../../../shared/schemas/okta';

interface PoliciesListPanelProps {
  /** Whether a policy load is in flight. */
  isLoading: boolean;
  /** Policies after the search filter — what actually renders. */
  policies: OktaPolicyListItem[];
  /** Whether any policies are loaded at all (drives which empty state shows). */
  hasPolicies: boolean;
  /** Load the policy list (the empty state's action). */
  onLoad: () => void;
  /** Fetches a policy's rules for the expanded card. */
  loadRules: (policyId: string) => Promise<OktaPolicyRule[]>;
  /** Every basket id of kind `'policy'` — including ones ticked elsewhere. */
  selectedIds: Set<string>;
  /** Tick or untick one card's policy. */
  onToggleSelect: (policyId: string) => void;
  /**
   * Replaces the policy selection with every currently filtered policy. A
   * request, not a resolved outcome — the tab reports a refusal through its own
   * error banner.
   */
  onSelectAll: () => void;
  /** Empties the policy partition, leaving other kinds' picks alone. */
  onDeselectAll: () => void;
}

/** The empty state shown when no policies came back from Okta (or none were loaded). */
const noPoliciesState = (onLoad: () => void) => (
  <EmptyState
    icon="shield"
    title="No App Authentication Policies"
    description="No app authentication policies found — or your admin role can't read policies."
    actions={[{ label: 'Reload Policies', onClick: onLoad, variant: 'primary' }]}
  />
);

/**
 * Renders the loading / empty / populated states of the auth policies list.
 *
 * `memo`ised on a default shallow prop compare, which holds because the tab passes a
 * `useMemo`d `policies` array, `useCallback`ed `onLoad`, and a `loadRules` taken from
 * the memoized `useOktaApi` facade. Without it every keystroke in the tab's search
 * box re-rendered the whole card list.
 */
const PoliciesListPanel: React.FC<PoliciesListPanelProps> = memo(function PoliciesListPanel({
  isLoading,
  policies,
  hasPolicies,
  onLoad,
  loadRules,
  selectedIds,
  onToggleSelect,
  onSelectAll,
  onDeselectAll,
}) {
  const setStaggerRef = useStaggerReveal();
  const selectedHere = selectedIds.size;
  const allFilteredSelected =
    policies.length > 0 && policies.every((policy) => selectedIds.has(policy.id));

  return (
    <div className="min-h-[400px]">
      {policies.length > 0 && (
        <div className="mb-(--sp-toolbar) flex items-center justify-between gap-3">
          {/* Omitted at zero rather than rendered `0 selected` — an empty
              basket is an absence, not a figure the reader asked for. */}
          {selectedHere > 0 ? (
            <p className="text-xs tabular-nums text-primary-text">
              {selectedHere.toLocaleString()} selected
            </p>
          ) : (
            <span />
          )}
          <div className="flex shrink-0 items-center gap-(--sp-inline)">
            {selectedHere > 0 && (
              <Button
                variant="link"
                size="xs"
                onClick={onDeselectAll}
                title="Clear every selected policy, including any picked on another screen"
              >
                Deselect all
              </Button>
            )}
            <Button
              variant="link"
              size="xs"
              onClick={onSelectAll}
              disabled={allFilteredSelected}
              title={
                allFilteredSelected
                  ? `All ${policies.length.toLocaleString()} policies matching the current search are already selected`
                  : `Replace the policy selection with the ${policies.length.toLocaleString()} policies matching the current search`
              }
            >
              Select all
            </Button>
          </div>
        </div>
      )}
      <ScrollableList
        loading={isLoading}
        loadingMessage="Loading auth policies…"
        skeleton={<Skeleton variant="row" size="lg" count={6} label="Loading auth policies" />}
        fillAvailable={false}
        testId="policies-list"
        emptyState={
          hasPolicies ? (
            <EmptyState
              icon="search"
              title="No Matching Policies"
              description="No auth policies match your search."
            />
          ) : (
            noPoliciesState(onLoad)
          )
        }
      >
        {policies.length > 0 && (
          <div ref={setStaggerRef} className="space-y-(--sp-rung) rise-in-stagger">
            {policies.map((policy) => (
              <PolicyCard
                key={policy.id}
                policy={policy}
                loadRules={loadRules}
                selected={selectedIds.has(policy.id)}
                onToggleSelect={onToggleSelect}
              />
            ))}
          </div>
        )}
      </ScrollableList>
    </div>
  );
});

export default PoliciesListPanel;
