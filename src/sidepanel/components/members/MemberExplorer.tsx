/**
 * @module sidepanel/components/members/MemberExplorer
 * @description Orchestrator for in-group member search, faceting, MFA, and listing.
 *
 * Owns the explorer's view state — the paged visible window, the drawer, the
 * attribute reveal — and renders the cohort that `useMemberCohort` derives.
 *
 * **Which members survive is no longer this component's to keep.** Search, the
 * facet set and the sort live in `useMemberCohort`, and a caller may own that
 * hook instead: the group detail rung does, because its action strip offers a
 * verb scoped to exactly the filtered set and a strip cannot read state held
 * inside the pane below it. With no `cohort` prop the explorer instantiates its
 * own and is fully uncontrolled, which is a correct rendering and not a
 * degraded one. MFA scan results are owned by the caller and passed in.
 *
 * Exactly one band sits above the roster: search plus the drawer trigger, the
 * active filters as chips, and how much of the roster survived them beside the
 * verb that acts on that set. Every other control is in `MemberFilterDrawer`;
 * the composition reports live on the Insights tab.
 *
 * Rows are ticked in Select mode, backed by the panel-wide basket through
 * {@link module:sidepanel/selection/useRungSelection}. Two lists are in play and they
 * are not interchangeable: **resolution** happens against `members`, the full roster, so
 * a pick survives every filter change; *Select all shown* and *Deselect shown* act on
 * `sorted`, the filtered cohort, because narrowing the list is how the reader says who
 * they mean. The basket is keyed by `{kind, id}`, so a tick here is the same entry as the
 * same person ticked on the Users rung — and both controls leave that person alone unless
 * they are shown here: Select all shown adds, Deselect shown removes only the shown.
 *
 * Every prop beyond the minimum is optional and its absence is a correct rendering, never
 * a degraded one: no `memberSource` ⇒ no meter and no source pills, because labelling an
 * unclassified roster "Manual" would manufacture a fact; no `onRemoveMember` ⇒ no remove
 * control, never a disabled one; no `onOpenInsights` ⇒ no pointer to Insights; no
 * `pendingFilter` ⇒ the explorer is fully uncontrolled.
 */
import React, { useCallback, useId, useMemo, useState } from 'react';
import type { OktaUser, MemberMfaResult, MfaScanStatus } from '../../../shared/types';
import { mfaScanNeedsConfirm } from '../../hooks/useMemberMfaScan';
import AlertMessage from '../shared/AlertMessage';
import Button from '../shared/Button';
import FilterToggle from '../shared/FilterToggle';
import ListSelectionControls from '../shared/ListSelectionControls';
import SelectModeScope from '../shared/SelectModeScope';
import { useSelectMode } from '../shared/selectMode';
import Modal from '../shared/Modal';
import { SELECTION_LIMIT } from '../../selection/selectionStore';
import { useRungSelection } from '../../selection/useRungSelection';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import MemberSearchBar from './MemberSearchBar';
import MemberFilterDrawer from './MemberFilterDrawer';
import ActiveFilterChips from './ActiveFilterChips';
import CopyMembersModal from './CopyMembersModal';
import BreakdownDetailsModal from './BreakdownDetailsModal';
import MemberList from './MemberList';
import { useMembershipProofs } from '../users/GroupMembershipsListProof';
import { useMemberCohort, type MemberCohort } from './useMemberCohort';
import type { MemberRuleAttribution } from '../../../shared/membership/memberRuleAttribution';
import type { GroupMembership } from '../../../shared/types';
import type { MemberSourceContext } from './memberSourceContext';
import {
  type MemberFilter,
  computeDimensionBreakdown,
  discoverAttributeBreakdowns,
  getObservedFactorLabels,
  dimensionTitle,
} from './memberAnalytics';

/** Props for {@link MemberExplorer}. */
interface MemberExplorerProps {
  /** The group's full member set (the explorer filters/sorts locally). */
  members: OktaUser[];
  /**
   * True while the member set is re-fetched behind an already-rendered explorer.
   * The rows are stale, so the list swaps to skeletons rather than showing
   * figures about to change.
   */
  isReloading?: boolean;
  /** Per-member MFA scan results, or null before a scan has run. */
  mfaResults: Map<string, MemberMfaResult> | null;
  /** Current MFA scan lifecycle status. */
  scanStatus: MfaScanStatus;
  /** Start the MFA scan. */
  onRunScan: () => void;
  /** Request the confirmation gate (used for large groups). */
  onRequestConfirm: () => void;
  /** Dismiss the confirmation gate. */
  onCancelConfirm: () => void;
  /** Okta org origin for member Admin Console links (null when unknown). */
  oktaOrigin?: string | null;
  /** Per-member membership source. Absent ⇒ no meter and no source pills. */
  memberSource?: MemberSourceContext;
  /**
   * Commentary about *this* group's split, rendered under the source strip.
   * Owned by the caller because it is about one group, not about how a roster is
   * faceted. Ignored when `memberSource` is absent.
   */
  sourceDetail?: React.ReactNode;
  /** Request removal of a member. Absent ⇒ rows render no remove control. */
  onRemoveMember?: (user: OktaUser) => void;
  /**
   * Asks Okta which rules manage one member's membership. Absent ⇒ no row offers
   * the action.
   *
   * **One API call per member**, so it is invoked from a click on an already-open
   * row only — never for the list, and never on mount. Rows whose roster embed
   * already carried Okta's answer never offer it.
   */
  onProveMemberSource?: (
    membership: GroupMembership,
    userId: string,
  ) => Promise<MemberRuleAttribution>;
  /**
   * Moves to the group's Insights tab, where the composition reports live.
   * Absent ⇒ no pointer is drawn.
   */
  onOpenInsights?: () => void;
  /**
   * A filter a neighbouring surface is asking to have applied — the Insights
   * tab's attribute reveal handing a value over.
   *
   * A **request**, not a controlled value: applied once, when the object
   * reference changes, after which the reader may remove the chip it produced.
   * Omit it and the explorer stays fully uncontrolled.
   */
  pendingFilter?: MemberFilter | null;
  /**
   * The filtered cohort, when a caller owns it.
   *
   * The group detail rung passes one because its action strip offers a verb
   * scoped to exactly this set. Absent ⇒ the explorer derives its own and is
   * fully uncontrolled. When present, `pendingFilter` belongs to the caller's
   * hook instead — routing it into both would give the roster two contradictory
   * sources for the same request.
   */
  cohort?: MemberCohort;
}

/** Number of member rows revealed per page / "Load more". */
const PAGE = 50;

/**
 * How a member reads once they are in the basket — the same string the row's
 * header shows, because a picked entry has to stay recognisable after the reader
 * has navigated away from the list that produced it.
 *
 * Module-level so it is referentially stable: {@link useRungSelection} memoises
 * against it, and a fresh closure per render would rebuild the selection on every
 * keystroke in the search field.
 */
const memberName = (user: OktaUser) => userDisplayName(user);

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
  /*
    What the basket refused, in the reader's words. Null in every other state —
    there is no resting banner here, only the sentence a refusal owes.
  */
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);

  /*
    The **full** roster, never the filtered view. `useRungSelection` resolves ids
    against whatever list it is handed, so passing `sorted` here would silently
    drop a pick the moment a filter hid its row — which is the one bug that
    invariant exists to prevent. Select-all still acts on the filtered cohort;
    that is a property of the ids handed to `replaceSelection` below, not of the
    list the hook resolves against.
  */
  const selection = useRungSelection('user', members, memberName);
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

  const selectedHere = selection.selectedEntities.length;
  const allFilteredSelected =
    sorted.length > 0 && sorted.every((user) => selection.selectedIds.has(user.id));
  const anyShownSelected = sorted.some((user) => selection.selectedIds.has(user.id));

  const { selectShown, deselectShown } = selection;

  /*
    *Select all shown* over the **filtered** cohort — the reader has already
    narrowed to the people they mean, so the filter is the cohort. It adds: a
    person ticked on another screen stays ticked.

    `selectShown` returns an outcome and this must not drop it: a batch that
    would cross the basket's cap adds *none* of its rows. A reader looking at an
    unchanged count after pressing it has been told a lie by omission, so the
    refusal gets a sentence naming the count, the cap, and the remedy.
  */
  const handleSelectShown = useCallback(() => {
    const outcome = selectShown(sorted.map((user) => user.id));
    setSelectionNotice(
      outcome.refused > 0
        ? `Selecting ${outcome.refused.toLocaleString()} members would take the selection past its ` +
            `limit of ${SELECTION_LIMIT.toLocaleString()}, so nothing changed. Narrow the filters ` +
            `and try again.`
        : null,
    );
  }, [selectShown, sorted]);

  const handleDeselectShown = useCallback(() => {
    deselectShown(sorted.map((user) => user.id));
    setSelectionNotice(null);
  }, [deselectShown, sorted]);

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

          <div className="flex flex-wrap-reverse items-center justify-between gap-x-3 gap-y-1">
            <h3 className="text-sm font-semibold text-neutral-900">
              Members
              {/*
              Both parts from first paint — `250 of 250`, never a bare `250` that
              grows into `47 of 250` and pushes the Copy button beside it in this
              `justify-between` row. `tabular-nums` holds it still as digits change.
            */}
              <span className="ml-2 text-xs font-normal tabular-nums text-neutral-500">
                {sorted.length.toLocaleString()} of {members.length.toLocaleString()}
              </span>
              {/*
              The one place either number is written as prose, and the reason the
              Select-all control below carries no count of its own. Omitted at
              zero rather than rendered `0 selected` — an empty basket is an
              absence, not a figure the reader asked for (`docs/claims.md`).

              This is the same rule the shared `ListCountLine` carries for a list
              rung, in a different composition: there the counts are a standalone
              line above the rows, here they are a suffix inside the section's
              own heading. `ListCountLine` renders a `<p>`, which cannot live in
              an `<h3>`, and "Members Showing 47 of 250" is not a sentence — so
              this surface states the same facts in its own markup rather than
              bending the primitive to fit one caller.
            */}
              {selectedHere > 0 && (
                <span className="ml-2 text-xs font-normal tabular-nums text-primary-text">
                  · {selectedHere.toLocaleString()} selected
                </span>
              )}
            </h3>
            {/*
            Selection furniture, then the verb. The shared cluster is the same
            one every list's count row carries — *Deselect shown*, *Select all
            shown*, **Select** — and *Copy members* follows it as this section's
            own verb. This surface is a section of the group detail rung, whose
            one strip is `GroupActionBar`, so the controls live on the section's
            own control line rather than in a second band.
          */}
            <ListSelectionControls
              selectMode={selectMode}
              shown={{
                boundary:
                  sorted.length === 0
                    ? 'none-selectable'
                    : allFilteredSelected
                      ? 'all-taken'
                      : 'available',
                anyShownSelected,
                onSelectShown: handleSelectShown,
                onDeselectShown: handleDeselectShown,
                /*
                A disabled control owes the reader the boundary it is standing on,
                not a restatement of its label.
              */
                selectShownTitle:
                  sorted.length === 0
                    ? 'No members match the current search and filters'
                    : allFilteredSelected
                      ? `All ${sorted.length.toLocaleString()} members matching the current search and filters are already selected`
                      : `Add the ${sorted.length.toLocaleString()} members matching the current search and filters to the selection; people ticked elsewhere stay ticked`,
                deselectShownTitle:
                  'Untick the members matching the current search and filters; people ticked elsewhere stay ticked',
              }}
            >
              <Button
                variant="secondary"
                size="sm"
                icon="clipboard"
                onClick={() => setCopyOpen(true)}
                disabled={sorted.length === 0}
                title="Copy the listed members as names or emails"
              >
                Copy members
              </Button>
            </ListSelectionControls>
          </div>

          {/* Only ever a refusal — see `handleSelectShown`. */}
          {selectionNotice && (
            <AlertMessage
              message={{ text: selectionNotice, type: 'danger' }}
              onDismiss={() => setSelectionNotice(null)}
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
        <Modal
          isOpen={scanStatus === 'confirming'}
          onClose={onCancelConfirm}
          title="Run MFA scan?"
          footer={
            <>
              <Button variant="secondary" onClick={onCancelConfirm}>
                Cancel
              </Button>
              <Button variant="primary" onClick={onRunScan}>
                Scan anyway
              </Button>
            </>
          }
        >
          <p className="text-sm text-neutral-600">
            This group has <strong>{members.length.toLocaleString()}</strong> members. Scanning
            makes roughly <strong>{members.length.toLocaleString()}</strong> API calls (one per
            member) and may take a while on large groups. Results are cached until you reload the
            panel.
          </p>
        </Modal>
      </div>
    </SelectModeScope>
  );
};

export default MemberExplorer;
