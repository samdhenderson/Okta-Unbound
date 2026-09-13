/**
 * @module sidepanel/components/members/MemberExplorer
 * @description Orchestrator for in-group member search, faceting, MFA, and listing.
 *
 * Owns the explorer's client-side state — debounced search, sort
 * field/direction, and the paged visible window — and derives the
 * filtered/sorted list via the pure helpers in `memberAnalytics`. The facet
 * filter set is the exception: it lives in
 * {@link module:sidepanel/hooks/useMemberFilters}, because it is the one piece
 * of this state a neighbouring surface has a reason to reach. MFA scan results
 * are owned by the caller and passed in.
 *
 * ## One control line, one drawer
 *
 * The tab this mounts on used to stack seven surfaces above its first member
 * row: the load ladder, the membership-source strip, that strip's notes, search
 * plus a Filters toggle, the panel that toggle opened, the composition reports,
 * and the list header. Somebody who opened it to see members saw controls.
 *
 * What is left above the roster is **one band**: search and the drawer trigger,
 * the active filters as chips, and how much of the roster survived them beside
 * the one verb that acts on that surviving set. Every remaining control is in
 * {@link module:sidepanel/components/members/MemberFilterDrawer}. The chips are
 * on the line rather than inside the drawer on purpose — a filter you cannot see
 * is worse than a control you cannot reach.
 *
 * The composition reports are not here at all any more; they are a distribution
 * of the roster rather than a control over it, and they live on the Insights tab
 * ({@link module:sidepanel/components/groups/detail/GroupInsightsPane}), with a
 * pointer from inside the drawer.
 *
 * ## Selection: the cohort source the bulk editor was waiting for
 *
 * Rows carry a checkbox, backed by the panel-wide basket through
 * {@link module:sidepanel/selection/useRungSelection}. `docs/features-plan.md`
 * names *the filtered set on screen* as the bulk attribute editor's primary
 * cohort source, and this is that screen: everyone in Marketing whose title
 * drifted is a search, two facets and a Select-all away.
 *
 * Two lists are in play and they are not interchangeable. **Resolution** happens
 * against `members`, the group's full roster, so a pick survives every filter
 * change — that is `useRungSelection`'s documented invariant, and handing it
 * `sorted` would drop a pick the instant its row was filtered out.
 * **Select-all** acts on `sorted`, the filtered cohort, because narrowing the
 * list *is* how the reader says who they mean.
 *
 * The basket is keyed by `{kind, id}`, so ticking someone here is the same entry
 * as ticking that person on the Users rung. `Deselect all` therefore empties the
 * whole user partition rather than just this roster's share of it, and
 * Select-all *replaces* rather than adds — both controls say so in their `title`.
 *
 * ## Optional props are absences, not degradations
 *
 * Every prop beyond the minimum is **optional, and its absence is a correct
 * rendering** rather than a fallback, so a surface that cannot supply one never
 * costs the reader a dead control:
 *
 * - No `memberSource` ⇒ no meter, no source pills. A caller that never loads
 *   feeding rules has nothing to classify by, and labelling an unclassified
 *   roster "Manual" would manufacture a fact
 *   (`users/GroupMembershipsList` states the same rule for the sibling case).
 * - No `onRemoveMember` ⇒ rows render no remove control. Never a disabled one
 *   (ADR-0039).
 * - No `onOpenInsights` ⇒ no pointer to Insights.
 * - No `pendingFilter` ⇒ the explorer is fully uncontrolled, which is what every
 *   surface but the Insights jump wants.
 */
import React, { useCallback, useId, useMemo, useState } from 'react';
import type { OktaUser, MemberMfaResult, MfaScanStatus } from '../../../shared/types';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { mfaScanNeedsConfirm } from '../../hooks/useMemberMfaScan';
import AlertMessage from '../shared/AlertMessage';
import Button from '../shared/Button';
import FilterToggle from '../shared/FilterToggle';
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
import { useMemberFilters } from '../../hooks/useMemberFilters';
import type { MemberRuleAttribution } from '../../../shared/membership/memberRuleAttribution';
import type { GroupMembership } from '../../../shared/types';
import type { MemberSourceContext } from './memberSourceContext';
import {
  type MemberFilter,
  type SortField,
  computeDimensionBreakdown,
  discoverAttributeBreakdowns,
  filterMembers,
  sortMembers,
  getObservedFactorLabels,
  dimensionTitle,
} from './memberAnalytics';

/** Props for {@link MemberExplorer}. */
interface MemberExplorerProps {
  /** The group's full member set (the explorer filters/sorts locally). */
  members: OktaUser[];
  /**
   * True while the member set is being re-fetched behind an already-rendered
   * explorer (after a bulk removal, or a retry). The rows below are stale, so the
   * list swaps to skeleton placeholders rather than showing figures that are about
   * to change. Defaults to `false`.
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
  /**
   * Per-member membership source. Absent ⇒ no meter and no source pills — see
   * the module doc for why that is a correct rendering, not a fallback.
   */
  memberSource?: MemberSourceContext;
  /**
   * Commentary about *this* group's split, rendered directly under the source
   * strip — the indeterminate correction and the per-rule accounting. Owned by
   * the caller because it is about one group, not about how a roster is faceted;
   * see `groups/detail/MemberSourceNotes`. Ignored when `memberSource` is absent,
   * since there is no strip for it to sit under.
   */
  sourceDetail?: React.ReactNode;
  /**
   * Request removal of a member from the group. Absent ⇒ rows render no remove
   * control (ADR-0039: an unimplemented verb is omitted, not shipped `disabled`).
   */
  onRemoveMember?: (user: OktaUser) => void;
  /**
   * Asks Okta which rules manage one member's membership (ADR-0031). Absent ⇒ no
   * row offers the action.
   *
   * **One API call per member**, so it is invoked from a click on an already-open
   * row only — never for the list, and never on mount. Rows whose roster embed
   * already carried Okta's answer never offer it at all; see
   * {@link MemberRow}.
   */
  onProveMemberSource?: (
    membership: GroupMembership,
    userId: string,
  ) => Promise<MemberRuleAttribution>;
  /**
   * Moves to the group's Insights tab, where the composition reports now live.
   * Absent ⇒ no pointer is drawn, because a surface with no way to reach
   * Insights should not claim there is one (ADR-0039).
   */
  onOpenInsights?: () => void;
  /**
   * A filter a neighbouring surface is asking to have applied — the Insights
   * tab's attribute reveal handing a value over.
   *
   * A **request**, not a controlled value: it is applied once, when the object
   * reference changes, and the reader is then free to remove the chip it
   * produced. Consumers with nothing to hand over omit it and the explorer
   * stays fully uncontrolled. See
   * {@link module:sidepanel/hooks/useMemberFilters} for why it is neither an
   * `initialFilters` (the tab is already mounted when the jump happens) nor a
   * `filters`/`onChange` pair (every other consumer would have to own state it
   * does not care about).
   */
  pendingFilter?: MemberFilter | null;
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
}) => {
  const drawerId = useId();
  const [query, setQuery] = useState('');
  /*
    The filter set is the one piece of this component's state a neighbouring
    surface has a reason to reach, so it is the piece that lives in a hook —
    see `hooks/useMemberFilters` for the grammar it owns.
  */
  const memberFilters = useMemberFilters({ pendingFilter });
  const { filters } = memberFilters;
  const [visibleCount, setVisibleCount] = useState(PAGE);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sortBy, setSortBy] = useState<SortField>('name');
  const [sortDesc, setSortDesc] = useState(false);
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

  // Debounce the search query so filtering runs at most a few times per second.
  const debouncedQuery = useDebouncedValue(query, 200);

  // Distributions are computed over the full member set (stable while faceting).
  const attributes = useMemo(() => discoverAttributeBreakdowns(members), [members]);
  const statusRows = useMemo(() => computeDimensionBreakdown(members, 'status'), [members]);
  const factorLabels = useMemo(() => getObservedFactorLabels(mfaResults), [mfaResults]);

  /*
    Resolve the meter's aggregated tail.

    `memberSourceIndex` deliberately assigns nobody to `otherRules`: which rules
    get folded into it depends on how many named segments the meter drew, which is
    presentation and not a fact about a member. The surface that did the
    aggregating is the one that can resolve it — so the `rule:<id>` buckets the
    segments did *not* name are unioned here into the `otherRules` key the pill
    filters on. Everything else passes through untouched.
  */
  const sourceBuckets = useMemo(() => {
    if (!memberSource) return null;
    const named = new Set(memberSource.segments.map((segment) => segment.key));
    const merged = new Map<string, ReadonlySet<string>>(memberSource.index.userIdsByBucket);
    const tail = new Set<string>();
    for (const [key, userIds] of memberSource.index.userIdsByBucket) {
      if (key.startsWith('rule:') && !named.has(key)) {
        for (const userId of userIds) tail.add(userId);
      }
    }
    if (tail.size > 0) merged.set('otherRules', tail);
    return merged;
  }, [memberSource]);

  // Rows key their own answers by user id — see `useMembershipProofs` on why a
  // roster cannot use the default group key.
  const proofs = useMembershipProofs(onProveMemberSource);

  const filtered = useMemo(
    () => filterMembers(members, debouncedQuery, filters, mfaResults, sourceBuckets),
    [members, debouncedQuery, filters, mfaResults, sourceBuckets],
  );
  const sorted = useMemo(
    () => sortMembers(filtered, sortBy, sortDesc, mfaResults),
    [filtered, sortBy, sortDesc, mfaResults],
  );

  // Reset the visible window whenever the result set / order changes. Done during
  // render (not in an effect) per the React pattern for deriving state.
  const resetKey = `${debouncedQuery}__${memberFilters.key}__${members.length}__${sortBy}__${sortDesc}`;
  const [lastResetKey, setLastResetKey] = useState(resetKey);
  if (resetKey !== lastResetKey) {
    setLastResetKey(resetKey);
    setVisibleCount(PAGE);
  }

  const toggleSort = useCallback((field: SortField) => {
    setSortBy((prevField) => {
      if (prevField === field) {
        setSortDesc((d) => !d);
        return prevField;
      }
      setSortDesc(false);
      return field;
    });
  }, []);

  const selectedHere = selection.selectedEntities.length;
  const allFilteredSelected =
    sorted.length > 0 && sorted.every((user) => selection.selectedIds.has(user.id));

  const { replaceSelection, deselectAll } = selection;

  /*
    Select-all over the **filtered** cohort — the reader has already narrowed to
    the people they mean, so the filter is the cohort.

    `replaceSelection` returns an outcome and this must not drop it: a batch that
    would cross the basket's cap adds *none* of its rows, and it has already
    emptied the user partition by the time it finds that out. A reader looking at
    an unchanged control with a selection that has silently gone to nothing has
    been told a lie by omission, so the refusal gets a sentence naming the count,
    the cap, and what the selection now holds.
  */
  const handleSelectAll = useCallback(() => {
    const outcome = replaceSelection(sorted.map((user) => user.id));
    setSelectionNotice(
      outcome.refused > 0
        ? `Selecting ${outcome.refused.toLocaleString()} members would take the selection past its ` +
            `limit of ${SELECTION_LIMIT.toLocaleString()}, so nothing changed. Narrow the filters ` +
            `and try again.`
        : null,
    );
  }, [replaceSelection, sorted]);

  const handleDeselectAll = useCallback(() => {
    deselectAll();
    setSelectionNotice(null);
  }, [deselectAll]);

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
    <div className="space-y-(--sp-rung)">
      {/*
        The control line — one band, and the only one above the roster.

        Row one is the two things a reader reaches for without thinking: the
        search field, and the trigger for everything else. Row two is what is
        currently filtering the list, stated in chips, because a filter you
        cannot see is worse than a control you cannot reach. Row three is how
        much of the roster survived it, beside the one verb that operates on
        that surviving set.

        Everything else — the membership-source strip and its notes, the
        status/MFA/sort controls, the routes into each profile attribute — is in
        the drawer below. Somebody who opened the Members tab came to see
        members.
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

        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-neutral-900">
            Members
            {/*
              Both parts from first paint — `250 of 250` rather than `250` that
              becomes `47 of 250` the moment a filter applies. The heading sits in
              a `justify-between` row, so the old form grew in place and pushed
              the Copy button beside it (D-053f). `tabular-nums` keeps it still as
              the digits themselves change.
            */}
            <span className="ml-2 text-xs font-normal tabular-nums text-neutral-500">
              {sorted.length.toLocaleString()} of {members.length.toLocaleString()}
            </span>
            {/*
              The one place either number is written as prose, and the reason the
              Select-all control below carries no count of its own. Omitted at
              zero rather than rendered `0 selected` — an empty basket is an
              absence, not a figure the reader asked for (`docs/claims.md`).
            */}
            {selectedHere > 0 && (
              <span className="ml-2 text-xs font-normal tabular-nums text-primary-text">
                · {selectedHere.toLocaleString()} selected
              </span>
            )}
          </h3>
          {/*
            Selection furniture, then the verb. `link` at `xs` against the verb's
            bordered `secondary` at `sm` is the same separation the shared
            `ActionBar`'s selection register draws (`docs/action-bars.md`) — this
            surface is a section of the group detail rung, whose one strip is
            `GroupActionBar`, so the controls live on the section's own control
            line rather than in a second band.

            `Deselect all` leads the moment anything is ticked: where a control
            set varies with the selection size, position one must hold something
            whose worst outcome is another click.
          */}
          <div className="flex shrink-0 items-center gap-(--sp-inline)">
            {selectedHere > 0 && (
              <Button
                variant="link"
                size="xs"
                onClick={handleDeselectAll}
                title="Clear every selected user, including any picked on another screen"
              >
                Deselect all
              </Button>
            )}
            <Button
              variant="link"
              size="xs"
              onClick={handleSelectAll}
              disabled={sorted.length === 0 || allFilteredSelected}
              /*
                A disabled control owes the reader the boundary it is standing on,
                not a restatement of its label. The enabled title says `Replace`
                because that is what happens: the basket's user partition is
                cleared first, so members ticked elsewhere go with it.
              */
              title={
                sorted.length === 0
                  ? 'No members match the current search and filters'
                  : allFilteredSelected
                    ? `All ${sorted.length.toLocaleString()} members matching the current search and filters are already selected`
                    : `Replace the user selection with the ${sorted.length.toLocaleString()} members matching the current search and filters`
              }
            >
              Select all
            </Button>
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
          </div>
        </div>

        {/* Only ever a refusal — see `handleSelectAll`. */}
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
          This group has <strong>{members.length.toLocaleString()}</strong> members. Scanning makes
          roughly <strong>{members.length.toLocaleString()}</strong> API calls (one per member) and
          may take a while on large groups. Results are cached until you reload the panel.
        </p>
      </Modal>
    </div>
  );
};

export default MemberExplorer;
