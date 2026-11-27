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
 * The rung's count row sits above the rows: {@link ListCountRow} states both
 * numbers once and carries *Select all* / *Deselect all* trailing on the same
 * line. The controls sit here rather than in the strip's selection register so
 * that each one stands beside the figure it acts on, which leaves
 * `PoliciesListActionBar` holding only the search.
 */
import React, { memo } from 'react';
import { useStaggerReveal } from '../../hooks/useStaggerReveal';
import PolicyCard from './PolicyCard';
import ScrollableList from '../shared/ScrollableList';
import EmptyState from '../shared/EmptyState';
import Skeleton from '../shared/Skeleton';
import ListCountRow from '../shared/ListCountRow';
import SelectModeScope from '../shared/SelectModeScope';
import { useSelectMode } from '../shared/selectMode';
import type { OktaPolicyListItem } from '../../../shared/schemas/okta';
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
  /** Open a policy's rung, called with its id. */
  onOpen: (policyId: string) => void;
  /** Every basket id of kind `'policy'` — including ones ticked elsewhere. */
  selectedIds: Set<string>;
  /** Tick or untick one card's policy. */
  onToggleSelect: (policyId: string) => void;
  /**
   * Whether every currently searched policy is already picked. Passed rather
   * than derived from the two counts: the basket spans screens, so a partition
   * the same size as the search result is not evidence it holds the same
   * policies.
   */
  allFilteredSelected: boolean;
  /** Whether any searched policy is ticked — what *Deselect shown* would release. */
  anyShownSelected: boolean;
  /** Adds every searched policy to the selection, keeping policies ticked elsewhere. */
  onSelectShown: () => void;
  /** Unticks every searched policy, keeping policies ticked elsewhere. */
  onDeselectShown: () => void;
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
  onOpen,
  selectedIds,
  onToggleSelect,
  allFilteredSelected,
  anyShownSelected,
  onSelectShown,
  onDeselectShown,
}) {
  const setStaggerRef = useStaggerReveal();
  const selectedHere = selectedIds.size;
  const selectMode = useSelectMode();

  return (
    <div className="min-h-[400px]">
      <SelectModeScope mode={selectMode}>
        {policies.length > 0 && (
          /* The rung's one statement of both counts, with the two selection
           controls trailing on the same row. The strip above states neither
           number and holds neither control, so nothing can disagree.

           The two `title` strings are the controls' accessible descriptions and
           are this rung's to write: each names the boundary its control is
           standing on, in this rung's noun, without restating a count the line
           beside it already states. */
          <ListCountRow
            shown={policies.length}
            of={totalCount}
            selected={selectedHere}
            selection={{
              /* The boundary comes from the prop that already holds the set
               comparison, not from two counts: the basket spans screens, so a
               policy partition the same size as the search result is not
               evidence it holds the same policies. `none-selectable` is
               unreachable here — the row only renders over `policies.length > 0`
               — so this rung states the two boundaries it can actually be on. */
              boundary: allFilteredSelected ? 'all-taken' : 'available',
              anyShownSelected,
              onSelectShown,
              onDeselectShown,
              /* The row only renders over rows, so the "nothing matches the
               search" boundary the old register carried cannot be reached from
               here: an empty search result is described by the empty state
               below, not by a dead control above it. */
              selectShownTitle: allFilteredSelected
                ? `All ${policies.length.toLocaleString()} policies matching the current search are already selected`
                : `Add the ${policies.length.toLocaleString()} policies matching the current search to the selection; policies ticked elsewhere stay ticked`,
              deselectShownTitle:
                'Untick the policies matching the current search; policies ticked elsewhere stay ticked',
            }}
            selectMode={selectMode}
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
                  onOpen={onOpen}
                  selected={selectedIds.has(policy.id)}
                  onToggleSelect={onToggleSelect}
                />
              ))}
            </div>
          )}
        </ScrollableList>
      </SelectModeScope>
    </div>
  );
});

export default PoliciesListPanel;
