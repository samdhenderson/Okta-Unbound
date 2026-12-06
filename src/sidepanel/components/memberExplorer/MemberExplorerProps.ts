/**
 * @module sidepanel/components/memberExplorer/MemberExplorerProps
 * @description The props the member explorer takes from the pane that hosts it.
 * @see docs/state-management.md
 */
import type React from 'react';
import type {
  GroupMembership,
  MemberMfaResult,
  MfaScanStatus,
  OktaUser,
} from '../../../shared/types';
import type { MemberRuleAttribution } from '../../../shared/membership/memberRuleAttribution';
import type { MemberFilter } from '../members/memberAnalytics';
import type { MemberSourceContext } from '../members/memberSourceContext';
import type { MemberCohort } from '../members/useMemberCohort';

/** Props for the member explorer. */
export interface MemberExplorerProps {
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
   * One API call per member, so it is invoked from a click on an already-open row only,
   * never for the list and never on mount. Rows whose roster embed already carried Okta's
   * answer never offer it.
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
   * A filter a neighbouring surface is asking to have applied, such as the Insights tab's
   * attribute reveal handing a value over.
   *
   * A request, not a controlled value: applied once, when the object reference changes,
   * after which the reader may remove the chip it produced. Omit it and the explorer stays
   * uncontrolled.
   */
  pendingFilter?: MemberFilter | null;
  /**
   * The filtered cohort, when a caller owns it.
   *
   * The group detail rung passes one because its action strip offers a verb
   * scoped to exactly this set. Absent ⇒ the explorer derives its own and is
   * fully uncontrolled. When present, `pendingFilter` belongs to the caller's hook instead,
   * because routing it into both would give the roster two contradictory sources for the
   * same request.
   */
  cohort?: MemberCohort;
}
