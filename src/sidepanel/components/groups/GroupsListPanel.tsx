/**
 * @module sidepanel/components/groups/GroupsListPanel
 * @description The windowed groups list plus its mode-specific empty states.
 *
 * Renders one {@link GroupListItem} per visible filtered group inside a shared
 * `ScrollableList` in `scrolls={false}` mode, so the rows scroll the panel's one
 * scroller and the strip above can dock. Only the first `visibleCount` rows are
 * mounted, growing via a "Load more" footer and an IntersectionObserver
 * sentinel, so a 5000-group org does not mount 5000 rich rows at once.
 *
 * Rows are keyed by `group.id` inside a `.rise-in-stagger` wrapper, so paging in
 * the next batch only appends nodes — the rows already on screen do not replay
 * their entrance.
 *
 * Above the rows sits the rung's {@link ListCountRow}: the numbers as prose, and
 * `Select all` / `Deselect all` trailing on the same row. Those two controls
 * used to live in the strip's selection register; here they stand beside the
 * figure they act on, and the strip is left holding verbs.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useStaggerReveal } from '../../hooks/useStaggerReveal';
import EmptyState from '../shared/EmptyState';
import ScrollableList from '../shared/ScrollableList';
import Skeleton from '../shared/Skeleton';
import Button from '../shared/Button';
import ListCountRow from '../shared/ListCountRow';
import GroupListItem from './GroupListItem';
import type { GroupSummary } from '../../../shared/types';

interface GroupsListPanelProps {
  /** Whether the initial group load is in progress. */
  loading: boolean;
  /** `live` queries Okta directly; `cached` filters the loaded list. */
  searchMode: 'live' | 'cached';
  /** Current live-search query (drives the live empty-state copy). */
  liveSearchQuery: string;
  /** Whether a live search is in flight (suppresses the "no results" state). */
  isLiveSearching: boolean;
  /** groups.length > 0 — gates the cached-mode empty state. */
  hasGroups: boolean;
  /** Active-filter count — gates the "Clear Filters" empty-state action. */
  activeFilterCount: number;
  /** Groups to render after filtering/sorting. */
  filteredGroups: GroupSummary[];
  /** Ids of the currently selected groups. */
  selectedGroupIds: Set<string>;
  /**
   * How many groups are selected — the `· N selected` half of the line above
   * the list, omitted when zero. Separate from
   * {@link GroupsListPanelProps.selectedGroupIds}, which is what each row checks
   * itself against. This line is the rung's only statement of the count — the
   * strip's verbs deliberately carry none, so the two can never disagree.
   */
  selectedCount: number;
  /** Toggles selection for a group id. */
  onToggleSelect: (groupId: string) => void;
  /**
   * Ticks every group the current filter matches. Wired to the `Select all`
   * control on the count row above the rows — the control sits beside the figure
   * it acts on rather than in the strip's selection register.
   */
  onSelectAll: () => void;
  /** Clears the whole selection, including groups picked on another screen. */
  onDeselectAll: () => void;
  /** Okta origin passed to each row for deep-linking. */
  oktaOrigin?: string;
  /** Switches to cached mode by loading all groups (live empty-state action). */
  onLoadAllGroups: () => void;
  /** Clears all filters (cached empty-state action). */
  onClearFilters: () => void;
  /** Drills into a group's read-only detail view (pushes onto the tab's view stack). */
  onOpenDetail?: (group: GroupSummary) => void;
  /**
   * Runs the (paid) member-source analysis for a group, offered per row while no
   * breakdown is cached. Rows never analyze on their own — see
   * {@link sidepanel/components/groups/GroupListItem}.
   */
  onAnalyzeSource?: (group: GroupSummary) => void;
  /** Group id to highlight (deep-link target from the Rules tab). */
  highlightedGroupId?: string;
  /**
   * Optional ref on the list's box. Not a scroll container, but handed down so a
   * caller can find the rows' box without a query.
   */
  scrollRef?: React.Ref<HTMLDivElement>;
}

/** Number of additional rows revealed per "Load more" (same as MemberList). */
const PAGE = 50;

/**
 * Whether a new filtered list is the old one grown or repainted, so the window
 * may stay where the reader left it.
 *
 * The panel cannot see the search text or sort field, so the change is read off
 * the rows. Kept: every old row is still present and either the list grew (a
 * streamed page, wherever the sort slots its rows) or the order is unchanged (a
 * repaint, e.g. rule counts landing). Reset: a row dropped out (a narrowed
 * search or filter) or the same rows reordered (a sort change).
 */
function keepsWindow(previous: GroupSummary[], next: GroupSummary[]): boolean {
  if (next.length < previous.length) return false;
  const nextIds = new Set(next.map((group) => group.id));
  if (!previous.every((group) => nextIds.has(group.id))) return false;
  if (next.length > previous.length) return true;
  return previous.every((group, index) => group.id === next[index].id);
}

/**
 * The group list plus its two mutually-exclusive empty states.
 *
 * Only the first `visibleCount` rows are mounted, growing by {@link PAGE} via
 * the footer button or the sentinel auto-pager; the window resets when the
 * criteria change, and survives a streamed page growing the list. A deep-linked `highlightedGroupId` outside the
 * window raises `visibleCount` to cover its index, so the parent's
 * scroll-to-row lookup always finds a mounted row.
 */
const GroupsListPanel: React.FC<GroupsListPanelProps> = ({
  loading,
  searchMode,
  liveSearchQuery,
  isLiveSearching,
  hasGroups,
  activeFilterCount,
  filteredGroups,
  selectedGroupIds,
  selectedCount,
  onToggleSelect,
  onSelectAll,
  onDeselectAll,
  oktaOrigin,
  onLoadAllGroups,
  onClearFilters,
  onOpenDetail,
  onAnalyzeSource,
  highlightedGroupId,
  scrollRef,
}) => {
  const setStaggerRef = useStaggerReveal();

  const [visibleCount, setVisibleCount] = useState(PAGE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Reset the visible window when the criteria change, not on every new array:
  // a streamed snapshot page hands down a fresh, longer array under the same
  // criteria, and snapping the window back to 50 there yanks the reader's scroll.
  // Done during render, not in an effect.
  const criteria = `${searchMode}\u0000${activeFilterCount}\u0000${liveSearchQuery}`;
  const [last, setLast] = useState({ groups: filteredGroups, criteria });
  if (filteredGroups !== last.groups || criteria !== last.criteria) {
    setLast({ groups: filteredGroups, criteria });
    if (criteria !== last.criteria || !keepsWindow(last.groups, filteredGroups)) {
      setVisibleCount(PAGE);
    }
  }

  // Deep-link support: the parent scrolls to `[data-group-id]` on a timeout, so
  // the highlighted row must be mounted even beyond the window. Raised during
  // render, so the row exists in this very pass, ahead of that timeout.
  if (highlightedGroupId) {
    const index = filteredGroups.findIndex((g) => g.id === highlightedGroupId);
    if (index >= visibleCount) {
      setVisibleCount(Math.ceil((index + 1) / PAGE) * PAGE);
    }
  }

  /*
    Whether the basket already holds every group the filter matched — the real
    fact behind `Select all`'s boundary and its sentence. Computed from the ids,
    not from `selectedCount` against `filteredGroups.length`: the basket spans
    screens, so a partition the same size as the filter result is not evidence
    it holds the same groups (`docs/claims.md`).
  */
  const allFilteredSelected = filteredGroups.every((group) => selectedGroupIds.has(group.id));

  const hasMore = visibleCount < filteredGroups.length;
  const visibleGroups = hasMore ? filteredGroups.slice(0, visibleCount) : filteredGroups;

  const loadMore = useCallback(() => {
    setVisibleCount((count) => Math.min(count + PAGE, filteredGroups.length));
  }, [filteredGroups.length]);

  // Auto-load more when the sentinel scrolls into view (same as MemberList).
  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { rootMargin: '120px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  return (
    /* One block, not two loose children: as a fragment, the count row and the list
       each collected the tab stack's own `space-y`, which is how this rung ended up
       with twice the gap the others had. */
    <div>
      {visibleGroups.length > 0 && (
        /*
          The rung's one line of prose about itself, above the rows it counts,
          with the two selection controls trailing on the same row. Rendered
          whenever there are rows, not only when there are more to load: the
          selection count has to be readable at any list length, and a line that
          appeared on the first tick would shift the rung under the pointer that
          ticked it. `selection` is passed in every *cached* state for the same
          reason — the row costs its full height with nothing ticked. Live mode
          gets the line without the controls: a live result set is a page of
          server-side matches with no filter behind it, so there is no "every row
          the filter matched" for `Select all` to take. That matches where the
          controls came from — the strip they lived in was never rendered in live
          mode either.

          The two `title` strings are the controls' accessible descriptions and
          are this rung's to write: each names the boundary the control is
          standing on, in this rung's noun, without restating a count the line
          beside it already states. There are two of them, not three: the row is
          gated on having rows, and `visibleGroups` is a prefix of
          `filteredGroups`, so *no groups match the filter* is a state this row
          is never rendered in — that case is the rung's empty state, not a dead
          `Select all` with a sentence explaining itself.
        */
        <ListCountRow
          shown={visibleGroups.length}
          of={filteredGroups.length}
          selected={selectedCount}
          selection={
            searchMode === 'cached'
              ? {
                  /* One fact drives both the disabled state and the sentence, so
                     the two cannot disagree. It is a set comparison, not a count
                     comparison: `selectedCount` is the whole group partition of
                     the basket — including groups ticked under another filter —
                     so its equality with the filtered length would disable
                     `Select all` while a *different* group of the same number is
                     ticked. `none-selectable` is unreachable: the row is gated on
                     having rows. */
                  boundary: allFilteredSelected ? 'all-taken' : 'available',
                  onSelectAll,
                  onDeselectAll,
                  selectAllTitle: allFilteredSelected
                    ? `All ${filteredGroups.length} groups matching the filter are already selected`
                    : 'Select every group the current filter matches',
                  deselectAllTitle:
                    'Clear every selected group, including any picked on another screen',
                }
              : undefined
          }
          className="shrink-0"
          testId="groups-count-line"
        />
      )}
      <ScrollableList
        loading={loading}
        loadingMessage="Loading groups from Okta..."
        // `size="sm"` matches the compact `GroupListItem` header; the `lg` Apps
        // and Rules use would draw a taller row than the one it replaces.
        skeleton={
          <Skeleton variant="row" size="sm" count={6} label="Loading groups from Okta..." />
        }
        /* Not a scroll box of its own: the rung scrolls the panel's one
           scroller, which is what lets the strip above it dock. */
        scrolls={false}
        fillAvailable={false}
        scrollRef={scrollRef}
        emptyState={
          searchMode === 'live' && liveSearchQuery.trim() && !isLiveSearching ? (
            <EmptyState
              icon="users"
              title={`No groups found matching "${liveSearchQuery}"`}
              description="Try a different search term or load all groups for advanced filtering"
              actions={[{ label: 'Load All Groups', onClick: onLoadAllGroups, variant: 'primary' }]}
            />
          ) : searchMode === 'cached' && hasGroups ? (
            <EmptyState
              icon="users"
              title="No groups match your filters"
              description="Try adjusting your search or filter criteria"
              actions={
                activeFilterCount > 0
                  ? [{ label: 'Clear Filters', onClick: onClearFilters, variant: 'secondary' }]
                  : undefined
              }
            />
          ) : undefined
        }
      >
        {/*
          Rows are keyed by `group.id`, so a "Load more" page only appends nodes
          and the rows above never replay. A filter change resets the window and
          swaps most keys, so that case re-enters as a fresh rise-in.
        */}
        {visibleGroups.length > 0 && (
          <div ref={setStaggerRef} className="rise-in-stagger space-y-(--sp-rung)">
            {visibleGroups.map((group) => (
              <GroupListItem
                key={group.id}
                group={group}
                selected={selectedGroupIds.has(group.id)}
                onToggleSelect={onToggleSelect}
                oktaOrigin={oktaOrigin}
                onOpenDetail={onOpenDetail}
                onAnalyzeSource={onAnalyzeSource}
                isHighlighted={highlightedGroupId === group.id}
              />
            ))}
          </div>
        )}
        {hasMore && <div ref={sentinelRef} className="h-px" aria-hidden="true" />}
      </ScrollableList>

      {hasMore && (
        /*
          The pager, alone on its row now that the count line has moved above the
          list. It keeps `justify-end`: a full-width button would read as the
          rung's primary verb, which it is not.
        */
        <div className="flex shrink-0 justify-end pt-(--sp-rung)">
          <Button variant="secondary" size="sm" onClick={loadMore}>
            Load more (+{Math.min(PAGE, filteredGroups.length - visibleCount)})
          </Button>
        </div>
      )}
    </div>
  );
};

export default GroupsListPanel;
