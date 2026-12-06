/**
 * @module sidepanel/components/users/UsersSearchRung
 * @description The Users tab's root rung: the search strip, the search's own failure
 * banners, and the results. It is hidden, never unmounted, while another rung is on screen.
 *
 * @remarks
 * - Split out of `UsersTab` so the tab stays composition only.
 * - It owns no state. The search lives in `useUsersTabState`, and this renders the slice of
 *   it that the search rung reads.
 *
 * @see docs/page-shell.md
 */
import React from 'react';
import { AlertMessage, ReadFailureAlert } from '../shared';
import UserSearchPanel from './UserSearchPanel';
import type { UseUsersTabStateReturn } from '../../hooks/useUsersTabState';

/** The slice of the tab's state the search rung reads. */
type UsersSearchState = Pick<
  UseUsersTabStateReturn,
  | 'searchQuery'
  | 'setSearchQuery'
  | 'clearSearch'
  | 'isSearching'
  | 'searchResults'
  | 'resultsTruncated'
  | 'selectUser'
  | 'selectedUser'
  | 'error'
  | 'searchFailure'
  | 'retrySearch'
  | 'dismissError'
>;

/** Props for {@link UsersSearchRung}. */
export interface UsersSearchRungProps {
  /** Whether the search is the rung on screen (the stack is at its root). */
  onScreen: boolean;
  /** The tab's search state, from `useUsersTabState`. */
  search: UsersSearchState;
  /** Push the org-wide report of who was refused or locked out today: the strip's verb. */
  onOpenReport: () => void;
}

/** The Users tab's search rung. */
const UsersSearchRung: React.FC<UsersSearchRungProps> = ({ onScreen, search, onOpenReport }) => (
  // Hidden, never unmounted: the search box, the selected user's profile card and its
  // per-section expansion live in this subtree, as does the Compare button focus is
  // restored to on pop. The class is swapped wholesale because the layout classes would
  // otherwise out-specify the `hidden` display rule. The strip `UserSearchPanel` renders
  // first is a direct child of this box, which is what lets it dock.
  <div className={onScreen ? 'space-y-(--sp-rung)' : 'hidden'}>
    <UserSearchPanel
      searchQuery={search.searchQuery}
      onSearchQueryChange={search.setSearchQuery}
      onClearSearch={search.clearSearch}
      isSearching={search.isSearching}
      searchResults={search.searchResults}
      resultsTruncated={search.resultsTruncated}
      onSelectUser={search.selectUser}
      hasSelectedUser={Boolean(search.selectedUser)}
      hasError={Boolean(search.error)}
      onOpenReport={onOpenReport}
      alerts={
        /* Search / load failures only; the tab's result banner sits outside the rungs. */
        search.searchFailure && search.searchFailure.code !== 'no-tab' ? (
          // A failed search states its reason code, never the message that came with
          // it, which can be Okta's own text.
          <ReadFailureAlert
            subject="The user search did not finish."
            failure={search.searchFailure}
            onRetry={search.retrySearch}
            onDismiss={search.dismissError}
            className="animate-rise-in"
          />
        ) : search.error ? (
          <AlertMessage
            message={{ text: search.error, type: 'danger' }}
            onDismiss={search.dismissError}
            className="animate-rise-in"
          />
        ) : undefined
      }
    />
  </div>
);

export default UsersSearchRung;
