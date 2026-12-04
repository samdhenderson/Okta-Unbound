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
 * and the results.
 *
 * The search box is the `subRow` of the rung's strip, {@link UsersListActionBar}, as
 * on every other list rung. The fragment is load-bearing: it makes the strip a
 * **direct child** of the rung's container, and a `sticky` element only travels
 * within its own parent's box, so any wrapper here would stop the strip docking.
 *
 * It owns this rung's tie to the selection basket
 * ({@link module:sidepanel/selection/useRungSelection}) rather than taking it
 * from `UsersTab`: the basket is a panel-wide module store, not tab state, and
 * `members/MemberExplorer` ties to it the same way. Two consequences the wiring
 * depends on: nothing here re-scopes the basket to `searchResults` or clears it
 * on a new query, because a cohort is assembled across searches; and the readout
 * counts the basket's user partition, not the ticked rows on screen, because
 * most of a growing cohort is off-screen.
 */
import React from 'react';
import { EmptyState } from '../shared';
import UserSearchBar from './UserSearchBar';
import UsersListActionBar from './UsersListActionBar';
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
  /**
   * Whether Okta held matches back from `searchResults`. Forwarded to the results
   * list, which needs it to keep from publishing one capped page as a total.
   */
  resultsTruncated: boolean;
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
  /**
   * Push the org-wide report of who was refused or locked out today. Forwarded to
   * the strip; omitted, the strip declares no verb.
   */
  onOpenReport?: () => void;
}

/**
 * The Users tab's search surface: the rung's strip with the search box in it, the
 * search results and the pre-search empty state. The offer to load the user the
 * admin console has open belongs to the masthead's handoff affordance, not to this
 * panel.
 */
const UserSearchPanel: React.FC<UserSearchPanelProps> = ({
  searchQuery,
  onSearchQueryChange,
  onClearSearch,
  isSearching,
  searchResults,
  resultsTruncated,
  onSelectUser,
  hasSelectedUser,
  hasError,
  alerts,
  onOpenReport,
}) => {
  // `userDisplayName` is a module-level import, not a closure, so the hook
  // memoises against a stable reference and does not rebuild on every keystroke.
  const selection = useRungSelection('user', searchResults, userDisplayName);
  const selectedCount = selection.selectedIds.size;

  return (
    <>
      <UsersListActionBar
        search={
          <UserSearchBar
            searchQuery={searchQuery}
            onSearchChange={onSearchQueryChange}
            onClear={onClearSearch}
            isSearching={isSearching}
            showClearButton={Boolean(searchQuery || hasSelectedUser)}
          />
        }
        onOpenReport={onOpenReport}
      />

      {alerts}

      {/* UserSearchResults self-hides when empty; the caller gates on selection. */}
      {!hasSelectedUser && (
        <div className="space-y-(--sp-field)">
          {/*
            Outside the results block, which renders nothing when a query matches
            no one — the moment a reader most needs telling their picks are held.
            Absent at zero, never `0 selected`.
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
            truncated={resultsTruncated}
            onSelectUser={onSelectUser}
            selectedIds={selection.selectedIds}
            onToggleSelect={selection.toggleSelect}
          />
        </div>
      )}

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
