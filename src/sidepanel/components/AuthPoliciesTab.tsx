/**
 * @module sidepanel/components/AuthPoliciesTab
 * @description Auth Policies tab shell — a read-only browser for app authentication policies.
 *
 * A thin coordinator: {@link usePoliciesData} owns the `ACCESS_POLICY` list and its
 * cache-first load, this component owns the shell state (search text, the error
 * banner, the one-shot load on arrival) and composes {@link PoliciesListPanel}.
 *
 * **Read-only by design.** This tab renders no activate/deactivate or any other
 * mutation affordance, and the underlying `useOktaApi` policy operations are reads
 * only. Policy names and descriptions are end-user-controlled Okta data, rendered
 * as text through React's escaping.
 *
 * ## Selection
 *
 * The list panel's checkboxes are backed by the panel-wide basket through
 * {@link module:sidepanel/selection/useRungSelection}. Select-all replaces the
 * policy partition with the currently filtered policies and reports a refusal
 * (the basket's cap) through this tab's existing `error` banner. Its two
 * controls live on the list panel's count row, beside the numbers they act on;
 * the action strip carries no selection register because this rung has no
 * selection verb.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from './shared/PageHeader';
import Input from './shared/Input';
import AlertMessage from './shared/AlertMessage';
import PoliciesListPanel from './policies/PoliciesListPanel';
import PoliciesListActionBar from './policies/PoliciesListActionBar';
import Icon from './shared/Icon';
import { useOktaApi } from '../hooks/useOktaApi';
import type { OperationResult } from '../hooks/useOktaApi/types';
import { useOwedLoad } from '../hooks/useOwedLoad';
import { usePoliciesData } from '../hooks/usePoliciesData';
import { useRefreshSubject } from '../hooks/useRefreshSubject';
import { useRungSelection } from '../selection/useRungSelection';
import { filterPolicies } from './policies/policyFilters';
import {
  CustomExpressionSchemaContext,
  type CustomExpressionSchemaSource,
} from './policies/customExpressionSchema';
import { getRelativeTime } from '../../shared/utils/dateFormat';

/**
 * How a policy reads once it is in the basket — the same fallback `PolicyCard`
 * uses, since a picked entry has to stay recognisable after the reader has
 * navigated away from the list that produced it.
 */
const policyName = (policy: { name?: string; id: string }) => policy.name ?? policy.id;

interface AuthPoliciesTabProps {
  /** Chrome tab id of the connected Okta tab; required to fetch policies. */
  targetTabId?: number;
  /** Okta org origin of the connected tab; scopes the cached policy list. */
  oktaOrigin?: string | null;
  /**
   * Whether this is the selected top-level tab. The tab stays mounted while hidden,
   * so the policy auto-load is deferred until it is shown. Defaults to `true`.
   */
  isActive?: boolean;
  /**
   * A single policy to arrive at, deep-linked from elsewhere in the panel. This tab
   * has no detail rung, so arriving at a policy means arriving with the list filtered
   * to it. Applied once, then cleared via {@link onPolicySelected}.
   */
  selectedPolicyId?: string | null;
  /** Invoked once {@link selectedPolicyId} has been applied. */
  onPolicySelected?: () => void;
}

/**
 * Renders the Auth Policies tab: the app authentication policy list with search
 * and lazily expandable per-policy rules.
 */
const AuthPoliciesTab: React.FC<AuthPoliciesTabProps> = ({
  targetTabId,
  oktaOrigin,
  isActive = true,
  selectedPolicyId,
  onPolicySelected,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Single error channel; '' clears it. Stable so useOktaApi keeps its memoized
  // identities (an unstable callback would defeat the facade's memoization).
  const handleError = useCallback((message: string) => setError(message || null), []);

  // Must be stable: useOktaApi memoizes its operations on this callback's identity.
  const handleResult = useCallback(({ message, type }: OperationResult) => {
    if (type === 'error') setError(message || null);
  }, []);

  const api = useOktaApi({ targetTabId: targetTabId ?? null, onResult: handleResult });
  const { policies, readState, isLoading, lastFetchTime, loadPolicies } = usePoliciesData({
    targetTabId,
    oktaOrigin,
    onError: handleError,
  });

  // Load once per connected tab on arrival. Gated on visibility: the tab stays
  // mounted once visited and the auto-load re-arms on every new `targetTabId`, so
  // without the gate switching Okta tabs would re-list policies unseen.
  useOwedLoad(targetTabId ?? null, isActive, () => {
    void loadPolicies(false);
  });

  const filteredPolicies = useMemo(
    () => filterPolicies(policies, searchQuery),
    [policies, searchQuery],
  );

  // Resolution runs against `policies`, the full loaded list, never
  // `filteredPolicies` — a pick must survive a search change.
  const selection = useRungSelection('policy', policies, policyName);
  const { replaceSelection } = selection;

  /*
    Evidence, not arithmetic: the basket spans screens, so a partition the same
    size as the search result is not evidence it holds the same policies. This
    asks the searched list directly.
  */
  const allFilteredSelected =
    filteredPolicies.length > 0 &&
    filteredPolicies.every((policy) => selection.selectedIds.has(policy.id));

  const handleSelectAll = useCallback(() => {
    // The basket refuses an over-cap batch rather than truncating it, so the
    // count can never quietly under-report what was banked.
    const outcome = replaceSelection(filteredPolicies.map((policy) => policy.id));
    if (outcome.refused > 0) {
      setError(
        `Selecting ${outcome.refused} policies would take the selection past its limit, so nothing changed. Narrow the search and try again.`,
      );
    }
  }, [replaceSelection, filteredPolicies]);

  // Arriving at one policy: filter the list down to it, keyed on the policy's name
  // rather than its id so the reader can widen the filter by pressing backspace.
  // Waits for a non-empty list before consuming: a jump into a cold tab arrives
  // before the policies do, and consuming against an empty list drops the request.
  const selectedPolicyHandledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedPolicyId) {
      selectedPolicyHandledRef.current = null;
      return;
    }
    if (selectedPolicyHandledRef.current === selectedPolicyId) return;
    if (policies.length === 0) return;
    selectedPolicyHandledRef.current = selectedPolicyId;
    const match = policies.find((policy) => policy.id === selectedPolicyId);
    // An unmatched id leaves the list as it is rather than filtering it to empty:
    // showing nothing is a claim this tab cannot support.
    if (match?.name) setSearchQuery(match.name);
    onPolicySelected?.();
  }, [selectedPolicyId, policies, onPolicySelected]);

  const hasPolicies = policies.length > 0;
  const lastUpdatedLabel = lastFetchTime ? getRelativeTime(lastFetchTime) : null;

  // Stable handlers so the memoized `PoliciesListPanel` below is not re-rendered by
  // a fresh arrow on every keystroke in the search box.
  const handleLoad = useCallback(() => void loadPolicies(true), [loadPolicies]);

  // The rung's answer to the app-level refresh control: it means "again" in every
  // state, and the empty state below keeps its own initial-load prompt. Gated on
  // `isActive` like every other fetch here.
  useRefreshSubject('the auth policies list', handleLoad, isActive);

  // The profile schema a rule's custom expression reads by (`x.contains(y)` is
  // text or list by the attribute's type) — fetched only once one is on screen.
  const expressionSchema = useMemo<CustomExpressionSchemaSource>(
    () => ({ getUserProfileSchema: api.getUserProfileSchema, oktaOrigin, isActive }),
    [api.getUserProfileSchema, oktaOrigin, isActive],
  );

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      <PageHeader
        title="Auth Policies"
        subtitle="Browse the app authentication (sign-on) policies that govern how users authenticate into apps"
        tabId="policies"
        isActive={isActive}
      />

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        {error && (
          <AlertMessage
            message={{ text: error, type: 'danger' }}
            onDismiss={() => setError(null)}
          />
        )}

        {hasPolicies && (
          <div className="space-y-(--sp-toolbar)">
            {/* The rung's strip: no page verbs (this tab is read-only — see the
                strip's own enumeration) and no selection register, so the
                search is all it carries. The selection furniture stands on the
                list panel's count row, beside the numbers it acts on. */}
            <PoliciesListActionBar
              search={
                <Input
                  value={searchQuery}
                  onChange={setSearchQuery}
                  type="search"
                  icon={<Icon type="search" size="md" />}
                  ariaLabel="Search auth policies"
                  placeholder="Search policies by name or description…"
                />
              }
            />
            {lastUpdatedLabel && (
              <p className="text-xs text-neutral-600">Last updated {lastUpdatedLabel}</p>
            )}
          </div>
        )}

        <CustomExpressionSchemaContext.Provider value={expressionSchema}>
          <PoliciesListPanel
            isLoading={isLoading}
            policies={filteredPolicies}
            totalCount={policies.length}
            hasPolicies={hasPolicies}
            readState={readState}
            onLoad={handleLoad}
            loadRules={api.getPolicyRules}
            selectedIds={selection.selectedIds}
            onToggleSelect={selection.toggleSelect}
            allFilteredSelected={allFilteredSelected}
            onSelectAll={handleSelectAll}
            onDeselectAll={selection.deselectAll}
          />
        </CustomExpressionSchemaContext.Provider>
      </div>
    </div>
  );
};

export default AuthPoliciesTab;
