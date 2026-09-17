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
 * The rung's count line sits above the rows. The selection controls it used to
 * share that line with now live in `PoliciesListActionBar`, above the whole
 * rung, leaving the line saying the numbers nothing else states.
 */
import React, { memo } from 'react';
import { useStaggerReveal } from '../../hooks/useStaggerReveal';
import PolicyCard from './PolicyCard';
import ScrollableList from '../shared/ScrollableList';
import EmptyState from '../shared/EmptyState';
import Skeleton from '../shared/Skeleton';
import ListCountLine from '../shared/ListCountLine';
import type { OktaPolicyListItem, OktaPolicyRule } from '../../../shared/schemas/okta';
import type { PolicyReadState } from '../../hooks/usePoliciesData';

interface PoliciesListPanelProps {
  /** Whether a policy load is in flight. */
  isLoading: boolean;
  /** Policies after the search filter — what actually renders. */
  policies: OktaPolicyListItem[];
  /**
   * How many policies are loaded before the search filter — the denominator in
   * *Showing 4 of 11*. The listing is walked to exhaustion, so this is a real
   * total rather than a page size.
   */
  totalCount: number;
  /** Whether any policies are loaded at all (drives which empty state shows). */
  hasPolicies: boolean;
  /**
   * Which of three things an empty list means. Required, because the three read
   * as three different sentences and there is no safe default: guessing would put
   * the app back to offering the reader a choice of two.
   */
  readState: PolicyReadState;
  /** Load the policy list (the empty state's action). */
  onLoad: () => void;
  /** Fetches a policy's rules for the expanded card. */
  loadRules: (policyId: string) => Promise<OktaPolicyRule[]>;
  /** Every basket id of kind `'policy'` — including ones ticked elsewhere. */
  selectedIds: Set<string>;
  /** Tick or untick one card's policy. */
  onToggleSelect: (policyId: string) => void;
}

/**
 * The empty state, which says which of three things happened.
 *
 * It used to read *"No app authentication policies found — or your admin role
 * can't read policies"*, handing the reader a disjunction the app was in a
 * position to settle: Okta answers a forbidden read with a 403, and that status
 * now travels to here as {@link PolicyReadState} rather than being flattened into
 * an empty array (`docs/claims.md`).
 *
 * The refusal keeps an action, because a role can be widened and re-checking is
 * the only way to find out; it is labelled for what it does here rather than
 * promising the retry will work.
 */
const noPoliciesState = (readState: PolicyReadState, onLoad: () => void) => {
  if (readState === 'forbidden') {
    return (
      <EmptyState
        icon="shield"
        title="Policies are not readable by this admin role"
        description="Okta refused the read. An admin role with policy read access can list app authentication policies; this one cannot, so the panel has nothing to show."
        actions={[{ label: 'Check again', onClick: onLoad, variant: 'secondary' }]}
      />
    );
  }

  if (readState === 'listed') {
    return (
      <EmptyState
        icon="shield"
        title="No app authentication policies"
        description="Okta reports this org has no app authentication policies."
        actions={[{ label: 'Reload policies', onClick: onLoad, variant: 'primary' }]}
      />
    );
  }

  // `unread`: nothing has been established yet, so nothing is claimed about the org.
  return (
    <EmptyState
      icon="shield"
      title="App authentication policies not loaded"
      description="Nothing has been read from Okta yet."
      actions={[{ label: 'Load policies', onClick: onLoad, variant: 'primary' }]}
    />
  );
};

/**
 * Renders the loading / empty / populated states of the auth policies list.
 *
 * `memo`ised on the default shallow compare — without it every keystroke in the
 * tab's search box re-renders the whole card list.
 */
const PoliciesListPanel: React.FC<PoliciesListPanelProps> = memo(function PoliciesListPanel({
  isLoading,
  policies,
  totalCount,
  hasPolicies,
  readState,
  onLoad,
  loadRules,
  selectedIds,
  onToggleSelect,
}) {
  const setStaggerRef = useStaggerReveal();
  const selectedHere = selectedIds.size;

  return (
    <div className="min-h-[400px]">
      {policies.length > 0 && (
        /* The rung's one statement of both counts. The strip above states
           neither, so the two can never disagree. */
        <ListCountLine
          shown={policies.length}
          of={totalCount}
          selected={selectedHere}
          className="mb-(--sp-toolbar)"
          testId="policies-count-line"
        />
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
            noPoliciesState(readState, onLoad)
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
