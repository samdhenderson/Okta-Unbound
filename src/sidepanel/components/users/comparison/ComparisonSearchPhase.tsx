/**
 * @module sidepanel/components/users/comparison/ComparisonSearchPhase
 * @description Phase 1 of the comparison surface: search for and pick the second user.
 *
 * @remarks
 * - The screen is the search box and its results, and nothing else. An intro card would push the
 *   only control below the fold at 360px while restating what the header already says.
 */
import React from 'react';
import Icon from '../../shared/Icon';
import Input from '../../shared/Input';
import LoadingSpinner from '../../shared/LoadingSpinner';
import UserSearchResults from '../UserSearchResults';
import type { OktaUser } from '../../../../shared/types';

/** Props for {@link ComparisonSearchPhase}. */
interface ComparisonSearchPhaseProps {
  /** The context user; excluded from results so users can't compare with themselves. */
  contextUser: OktaUser;
  /** Current search text (controlled). */
  searchQuery: string;
  /** Updates the search text. */
  setSearchQuery: (v: string) => void;
  /** When true, shows the "Searching directory…" indicator. */
  isSearching: boolean;
  /** Raw search results; the context user is filtered out before rendering. */
  searchResults: OktaUser[];
  /**
   * Whether Okta held matches back from `searchResults`. It describes the page the
   * search returned, so filtering the context user out of that page does not
   * change it: there are still more matches behind it either way.
   */
  resultsTruncated: boolean;
  /** Invoked with the chosen user to enter the comparison phase. */
  onSelectUser: (u: OktaUser) => void;
}

/** Phase 1 of the comparison surface: pick a second user to compare against. */
const ComparisonSearchPhase: React.FC<ComparisonSearchPhaseProps> = ({
  contextUser,
  searchQuery,
  setSearchQuery,
  isSearching,
  searchResults,
  resultsTruncated,
  onSelectUser,
}) => {
  const filtered = searchResults.filter((u) => u.id !== contextUser.id);

  return (
    <div className="space-y-(--sp-rung)">
      {/*
        No `autoFocus`: the pushed host mounts this input while the view is
        popped, where autofocusing would steal focus from the tab. Focus into a
        pushed view is `useViewStack`'s job.
      */}
      <Input
        size="lg"
        type="text"
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search users..."
        icon={<Icon type="search" size="sm" />}
      />

      {isSearching && (
        <div className="flex items-center justify-center gap-2 py-4 text-sm text-neutral-500">
          <LoadingSpinner size="sm" />
          Searching directory…
        </div>
      )}

      {/*
        No checkbox column: this phase picks one user to compare against and
        assembles no cohort, so it passes no `onToggleSelect` and the rows draw no
        selection control. The row label says what activating a result
        does *here* — the default names the Users rung's profile drill-in.
      */}
      <UserSearchResults
        results={filtered}
        truncated={resultsTruncated}
        onSelectUser={onSelectUser}
        actionLabel="Compare with this user"
      />
    </div>
  );
};

export default ComparisonSearchPhase;
