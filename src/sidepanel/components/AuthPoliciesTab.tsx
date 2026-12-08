/**
 * @module sidepanel/components/AuthPoliciesTab
 * @description The Auth Policies tab: a read-only browser for app authentication policies.
 *
 * @remarks
 * - A thin coordinator. {@link usePoliciesData} owns the `ACCESS_POLICY` list and its
 *   cache-first load; this component owns the shell state (search text, the error banner, the
 *   one-shot load on arrival) and composes {@link PoliciesListPanel}.
 * - A row opens the policy's rung ({@link PolicyDetailView}) on a
 *   {@link sidepanel/hooks/useViewStack.useViewStack} stack, as Groups and Rules do. The list
 *   is hidden, never unmounted, so its search and ticks survive the round trip, and the one
 *   `PageHeader` states the policy from {@link policyIdentity}. A deep link pushes the same
 *   rung.
 * - Read-only by design: the tab renders no activate, deactivate or other mutation
 *   affordance, and the underlying `useOktaApi` policy operations are reads only.
 * - Policy names and descriptions are end-user-controlled Okta data, rendered as text through
 *   React's escaping.
 * - The list panel's checkboxes are backed by the panel-wide basket through
 *   {@link module:sidepanel/selection/useRungSelection}. Select-all replaces the policy
 *   partition with the currently filtered policies and reports a refusal (the basket's cap)
 *   through this tab's `error` banner. Its two controls live on the list panel's count row,
 *   and the action strip carries no selection register because this rung has no selection
 *   verb.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PolicyDetailView from './policies/PolicyDetailView';
import { policyIdentity } from './policies/policyIdentity';
import { useViewStack } from '../hooks/useViewStack';
import type { OktaPolicyListItem } from '../../shared/schemas/okta';
import PageHeader from './shared/PageHeader';
import Rung from './shared/Rung';
import Input from './shared/Input';
import AlertMessage from './shared/AlertMessage';
import ReadFailureAlert from './shared/ReadFailureAlert';
import type { ReadFailure } from '../../shared/readFailure';
import PoliciesListPanel from './policies/PoliciesListPanel';
import PoliciesListActionBar from './policies/PoliciesListActionBar';
import Icon from './shared/Icon';
import { useOktaApi } from '../hooks/useOktaApi';
import type { OperationResult } from '../hooks/useOktaApi/types';
import { useOwedLoad } from '../hooks/useOwedLoad';
import { usePoliciesData } from '../hooks/usePoliciesData';
import { useRefreshSubject } from '../hooks/useRefreshSubject';
import { useReloadAfterSignIn } from '../hooks/useReloadAfterSignIn';
import { useRungSelection } from '../selection/useRungSelection';
import { filterPolicies } from './policies/policyFilters';
import {
  CustomExpressionSchemaContext,
  type CustomExpressionSchemaSource,
} from './policies/customExpressionSchema';
import { getRelativeTime } from '../../shared/utils/dateFormat';

/**
 * How a policy reads once it is in the basket: the same fallback `PolicyCard`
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
   * A single policy to arrive at, deep-linked from elsewhere in the panel: its rung
   * is pushed once the list has loaded. Applied once, then cleared via
   * {@link onPolicySelected}.
   */
  selectedPolicyId?: string | null;
  /** Invoked once {@link selectedPolicyId} has been applied. */
  onPolicySelected?: () => void;
}

/** Breadcrumb label for a policy pushed onto the view stack. */
const policyCrumbLabel = (policy: OktaPolicyListItem): string => policyName(policy);

/** Stable breadcrumb key for a policy pushed onto the view stack. */
const policyCrumbKey = (policy: OktaPolicyListItem): string => policy.id;

/**
 * Renders the Auth Policies tab: the app authentication policy list with search,
 * and each policy's rung with its rules.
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
  // Dismissing hides this failure only; the next failed load is a new object and shows.
  const [dismissedFailure, setDismissedFailure] = useState<ReadFailure | null>(null);

  // Must be stable: useOktaApi memoizes its operations on this callback's identity.
  const handleResult = useCallback(({ message, type }: OperationResult) => {
    if (type === 'error') setError(message || null);
  }, []);

  const api = useOktaApi({ targetTabId: targetTabId ?? null, onResult: handleResult });
  const { policies, readState, isLoading, lastFetchTime, loadPolicies, loadFailure } =
    usePoliciesData({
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
  const { selectShown, deselectShown } = selection;

  /*
    Evidence, not arithmetic: the basket spans screens, so a partition the same
    size as the search result is not evidence it holds the same policies. This
    asks the searched list directly.
  */
  const allFilteredSelected =
    filteredPolicies.length > 0 &&
    filteredPolicies.every((policy) => selection.selectedIds.has(policy.id));
  const anyShownSelected = filteredPolicies.some((policy) => selection.selectedIds.has(policy.id));

  const handleSelectShown = useCallback(() => {
    // The basket refuses an over-cap batch rather than truncating it, so the
    // count can never quietly under-report what was banked.
    const outcome = selectShown(filteredPolicies.map((policy) => policy.id));
    if (outcome.refused > 0) {
      setError(
        `Selecting ${outcome.refused} policies would take the selection past its limit, so nothing changed. Narrow the search and try again.`,
      );
    }
  }, [selectShown, filteredPolicies]);

  const handleDeselectShown = useCallback(() => {
    deselectShown(filteredPolicies.map((policy) => policy.id));
  }, [deselectShown, filteredPolicies]);

  const detailViewRef = useRef<HTMLDivElement>(null);
  const nav = useViewStack<OktaPolicyListItem>({
    rootLabel: 'Policies',
    getLabel: policyCrumbLabel,
    getKey: policyCrumbKey,
    viewRef: detailViewRef,
  });
  const { push: pushView, reset: resetView } = nav;
  // Re-resolved against the live list, so a refresh while drilled in updates the rung.
  const pushed = nav.currentEntry;
  const detailPolicy = pushed ? (policies.find((p) => p.id === pushed.id) ?? pushed) : undefined;
  const identity = detailPolicy ? policyIdentity(detailPolicy) : undefined;

  const handleOpen = useCallback(
    (policyId: string) => {
      const policy = policies.find((p) => p.id === policyId);
      if (policy) pushView(policy);
    },
    [policies, pushView],
  );

  // Arriving at one policy: push its rung. Waits for a non-empty list before
  // consuming: a jump into a cold tab arrives before the policies do, and consuming
  // against an empty list drops the request.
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
    // An unmatched id leaves the list as it is: there is no rung to open.
    if (match) {
      resetView();
      pushView(match);
    }
    onPolicySelected?.();
  }, [selectedPolicyId, policies, onPolicySelected, pushView, resetView]);

  const hasPolicies = policies.length > 0;
  const lastUpdatedLabel = lastFetchTime ? getRelativeTime(lastFetchTime) : null;

  // Stable handlers so the memoized `PoliciesListPanel` below is not re-rendered by
  // a fresh arrow on every keystroke in the search box.
  const handleLoad = useCallback(() => void loadPolicies(true), [loadPolicies]);

  // The rung's answer to the app-level refresh control: it means "again" in every
  // state, and the empty state below keeps its own initial-load prompt. Gated on
  // `isActive` like every other fetch here.
  useRefreshSubject('the auth policies list', handleLoad, isActive);
  useReloadAfterSignIn(loadFailure, handleLoad, isActive);

  // The profile schema a rule's custom expression reads by (`x.contains(y)` is
  // text or list by the attribute's type) — fetched only once one is on screen.
  const expressionSchema = useMemo<CustomExpressionSchemaSource>(
    () => ({ getUserProfileSchema: api.getUserProfileSchema, oktaOrigin, isActive }),
    [api.getUserProfileSchema, oktaOrigin, isActive],
  );

  const showLastUpdated = hasPolicies && Boolean(lastUpdatedLabel);
  const showLoadFailure = Boolean(loadFailure && loadFailure !== dismissedFailure);
  const hasToolbarZone = showLastUpdated || showLoadFailure || Boolean(error && !loadFailure);

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      <PageHeader
        title={identity ? identity.name : 'Auth Policies'}
        subtitle={
          identity
            ? undefined
            : 'Browse the app authentication (sign-on) policies that govern how users authenticate into apps'
        }
        onBack={detailPolicy ? nav.pop : undefined}
        sticky={isActive}
        tabId="policies"
        isActive={isActive}
        descriptor={identity}
        trail={detailPolicy ? nav.trail : undefined}
      />

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        <CustomExpressionSchemaContext.Provider value={expressionSchema}>
          {/* Hidden, never unmounted: the search, the ticks and the focus target the
            view stack restores to all live in this subtree. */}
          <Rung
            hidden={!nav.isRoot}
            enter={nav.transition === 'pop' ? 'pop' : null}
            // No page verbs (this tab is read-only — see the strip's own enumeration)
            // and no selection register, so the search is all it carries. The
            // selection furniture stands on the list panel's count row, beside the
            // numbers it acts on.
            strip={
              hasPolicies ? (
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
              ) : null
            }
          >
            {/* The toolbar zone, as on the Apps list: rendered only with something
                in it, so an empty zone adds no gap. */}
            {hasToolbarZone && (
              <div className="space-y-(--sp-toolbar)">
                {showLastUpdated && (
                  <p className="text-xs text-neutral-600">Last updated {lastUpdatedLabel}</p>
                )}
                {loadFailure && showLoadFailure && (
                  <ReadFailureAlert
                    subject="The auth policies did not load."
                    failure={loadFailure}
                    onRetry={handleLoad}
                    onDismiss={() => setDismissedFailure(loadFailure)}
                  />
                )}
                {/* A failed load renders above from its reason code; the message that came
                     with it can be Okta's own text, so it is not shown beside it. */}
                {error && !loadFailure && (
                  <AlertMessage
                    message={{ text: error, type: 'danger' }}
                    onDismiss={() => setError(null)}
                  />
                )}
              </div>
            )}

            <PoliciesListPanel
              isLoading={isLoading}
              policies={filteredPolicies}
              totalCount={policies.length}
              hasPolicies={hasPolicies}
              readState={readState}
              onLoad={handleLoad}
              onOpen={handleOpen}
              selectedIds={selection.selectedIds}
              onToggleSelect={selection.toggleSelect}
              allFilteredSelected={allFilteredSelected}
              anyShownSelected={anyShownSelected}
              onSelectShown={handleSelectShown}
              onDeselectShown={handleDeselectShown}
            />
          </Rung>

          {/* The pushed rung — a sibling of the list, never a replacement for it. */}
          {detailPolicy && (
            <div
              ref={detailViewRef}
              tabIndex={-1}
              className={`focus:outline-none ${
                nav.transition === 'pop' ? 'animate-pop-in' : 'animate-push-in'
              }`}
            >
              <PolicyDetailView
                policy={detailPolicy}
                loadRules={api.getPolicyRules}
                isActive={isActive}
              />
            </div>
          )}
        </CustomExpressionSchemaContext.Provider>
      </div>
    </div>
  );
};

export default AuthPoliciesTab;
