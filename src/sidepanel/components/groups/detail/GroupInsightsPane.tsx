/**
 * @module sidepanel/components/groups/detail/GroupInsightsPane
 * @description Group Detail's fifth tab — what this group's data actually looks
 * like, and where it has drifted.
 *
 * Three folded sections, all presentational: the caller owns every load and
 * hands its state through, so this pane can be storied in every state without a
 * network.
 *
 * Every section arrives **closed** and states its headline fact in its own
 * header, so the tab is an index a reader skims before deciding what to open.
 *
 * It is not called "Health" because it delivers material a reader draws a
 * verdict from, not the verdict — and it will hold more such material over time.
 *
 * 1. **Attribute spread** ({@link AttributeSpreadSection}) — a ranked card per
 *    discovered profile attribute over the already-loaded roster, with feeding
 *    rules layered on as an annotation and a ranking input, never as the filter
 *    deciding which cards exist. Gated behind the same roster load the Members
 *    tab uses; `getOrFetch` coalesces the two gates, so this is never a second
 *    fetch. A card discloses in three stages — collapsed, expanded in place, then
 *    {@link BreakdownDetailsModal} over the full distribution re-derived from the
 *    roster already in hand.
 * 2. **MFA coverage** — the opt-in MFA-enrollment scan. Never auto-runs, and
 *    disabled until the roster above has loaded, since it needs the same member
 *    set. The one section a caller can land on from outside
 *    ({@link MfaCoverageLanding}): it mounts open and is scrolled into view.
 * 3. **About this group** ({@link GroupMetadataSection}) — the group's own
 *    reference facts, folded away because they answer the rarest questions of
 *    the five tabs.
 */
import React, { useCallback, useMemo, useState } from 'react';
import type { ReadFailure } from '../../../../shared/readFailure';
import { Button, DetailSection } from '../../shared';
import GroupMetadataSection from './GroupMetadataSection';
import AttributeSpreadSection from './AttributeSpreadSection';
import GroupMfaCoverageSection from './GroupMfaCoverageSection';
import BreakdownDetailsModal from '../../members/BreakdownDetailsModal';
import {
  computeDimensionBreakdown,
  computeMfaEnrollment,
  dimensionTitle,
  type BreakdownRow,
  type MemberFilter,
} from '../../members/memberAnalytics';
import type { AttributeReferencingRule } from '../../../../shared/rules/groupAttributeIndex';
import type { SourceStatus } from '../../../hooks/useGroupSource';
import type { OktaUser, MemberMfaResult, MfaScanStatus } from '../../../../shared/types';
import type { MfaCoverageLanding } from './useInsightsSectionArrival';

/** Props for {@link GroupInsightsPane}. */
interface GroupInsightsPaneProps {
  /** The group's Okta id — used by the folded "About this group" section. */
  groupId: string;
  /** The group's member count, used for the attribute gate's cost estimate; `null` when unread. */
  memberCount: number | null;
  /** The group's roster, once `useGroupSource`'s member analysis has populated it; `null` before then. */
  members: OktaUser[] | null;
  /** Status of the gated member analysis (shared with the Members tab). */
  memberStatus: SourceStatus;
  /** Why the member analysis failed, or `null`. */
  failure: ReadFailure | null;
  /** Runs the gated member-source analysis — the exact function the Members tab calls. */
  onAnalyzeMembers: () => void;
  /** `false` when no Okta tab is connected, which disables both gate buttons. */
  canAnalyze?: boolean;
  /**
   * The group's feeding rules. Layered onto the attribute cards as an annotation
   * — which attributes currently grant access — never as the filter deciding
   * which cards exist.
   */
  feedingRules: readonly AttributeReferencingRule[];
  /** Deep-links a dependent rule into the Rules tab. */
  onNavigateToRule?: (ruleId: string) => void;
  /**
   * Applies one value as a member filter and moves to the Members tab. Omit it
   * and every value row stays read-only — this pane has no member list of its
   * own, so the rows would otherwise offer a filter that goes nowhere.
   */
  onFilterMembers?: (filter: MemberFilter) => void;

  /** Per-member MFA scan results, or `null` before a scan has run/restored. */
  mfaResults: Map<string, MemberMfaResult> | null;
  /** Current MFA scan lifecycle status. */
  scanStatus: MfaScanStatus;
  /** Why the last scan failed, while `scanStatus` is `'error'`. */
  scanFailure?: ReadFailure | null;
  /** Run the MFA scan now. */
  onRunScan: () => void;
  /** Move the MFA scan to its confirmation gate (large groups). */
  onRequestConfirm: () => void;
  /** Dismiss the MFA scan's confirmation gate. */
  onCancelConfirm: () => void;

  /** The group's description, for the folded "About this group" section. */
  description?: string;
  /** When Okta created the group, if the payload carried it. */
  created?: Date;
  /** When Okta last updated the group profile, if the payload carried it. */
  lastUpdated?: Date;
  /** When the group's membership last changed, if the payload carried it. */
  lastMembershipUpdated?: Date;
  /**
   * An arrival at the MFA coverage section, from
   * {@link module:sidepanel/components/groups/detail/useInsightsSectionArrival}.
   * Omitted, the section arrives closed like the others.
   */
  mfaCoverageLanding?: MfaCoverageLanding;
}

/** No value can be an active filter here — this pane has no member list. */
const EMPTY_ACTIVE_VALUES: Set<string> = new Set();

/**
 * Renders the attribute-spread cards, the gated MFA-coverage scan, and the
 * folded "About this group" metadata for one group.
 */
const GroupInsightsPane: React.FC<GroupInsightsPaneProps> = ({
  groupId,
  memberCount,
  members,
  memberStatus,
  failure,
  onAnalyzeMembers,
  canAnalyze = true,
  feedingRules,
  onNavigateToRule,
  onFilterMembers,
  mfaResults,
  scanStatus,
  scanFailure,
  onRunScan,
  onRequestConfirm,
  onCancelConfirm,
  description,
  created,
  lastUpdated,
  lastMembershipUpdated,
  mfaCoverageLanding,
}) => {
  const rosterReady = memberStatus === 'done' && members !== null;

  /*
    Which attribute's hidden "Other" tail is open, if any. Re-derived on demand
    rather than carried through `AttributeSummary`: `computeDimensionBreakdown`
    is pure and runs over the roster this pane already holds, so the long list
    costs nothing until it is asked for.
  */
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const detailRows = useMemo(
    () => (detailKey && members ? computeDimensionBreakdown(members, detailKey) : []),
    [detailKey, members],
  );

  const jumpToMembers = useCallback(
    (dimension: string, value: string, label: string) => {
      onFilterMembers?.({ dimension, value, label });
    },
    [onFilterMembers],
  );

  const selectAttributeValue = useCallback(
    (attributeKey: string, row: BreakdownRow) =>
      jumpToMembers(attributeKey, row.value, `${dimensionTitle(attributeKey)}: ${row.label}`),
    [jumpToMembers],
  );

  /*
    What the MFA section says while folded. Before a scan completes it names the
    absence rather than reporting a coverage of zero, and it counts over the
    members the scan actually reached, never over the roster.
  */
  const enrollment = useMemo(
    () => (rosterReady ? computeMfaEnrollment(members, mfaResults) : null),
    [rosterReady, members, mfaResults],
  );
  const noFactors = enrollment?.rows.find((row) => row.value === 'none');
  const mfaSummary = !rosterReady
    ? 'Load members first.'
    : scanStatus === 'complete' && enrollment && noFactors
      ? `${noFactors.count.toLocaleString()} of ${enrollment.scanned.toLocaleString()} members scanned have no MFA factor enrolled.`
      : 'Not scanned.';

  return (
    <div className="space-y-(--sp-rung)">
      <AttributeSpreadSection
        memberCount={memberCount}
        members={members}
        memberStatus={memberStatus}
        failure={failure}
        onAnalyzeMembers={onAnalyzeMembers}
        canAnalyze={canAnalyze}
        feedingRules={feedingRules}
        onNavigateToRule={onNavigateToRule}
        onShowAll={setDetailKey}
        onSelectValue={onFilterMembers ? selectAttributeValue : undefined}
        collapsible
        defaultOpen={false}
      />

      {/* The wrapper carries the landing's scroll target; `scroll-mt` keeps the
          section clear of the sticky header that publishes `--header-h`. The
          key remounts the section once per arrival, since it reads
          `defaultOpen` only on mount. */}
      <div ref={mfaCoverageLanding?.ref} className="scroll-mt-(--header-h)">
        <DetailSection
          key={mfaCoverageLanding?.key ?? 0}
          title="MFA coverage"
          description="Opt-in scan of each member's enrolled MFA factors. Never runs automatically."
          collapsible
          defaultOpen={mfaCoverageLanding?.open ?? false}
          summary={<p className="text-sm text-neutral-600">{mfaSummary}</p>}
        >
          {!rosterReady ? (
            <div className="space-y-2">
              <p className="text-sm text-neutral-500">
                Load members first — the scan needs the same roster as the cards above.
              </p>
              <Button
                variant="secondary"
                size="sm"
                icon="chart"
                onClick={onAnalyzeMembers}
                disabled={!canAnalyze || memberCount === 0}
              >
                Load members
              </Button>
            </div>
          ) : (
            <GroupMfaCoverageSection
              members={members}
              mfaResults={mfaResults}
              scanStatus={scanStatus}
              scanFailure={scanFailure}
              onRunScan={onRunScan}
              onRequestConfirm={onRequestConfirm}
              onCancelConfirm={onCancelConfirm}
              onFilterMembers={onFilterMembers}
            />
          )}
        </DetailSection>
      </div>

      <DetailSection title="About this group" collapsible defaultOpen={false}>
        <GroupMetadataSection
          groupId={groupId}
          description={description}
          created={created}
          lastUpdated={lastUpdated}
          lastMembershipUpdated={lastMembershipUpdated}
        />
      </DetailSection>

      {/* Stage three: every value, including the ones a card's tail folded away.
        A row here *leaves* for the Members tab, so it runs in `navigate` intent.
        Without `onFilterMembers` the rows stay inert rather than promising a
        click nothing can honour. */}
      <BreakdownDetailsModal
        isOpen={detailKey !== null}
        onClose={() => setDetailKey(null)}
        title={detailKey ? dimensionTitle(detailKey) : ''}
        rows={detailRows}
        activeValues={EMPTY_ACTIVE_VALUES}
        rowIntent="navigate"
        onRowClick={
          onFilterMembers && detailKey
            ? (row) => {
                onFilterMembers({
                  dimension: detailKey,
                  value: row.value,
                  label: `${dimensionTitle(detailKey)}: ${row.label}`,
                });
                setDetailKey(null);
              }
            : undefined
        }
      />
    </div>
  );
};

export default GroupInsightsPane;
