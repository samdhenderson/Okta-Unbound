/**
 * @module sidepanel/components/members/MemberList
 * @description Windowed, auto-paging scrollable list of member rows.
 *
 * Mounts only the first `visibleCount` rows and grows via a "Load more" footer and
 * an IntersectionObserver sentinel, capping DOM size for very large groups.
 *
 * Rows enter through the shared `.rise-in-stagger` wrapper, driven by
 * `useStaggerReveal`: rows hold until they scroll into view, then cascade with the
 * batch they arrived in, stepping `min(24ms, 320ms / gaps)` so the whole cascade
 * fits one `--dur-travel` however tall the viewport. The entrance is wired through
 * the wrapper rather than a per-row index prop, so {@link MemberRow} needs no index
 * and its memo comparator is untouched. A reload swaps the rows for
 * `Skeleton variant="row"` placeholders — the shape is known, so there is nothing
 * for a spinner to explain — and the hook re-arms on the container that comes back.
 *
 * Selection passes straight through: this list owns none of it. `selectedIds`
 * comes from the panel-wide basket via
 * {@link module:sidepanel/selection/useRungSelection}, which resolves ids against
 * the group's **full** roster rather than the filtered slice handed here — so a
 * pick survives every filter change that re-renders this component, and a member
 * ticked on another surface arrives already ticked.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useStaggerReveal } from '../../hooks/useStaggerReveal';
import type { OktaUser, MemberMfaResult } from '../../../shared/types';
import type { MemberSourceIndex } from '../../../shared/membership/memberSourceIndex';
import type { MembershipProofs } from '../users/GroupMembershipsListProof';
import ScrollableList from '../shared/ScrollableList';
import { Button, Skeleton } from '../shared';
import MemberRow from './MemberRow';

/** Props for {@link MemberList}. */
interface MemberListProps {
  /** Members to display, already filtered and sorted by the caller. */
  members: OktaUser[];
  /**
   * True while the member set is being re-fetched, replacing the rows with
   * skeleton placeholders. Defaults to `false`.
   */
  loading?: boolean;
  /** Per-member MFA scan results, or null before a scan has run. */
  mfaResults: Map<string, MemberMfaResult> | null;
  /** True once a scan completed, so rows can render "No MFA" for 0-factor users. */
  mfaScanned: boolean;
  /** How many rows are currently mounted. */
  visibleCount: number;
  /** Reveal the next page of rows. */
  onLoadMore: () => void;
  /** Okta org origin for per-member Admin Console links (null when unknown). */
  oktaOrigin?: string | null;
  /**
   * Request removal of a member. Passed straight through to
   * {@link MemberRow.onRemove} — omitted means no row renders a remove control.
   */
  onRemoveMember?: (user: OktaUser) => void;
  /**
   * Per-member membership source, so each row's disclosure can explain why that
   * member is in the group. Absent ⇒ rows carry the profile and the deep link
   * only.
   */
  memberSourceIndex?: MemberSourceIndex;
  /** Per-row ADR-0031 proof state, keyed by user id. Absent ⇒ no row offers the action. */
  proofs?: MembershipProofs;
  /**
   * Which members are in the selection basket. Reported by the basket rather
   * than by this list, so it can hold ids for people ticked on another surface;
   * a row asks it only about itself, so the extra ids cost nothing here.
   */
  selectedIds?: ReadonlySet<string>;
  /**
   * Tick or untick one member, called with their id. Absent ⇒ no row renders a
   * checkbox — see {@link MemberRow}.
   */
  onToggleSelect?: (userId: string) => void;
}

/** Number of additional rows revealed per "Load more". */
const PAGE = 50;

/**
 * Scrollable member list that only mounts the first `visibleCount` rows, with a
 * "Load more" footer plus an IntersectionObserver sentinel for auto-paging on
 * scroll. This caps DOM size regardless of group size (up to ~64k members).
 */
const MemberList: React.FC<MemberListProps> = ({
  members,
  loading = false,
  mfaResults,
  mfaScanned,
  visibleCount,
  onLoadMore,
  oktaOrigin,
  onRemoveMember,
  memberSourceIndex,
  proofs,
  selectedIds,
  onToggleSelect,
}) => {
  const setStaggerRef = useStaggerReveal();

  /*
    Open rows live here rather than in each row, so that filtering a row out and
    back in does not close it — the same arrangement, for the same reason, as
    `users/GroupMembershipsList`. It matters more on this surface, where every
    filter pill click re-filters the list under the reader.

    Note this is deliberately *not* lifted to `MemberExplorer` beside
    `visibleCount`, even though both are list state. `visibleCount` is up there
    because it has to **reset** when the filters change; this must not. Same
    shape, opposite requirement.
  */
  const [openUserIds, setOpenUserIds] = useState<ReadonlySet<string>>(() => new Set());
  const toggleRow = useCallback((userId: string) => {
    setOpenUserIds((previous) => {
      const next = new Set(previous);
      if (!next.delete(userId)) next.add(userId);
      return next;
    });
  }, []);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const hasMore = visibleCount < members.length;
  const visible = members.slice(0, visibleCount);

  // Auto-load more when the sentinel scrolls into view.
  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onLoadMore();
      },
      { rootMargin: '120px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, onLoadMore]);

  if (!loading && members.length === 0) {
    return (
      <div className="text-center py-10 text-sm text-neutral-500">
        No members match the current search and filters.
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <ScrollableList
        maxHeight="50vh"
        fillAvailable={false}
        loading={loading}
        skeleton={<Skeleton variant="row" size="md" count={6} label="Reloading members" />}
      >
        {/* One stagger wrapper around the rows: `.rise-in-stagger > *` drives the
            entrance, so newly paged-in rows animate and already-mounted ones stay
            put. The sentinel stays outside it — it must never be delayed. */}
        <div ref={setStaggerRef} className="space-y-3 rise-in-stagger">
          {visible.map((user) => (
            <MemberRow
              key={user.id}
              user={user}
              mfa={mfaResults?.get(user.id)}
              mfaScanned={mfaScanned}
              oktaOrigin={oktaOrigin}
              expanded={openUserIds.has(user.id)}
              onToggle={toggleRow}
              onRemove={onRemoveMember}
              selected={selectedIds?.has(user.id) ?? false}
              onToggleSelect={onToggleSelect}
              membership={memberSourceIndex?.byUserId.get(user.id)?.membership}
              proofEnabled={proofs?.enabled ?? false}
              proofOutcome={proofs?.outcomeFor(user.id)}
              onProve={proofs?.prove}
            />
          ))}
        </div>
        {hasMore && <div ref={sentinelRef} className="h-px" aria-hidden="true" />}
      </ScrollableList>

      <div className="flex items-center justify-between pt-3 text-xs text-neutral-500">
        <span>
          Showing {visible.length.toLocaleString()} of {members.length.toLocaleString()}
        </span>
        {hasMore && (
          <Button variant="secondary" size="sm" onClick={onLoadMore}>
            Load more (+{Math.min(PAGE, members.length - visibleCount)})
          </Button>
        )}
      </div>
    </div>
  );
};

export default MemberList;
