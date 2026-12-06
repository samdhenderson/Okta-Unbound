/**
 * @module sidepanel/components/members/MemberExplorer
 * @description Orchestrator for in-group member search, faceting, MFA, and listing.
 *
 * @remarks
 * - Owns the view state (the paged visible window, the drawer, the attribute reveal) and
 *   renders the cohort that `useMemberCohort` derives. MFA scan results are owned by the
 *   caller and passed in.
 * - Search, the facet set and the sort live in `useMemberCohort`, and a caller may own that
 *   hook instead through the `cohort` prop. The group detail rung does, because its action
 *   strip offers a verb scoped to exactly the filtered set and a strip cannot read state
 *   held inside the pane below it. With no `cohort` prop the explorer instantiates its own.
 * - Exactly one band sits above the roster: search plus the drawer trigger, the active
 *   filters as chips, and how much of the roster survived them beside the verb that acts on
 *   that set. Every other control is in `MemberFilterDrawer`. The composition reports live on
 *   the Insights tab.
 * - Rows are ticked in Select mode, backed by the panel-wide basket through
 *   `useRungSelection`. Resolution happens against `members`, the full roster, so a pick
 *   survives every filter change. Select all shown and Deselect shown act on `sorted`, the
 *   filtered cohort, because narrowing the list is how the reader says who they mean.
 * - The basket is keyed by `{kind, id}`, so a tick here is the same entry as the same person
 *   ticked on the Users rung. Select all shown adds, and Deselect shown removes only the
 *   people shown.
 * - Every prop beyond the minimum is optional and its absence is a correct rendering. No
 *   `memberSource` means no meter and no source pills, because labelling an unclassified
 *   roster "Manual" would manufacture a fact. No `onRemoveMember` means no remove control,
 *   never a disabled one. No `onOpenInsights` means no pointer to Insights. No
 *   `pendingFilter` leaves the explorer uncontrolled.
 */
import React, { useCallback, useId, useMemo, useState } from 'react';
import { mfaScanNeedsConfirm } from '../../hooks/useMemberMfaScan';
import AlertMessage from '../shared/AlertMessage';
import FilterToggle from '../shared/FilterToggle';
import SelectModeScope from '../shared/SelectModeScope';
import { useSelectMode } from '../shared/selectMode';
import MemberSearchBar from './MemberSearchBar';
import MemberFilterDrawer from './MemberFilterDrawer';
import ActiveFilterChips from './ActiveFilterChips';
import CopyMembersModal from './CopyMembersModal';
import BreakdownDetailsModal from './BreakdownDetailsModal';
import MemberList from './MemberList';
import { useMembershipProofs } from '../users/GroupMembershipsListProof';
import { useMemberCohort } from './useMemberCohort';
import MemberExplorerCountRow from '../memberExplorer/MemberExplorerCountRow';
import type { MemberExplorerProps } from '../memberExplorer/MemberExplorerProps';
import MfaScanConfirmModal from '../memberExplorer/MfaScanConfirmModal';
import { useMemberExplorerSelection } from '../memberExplorer/useMemberExplorerSelection';
import {
  computeDimensionBreakdown,
  discoverAttributeBreakdowns,
  getObservedFactorLabels,
  dimensionTitle,
} from './memberAnalytics';

/** Number of member rows revealed per page / "Load more". */
const PAGE = 50;

/**
 * Renders the member explorer and owns its search/filter/sort/pagination state.
 * All list derivation is delegated to the pure `memberAnalytics` helpers.
 */
const MemberExplorer: React.FC<MemberExplorerProps> = ({
  members,
  isReloading = false,
  mfaResults,
  scanStatus,
  onRunScan,
  onRequestConfirm,
  onCancelConfirm,
  oktaOrigin,
  memberSource,
  sourceDetail,
  onRemoveMember,
  onProveMemberSource,
  onOpenInsights,
  pendingFilter,
  cohort,
}) => {
  const drawerId = useId();
  /*
    The uncontrolled half of the pair. Held inert rather than skipped when a
    caller supplies a cohort: a hook cannot be called conditionally, and an
    inert instance is cheaper than a second opinion about the same roster.
  */
  const ownCohort = useMemberCohort({
    members,
    mfaResults,
    memberSource,
    pendingFilter,
    enabled: cohort === undefined,
  });
  const {
    query,
    setQuery,
    filters: memberFilters,
    sortBy,
    sortDesc,
    toggleSort,
    sorted,
    resetKey,
  } = cohort ?? ownCohort;
  const { filters } = memberFilters;
  const [visibleCount, setVisibleCount] = useState(PAGE);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);

  const selection = useMemberExplorerSelection(members, sorted);
  const selectMode = useSelectMode();

  // Distributions are computed over the full member set (stable while faceting).
  const attributes = useMemo(() => discoverAttributeBreakdowns(members), [members]);
  const statusRows = useMemo(() => computeDimensionBreakdown(members, 'status'), [members]);
  const factorLabels = useMemo(() => getObservedFactorLabels(mfaResults), [mfaResults]);

  // Rows key their own answers by user id — see `useMembershipProofs` on why a
  // roster cannot use the default group key.
  const proofs = useMembershipProofs(onProveMemberSource);

  // Reset the visible window whenever the result set / order changes. Done during
  // render (not in an effect) per the React pattern for deriving state. The key
  // itself is the cohort's — it is the thing that knows what changed.
  const [lastResetKey, setLastResetKey] = useState(resetKey);
  if (resetKey !== lastResetKey) {
    setLastResetKey(resetKey);
    setVisibleCount(PAGE);
  }

  const loadMore = useCallback(() => {
    setVisibleCount((c) => Math.min(c + PAGE, sorted.length));
  }, [sorted.length]);

  // A single scan entry point: large groups route through the confirmation
  // gate, small ones scan now.
  const handleScanClick = useCallback(() => {
    if (mfaScanNeedsConfirm(members.length)) onRequestConfirm();
    else onRunScan();
  }, [members.length, onRequestConfirm, onRunScan]);

  const mfaScanned = mfaResults !== null && scanStatus === 'complete';

  // Full value distribution for the attribute details modal.
  const detailRows = useMemo(
    () => (detailKey ? computeDimensionBreakdown(members, detailKey) : []),
    [detailKey, members],
  );
  const detailActiveValues = memberFilters.valuesFor(detailKey);

  /* Which attributes currently contribute a filter — the drawer rows say so. */
  const filteredDimensions = useMemo(
    () => new Set(filters.map((filter) => filter.dimension)),
    [filters],
  );

  return (
    <SelectModeScope mode={selectMode}>
      <div className="space-y-(--sp-rung)">
        {/*
        The control line — one band, and the only one above the roster: search
        and the drawer trigger, the active filters as chips, then how much of
        the roster survived beside the verb that acts on that set.
      */}
        <div className="space-y-(--sp-field)">
          <div className="flex gap-(--sp-field)">
            <div className="flex-1">
              <MemberSearchBar value={query} onChange={setQuery} />
            </div>
            <FilterToggle
              open={drawerOpen}
              activeCount={memberFilters.activeCount}
              onToggle={() => setDrawerOpen((prev) => !prev)}
              controls={drawerId}
            />
          </div>

          {/* Renders nothing at all when the set is empty. */}
          <ActiveFilterChips
            filters={filters}
            onRemove={memberFilters.remove}
            onClearAll={memberFilters.clearAll}
          />

          <MemberExplorerCountRow
            shownCount={sorted.length}
            totalCount={members.length}
            selectedHere={selection.selectedHere}
            selectMode={selectMode}
            allFilteredSelected={selection.allFilteredSelected}
            anyShownSelected={selection.anyShownSelected}
            onSelectShown={selection.handleSelectShown}
            onDeselectShown={selection.handleDeselectShown}
            onCopyMembers={() => setCopyOpen(true)}
          />

          {/* Only ever a refusal: see `useMemberExplorerSelection`. */}
          {selection.selectionNotice && (
            <AlertMessage
              message={{ text: selection.selectionNotice, type: 'danger' }}
              onDismiss={selection.dismissSelectionNotice}
            />
          )}
        </div>

        <MemberFilterDrawer
          id={drawerId}
          open={drawerOpen}
          memberFilters={memberFilters}
          memberSource={memberSource}
          sourceDetail={sourceDetail}
          statusRows={statusRows}
          mfaResults={mfaResults}
          factorLabels={factorLabels}
          memberCount={members.length}
          scanStatus={scanStatus}
          onRunScanClick={handleScanClick}
          sortBy={sortBy}
          sortDesc={sortDesc}
          onToggleSort={toggleSort}
          attributes={attributes}
          filteredDimensions={filteredDimensions}
          onSelectAttribute={setDetailKey}
          onOpenInsights={onOpenInsights}
        />

        <MemberList
          members={sorted}
          loading={isReloading}
          mfaResults={mfaResults}
          mfaScanned={mfaScanned}
          visibleCount={visibleCount}
          onLoadMore={loadMore}
          oktaOrigin={oktaOrigin}
          onRemoveMember={onRemoveMember}
          memberSourceIndex={memberSource?.index}
          proofs={proofs}
          selectedIds={selection.selectedIds}
          onToggleSelect={selection.toggleSelect}
        />

        {/* The value reveal, opened from the drawer's attribute rows. Mounted out
          here for the same reason the scan gate is: a modal must not live inside
          the region that can collapse under it. */}
        <BreakdownDetailsModal
          isOpen={detailKey !== null}
          onClose={() => setDetailKey(null)}
          title={detailKey ? dimensionTitle(detailKey) : ''}
          rows={detailRows}
          activeValues={detailActiveValues}
          onRowClick={(row) => detailKey && memberFilters.toggleRow(detailKey, row)}
        />

        {/* Copy members (name / email / username) modal */}
        <CopyMembersModal isOpen={copyOpen} onClose={() => setCopyOpen(false)} members={sorted} />

        {/* MFA scan confirmation gate for large groups. Triggered from inside the
          drawer, but mounted out here so it is not clipped by the collapsing
          region — and so closing the drawer cannot strand an open dialog. */}
        <MfaScanConfirmModal
          isOpen={scanStatus === 'confirming'}
          memberCount={members.length}
          onCancel={onCancelConfirm}
          onRunScan={onRunScan}
        />
      </div>
    </SelectModeScope>
  );
};

export default MemberExplorer;
