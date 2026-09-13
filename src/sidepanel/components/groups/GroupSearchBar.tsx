/**
 * @module sidepanel/components/groups/GroupSearchBar
 * @description The groups search input row; swaps its bound query by search mode.
 */
import React from 'react';
import { Input, LoadingSpinner } from '../shared';
import Icon from '../shared/Icon';

interface GroupSearchBarProps {
  /** `live` queries Okta directly; `cached` filters the loaded list. */
  searchMode: 'live' | 'cached';
  /** Query bound in live mode. */
  liveSearchQuery: string;
  onLiveSearchQueryChange: (value: string) => void;
  /** Query bound in cached mode. */
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  /** Whether a live search is in flight (shows the trailing spinner). */
  isLiveSearching: boolean;
}

/**
 * The search input row: a thin controlled wrapper over the shared `Input` that
 * swaps placeholder/value/onChange by mode, with a leading search glyph and a
 * trailing spinner while a live search is in flight.
 *
 * The spinner is a positioned sibling rather than `Input`'s `trailing` slot, which
 * would reserve a `pr-12` this field does not want.
 */
const GroupSearchBar: React.FC<GroupSearchBarProps> = ({
  searchMode,
  liveSearchQuery,
  onLiveSearchQueryChange,
  searchQuery,
  onSearchQueryChange,
  isLiveSearching,
}) => (
  <div className="relative flex-1">
    {searchMode === 'live' ? (
      <Input
        type="text"
        placeholder="Search groups by name..."
        value={liveSearchQuery}
        onChange={onLiveSearchQueryChange}
        size="lg"
        icon={<Icon type="search" size="md" />}
      />
    ) : (
      <Input
        type="text"
        placeholder="Search groups..."
        value={searchQuery}
        onChange={onSearchQueryChange}
        size="lg"
        icon={<Icon type="search" size="md" />}
      />
    )}
    {isLiveSearching && (
      <div className="absolute inset-y-0 right-0 pr-4 flex items-center">
        <LoadingSpinner size="md" />
      </div>
    )}
  </div>
);

export default GroupSearchBar;
