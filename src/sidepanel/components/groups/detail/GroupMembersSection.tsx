/**
 * @module sidepanel/components/groups/detail/GroupMembersSection
 * @description The Group Detail view's roster: the shared member explorer behind
 * this page's gated read, plus a confirm-gated per-row remove.
 *
 * @remarks
 * - One gate, one read. `useGroupSource`'s member analysis fetches the roster and classifies
 *   it in the same pass. Before it has run, this renders a gated prompt rather than an empty
 *   list, because an empty list would read as "this group has no members", which is not the
 *   same fact as "not read yet".
 * - The roster itself is `members/MemberExplorer`. What stays here is the part the shared
 *   explorer must not learn: the `SourceStatus` ladder (that vocabulary belongs to
 *   `useGroupSource`), the read-only reason below, and the remove confirmation, whose modal
 *   outlives the row that opened it. Adding a member is the action bar's job.
 * - Presentational: the caller owns
 *   {@link sidepanel/components/groups/detail/useGroupMembersSection.useGroupMembersSection}
 *   and passes its state through, so every mutation state lives outside this component.
 * - `APP_GROUP` and `BUILT_IN` are read-only. Okta rejects a direct membership write on both:
 *   one is imported from the app that owns the group, the other is managed by Okta. Rather
 *   than let a write fail at the API, the per-row remove control is withheld entirely and
 *   replaced with a one-line explanation.
 * - It is silent on whether a rule re-adds a removed member: the API reference's claim that it
 *   does is unverified, and the Admin Console reportedly writes a rule exclusion instead.
 *   Neither sentence ships until one is confirmed.
 */
import React, { useCallback, useMemo, useState } from 'react';
import {
  AlertMessage,
  Button,
  DetailSection,
  EmptyState,
  Modal,
  ReadFailureAlert,
  Skeleton,
} from '../../shared';
import { readFailureText } from '../../shared/readFailureText';
import type { ReadFailure } from '../../../../shared/readFailure';
import MemberExplorer from '../../members/MemberExplorer';
import MemberList from '../../members/MemberList';
import { toMemberSourceContext } from '../../members/memberSourceContext';
import type { MemberCohort } from '../../members/useMemberCohort';
import type { MemberFilter } from '../../members/memberAnalytics';
import MemberSourceNotes from './MemberSourceNotes';
import type {
  GroupMembership,
  GroupSummary,
  MemberMfaResult,
  MfaScanStatus,
  OktaUser,
} from '../../../../shared/types';
import type { MemberSourceBreakdown } from '../../../../shared/membership/groupSource';
import type { MemberSourceIndex } from '../../../../shared/membership/memberSourceIndex';
import type { MemberRuleAttribution } from '../../../../shared/membership/memberRuleAttribution';
import type { ProvisionalRoster, SourceStatus } from '../../../hooks/useGroupSource';
import type { MemberWriteStatus } from './useGroupMembersSection';
import { userDisplayName } from '../../../../shared/utils/userDisplay';
import { pluralNoun } from '../../../../shared/utils/plural';
import { reversibilityLine, writeTone } from '../../../../shared/reversibility';

/** One-line explanation for why a group type's membership can't be edited here. */
const READ_ONLY_REASON: Partial<Record<GroupSummary['type'], string>> = {
  APP_GROUP:
    "Membership here is imported from the app that owns this group, so Okta doesn't allow editing it directly.",
  BUILT_IN: "This is one of Okta's built-in groups — its membership is managed by Okta, not here.",
};

/** Rows revealed per "Load more" while the walk is still streaming (as MemberList). */
const STREAM_PAGE = 50;

/** Props for {@link GroupMembersSection}. */
export interface GroupMembersSectionProps {
  /** Determines whether the remove control renders at all; see the module remarks. */
  groupType: GroupSummary['type'];
  /** The group's name, for the remove confirm. Absent: the confirm says "this group". */
  groupName?: string;
  /**
   * The group's member count, used for the pre-analysis cost estimate. `null` when
   * Okta returned no stats: the section then states no count and never says the
   * group is empty; only a read `0` does that.
   */
  memberCount: number | null;
  /** The roster, once the shared member analysis has populated it. */
  members: OktaUser[] | null;
  /**
   * Rows to paint while `status` is `'loading'`: the walk's pages so far, or the
   * roster as last read while a walk refreshes it. See `useGroupSource`'s
   * `provisionalRoster`. Absent or empty ⇒ the skeleton shows.
   */
  provisional?: ProvisionalRoster | null;
  /** Status of the shared member-source analysis this section reads from. */
  status: SourceStatus;
  /** Why that analysis failed, or `null`. */
  failure: ReadFailure | null;
  /** Runs the shared member-source analysis (identical to the source section's own gate). */
  onAnalyze: () => void;
  /** `false` when no Okta tab is connected, which disables every gate/write. */
  canAnalyze?: boolean;
  /** Okta org origin; without it a member row's disclosure offers no deep link. */
  oktaOrigin?: string | null;

  /**
   * The analyzed manual-vs-rule split, for the explorer's source meter. `null`
   * before the analysis has produced one. The meter and the source filter pills
   * are then absent rather than empty.
   */
  breakdown: MemberSourceBreakdown | null;
  /** Per-member source classification, from the same analysis. */
  memberSourceIndex: MemberSourceIndex | null;
  /** Deep-links a contributing rule in the Rules tab. */
  onNavigateToRule?: (ruleId: string) => void;
  /**
   * Asks Okta which rules manage one member's membership: one API call, from a
   * click on an already-open row only. Absent ⇒ no row offers the action. Most
   * rows never need it: `expand=group-rules` already returns Okta's own
   * attribution with the roster.
   */
  onProveMemberSource?: (userId: string) => Promise<MemberRuleAttribution>;

  /** Per-member MFA scan results, or null before a scan has run. */
  mfaResults: Map<string, MemberMfaResult> | null;
  /** Current MFA scan lifecycle status. */
  scanStatus: MfaScanStatus;
  /** Start the MFA scan. */
  onRunScan: () => void;
  /** Request the MFA scan confirmation gate (large groups). */
  onRequestConfirm: () => void;
  /** Dismiss the MFA scan confirmation gate. */
  onCancelConfirm: () => void;

  /** The member awaiting a remove confirmation, or `null`. */
  removeTarget: OktaUser | null;
  onRequestRemove: (user: OktaUser) => void;
  onCancelRemove: () => void;
  onConfirmRemove: () => void;
  removeStatus: MemberWriteStatus;
  /** Why the last removal was not confirmed, or `null`. */
  removeFailure: ReadFailure | null;
  /** Clears {@link removeFailure}; the footer's Remove is the retry. */
  onDismissRemoveFailure?: () => void;
  /**
   * Moves to this group's Insights tab, where the composition reports live.
   * Absent ⇒ the explorer draws no pointer at all.
   */
  onOpenInsights?: () => void;
  /**
   * A filter the Insights tab has asked the roster to apply. Passed straight
   * through to the explorer, which treats it as a one-shot request rather than
   * a controlled value; see {@link MemberExplorer}. Ignored when `cohort` is
   * supplied: the caller's hook owns the request then.
   */
  pendingFilter?: MemberFilter | null;
  /**
   * The filtered cohort, when the caller owns it (the rung does, because its
   * action strip offers a verb scoped to exactly this set). Pass-through;
   * absent ⇒ the explorer derives its own.
   */
  cohort?: MemberCohort;
}

/**
 * Renders the group's roster through the shared member explorer, behind the single
 * gate that loads and classifies it, with a per-row confirm-gated remove.
 */
const GroupMembersSection: React.FC<GroupMembersSectionProps> = ({
  groupType,
  groupName,
  memberCount,
  members,
  provisional,
  status,
  failure,
  onAnalyze,
  canAnalyze = true,
  oktaOrigin,
  breakdown,
  memberSourceIndex,
  onNavigateToRule,
  onProveMemberSource,
  mfaResults,
  scanStatus,
  onRunScan,
  onRequestConfirm,
  onCancelConfirm,
  removeTarget,
  onRequestRemove,
  onCancelRemove,
  onConfirmRemove,
  removeStatus,
  removeFailure,
  onDismissRemoveFailure,
  onOpenInsights,
  pendingFilter,
  cohort,
}) => {
  // Only a read `0` is an empty group; an unread count (`null`) still offers the load.
  const isEmpty = memberCount === 0;
  const readOnlyReason = READ_ONLY_REASON[groupType];
  const [streamVisible, setStreamVisible] = useState(STREAM_PAGE);
  const revealMoreStreamed = useCallback(() => setStreamVisible((n) => n + STREAM_PAGE), []);

  const memberSource = useMemo(
    () => toMemberSourceContext(breakdown, memberSourceIndex),
    [breakdown, memberSourceIndex],
  );

  /*
    The explorer's resolver is handed the membership and the row key; here only
    the row key — the member — varies, because the group is this whole page.
  */
  const proveMemberSource = useMemo(
    () =>
      onProveMemberSource
        ? (_membership: GroupMembership, userId: string) => onProveMemberSource(userId)
        : undefined,
    [onProveMemberSource],
  );

  return (
    /* Untitled: the tab is already labelled "Members", and the body must not
       repeat what the header above it says. */
    <DetailSection
      actions={
        status === 'idle' && !isEmpty ? (
          <Button
            variant="secondary"
            size="sm"
            icon="users"
            onClick={onAnalyze}
            disabled={!canAnalyze}
          >
            Load members
          </Button>
        ) : undefined
      }
    >
      {readOnlyReason && <p className="mb-3 text-xs text-neutral-500">{readOnlyReason}</p>}

      {isEmpty ? (
        <p className="text-sm text-neutral-500">This group has no members.</p>
      ) : status === 'idle' ? (
        <p className="text-sm text-neutral-500">
          Not loaded yet. Reads{' '}
          {memberCount === null
            ? 'every member'
            : `all ${memberCount.toLocaleString()} ${pluralNoun(memberCount, 'member')}`}{' '}
          once, then classifies each against the rules that assign into this group — one read for
          both.
        </p>
      ) : status === 'loading' && provisional && provisional.members.length > 0 ? (
        /* The walk's first pages, or the roster as last read while a walk
           refreshes it. A plain list, not the explorer: its facets, meter and verbs
           state whole-group facts these rows cannot back, and it offers no remove
           until the current roster is in hand. */
        <MemberList
          members={provisional.members}
          mfaResults={null}
          mfaScanned={false}
          visibleCount={streamVisible}
          onLoadMore={revealMoreStreamed}
          loadingMore={provisional.kind === 'streaming'}
          expectedTotal={memberCount ?? undefined}
          refreshingFrom={provisional.kind === 'stale' ? provisional.readAt : undefined}
          oktaOrigin={oktaOrigin}
        />
      ) : status === 'loading' ? (
        <Skeleton variant="row" size="md" count={4} label="Loading members…" />
      ) : status === 'error' ? (
        <ReadFailureAlert
          subject="The members did not load."
          failure={failure ?? { code: 'unreported' }}
          onRetry={onAnalyze}
        />
      ) : !members || members.length === 0 ? (
        <EmptyState icon="users" title="No members" description="This group's roster is empty." />
      ) : (
        <MemberExplorer
          members={members}
          oktaOrigin={oktaOrigin}
          mfaResults={mfaResults}
          scanStatus={scanStatus}
          onRunScan={onRunScan}
          onRequestConfirm={onRequestConfirm}
          onCancelConfirm={onCancelConfirm}
          memberSource={memberSource}
          sourceDetail={
            breakdown ? (
              <MemberSourceNotes breakdown={breakdown} onNavigateToRule={onNavigateToRule} />
            ) : undefined
          }
          onProveMemberSource={proveMemberSource}
          onOpenInsights={onOpenInsights}
          pendingFilter={pendingFilter}
          cohort={cohort}
          /* Withheld, not disabled, on the read-only group types. */
          onRemoveMember={readOnlyReason ? undefined : onRequestRemove}
        />
      )}

      <Modal
        isOpen={removeTarget !== null}
        onClose={onCancelRemove}
        title="Remove member"
        footer={
          <>
            <Button variant="secondary" onClick={onCancelRemove}>
              Cancel
            </Button>
            <Button
              variant={writeTone('removes', 'REMOVE_USER_FROM_GROUP')}
              onClick={onConfirmRemove}
              loading={removeStatus === 'loading'}
              disabled={removeStatus === 'loading'}
            >
              Remove member
            </Button>
          </>
        }
      >
        <div className="space-y-(--sp-inline)">
          <p className="text-sm text-neutral-700">
            Removes <strong>{removeTarget ? userDisplayName(removeTarget) : ''}</strong> from{' '}
            {groupName ? <strong>{groupName}</strong> : 'this group'}.
          </p>
          {/* Derived from the entry this write records, never written here. */}
          <p className="text-xs text-danger-text">{reversibilityLine('REMOVE_USER_FROM_GROUP')}</p>
        </div>
        {removeFailure && (
          <AlertMessage
            message={{
              text: 'Okta did not confirm the removal.',
              detail: readFailureText(removeFailure),
              type: 'danger',
            }}
            onDismiss={onDismissRemoveFailure}
            className="mt-3"
          />
        )}
      </Modal>
    </DetailSection>
  );
};

export default GroupMembersSection;
