/**
 * @module sidepanel/components/users/UserSearchPanel
 * @description The Users tab's "find a user" surface: search box, results, empty state.
 *
 * Every piece of *tab* state (the debounced query, the banner's visibility, the
 * results) is owned by
 * {@link sidepanel/hooks/useUsersTabState.useUsersTabState}; this component only
 * renders it and forwards intent.
 *
 * It renders its parts as siblings of the tab body (a fragment, so the tab's
 * `space-y-6` rhythm is unchanged) and exposes an {@link UserSearchPanelProps.alerts}
 * slot for the tab's merged error / result banners, which sit between the search box
 * and the results exactly as they did before the decomposition.
 *
 * ## The one thing it owns: this rung's tie to the selection basket
 *
 * The checkbox column on the results is backed by
 * {@link module:sidepanel/selection/useRungSelection}, called here rather than
 * threaded down from `UsersTab`, because the basket is **not** tab state: it is a
 * panel-wide module store that outlives this component, every other rung reads
 * the same entries, and routing it through `useUsersTabState` would put a
 * cross-tab store behind one tab's hook. This is the arrangement
 * `members/MemberExplorer` already uses — the component that owns the list owns
 * the tie to the basket.
 *
 * Two consequences the wiring depends on, and neither may be "tidied":
 *
 * - The hook is handed `searchResults`, and **nothing here re-scopes the basket
 *   to them or clears on a new query.** `searchUsers` is one unpaginated `q=`
 *   query capped at twenty rows, so the cohort this surface assembles is built
 *   *across* searches, one person at a time — the next query wiping these rows
 *   must take none of the picks with it.
 * - The readout below therefore counts the **basket's** user partition, not the
 *   ticked rows on screen. Most of a growing cohort is off-screen by
 *   construction; a count of what is visible would fall as the cohort grew.
 */
import React from 'react';
import { EmptyState } from '../shared';
import UserSearchBar from './UserSearchBar';
import UserSearchResults from './UserSearchResults';
import { useRungSelection } from '../../selection/useRungSelection';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import type { OktaUser } from '../../../shared/types';

/** Props for {@link UserSearchPanel}. */
export interface UserSearchPanelProps {
  /** Current search box value. */
  searchQuery: string;
  /** Invoked on every keystroke; the caller's debounce decides when to search. */
  onSearchQueryChange: (query: string) => void;
  /** Clears the search, selection and banners (the search box's clear button). */
  onClearSearch: () => void;
  /** True while a debounced search is in flight (drives the box's spinner). */
  isSearching: boolean;
  /** Latest committed search results; an empty array renders no results block. */
  searchResults: OktaUser[];
  /** Invoked with the chosen user when a result row is clicked. */
  onSelectUser: (user: OktaUser) => void;
  /** Whether a user is selected — hides the results and the empty state. */
  hasSelectedUser: boolean;
  /** Whether the tab is showing an error — suppresses the empty state. */
  hasError: boolean;
  /**
   * The tab's merged error / result banners, rendered between the search box and
   * the results.
   */
  alerts?: React.ReactNode;
}

/**
 * The Users tab's search surface: the search box, the search results and the
 * pre-search empty state.
 *
 * It used to carry a third element — the detected-user banner, a row offering to
 * load whichever user the admin console had open. That offer is now the
 * masthead's handoff affordance, which asks the same question for every
 * detectable kind and spends no row of the tab body to ask it.
 */
const UserSearchPanel: React.FC<UserSearchPanelProps> = ({
  searchQuery,
  onSearchQueryChange,
  onClearSearch,
  isSearching,
  searchResults,
  onSelectUser,
  hasSelectedUser,
  hasError,
  alerts,
}) => {
  /*
    `userDisplayName` is a module-level import rather than a closure, so the hook
    memoises against a stable reference and the selection is not rebuilt on every
    keystroke.
  */
  const selection = useRungSelection('user', searchResults, userDisplayName);
  const selectedCount = selection.selectedIds.size;

  return (
    <>
      {/* Search Section */}
      <div className="space-y-(--sp-rung)">
        <UserSearchBar
          searchQuery={searchQuery}
          onSearchChange={onSearchQueryChange}
          onClear={onClearSearch}
          isSearching={isSearching}
          showClearButton={Boolean(searchQuery || hasSelectedUser)}
        />
      </div>

      {alerts}

      {/* Search Results (the component self-hides when empty; caller gates on selection) */}
      {!hasSelectedUser && (
        <div className="space-y-(--sp-field)">
          {/*
            How large the cohort has grown. It sits here rather than inside the
            results block because the results block renders nothing when a query
            matches no one — and a search that matches no one is exactly when a
            reader most needs to be told the people they already ticked are still
            held.

            Absent at zero, never `0 selected` (`docs/claims.md`): an empty basket
            is an absence, not a figure anybody asked for. The sentence after the
            count is the claim this surface exists to make, stated plainly once
            there is something for it to be true of.
          */}
          {selectedCount > 0 && (
            <p className="text-xs text-neutral-600">
              <span className="font-semibold tabular-nums text-primary-text">
                {selectedCount.toLocaleString()} {selectedCount === 1 ? 'user' : 'users'} selected
              </span>
              {' — they stay selected while you search again.'}
            </p>
          )}
          <UserSearchResults
            results={searchResults}
            onSelectUser={onSelectUser}
            selectedIds={selection.selectedIds}
            onToggleSelect={selection.toggleSelect}
          />
        </div>
      )}

      {/* Empty State - Show only when no search and no user selected */}
      {!isSearching &&
        searchResults.length === 0 &&
        !hasError &&
        !hasSelectedUser &&
        !searchQuery && (
          <EmptyState
            icon="user"
            title="User Membership Tracing"
            description="Search for users to analyze their group memberships and understand why they're in specific groups"
          />
        )}
    </>
  );
};

export default UserSearchPanel;
