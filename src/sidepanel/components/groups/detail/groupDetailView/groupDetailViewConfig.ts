/**
 * @module sidepanel/components/groups/detail/groupDetailView/groupDetailViewConfig
 * @description The group detail rung's props contract and its tab strip.
 * @see docs/page-shell.md
 */
import type { MemberFilter } from '../../../members/memberAnalytics';
import type { TabItem } from '../../../shared';
import type { GroupSummary } from '../../../../../shared/types';
import type { GroupDetailTab } from '../groupDetailTab';
import type { InsightsSectionArrival } from '../useInsightsSectionArrival';

/** Tab strip for the body: every pane one tap away, none gated behind another. */
export const GROUP_DETAIL_TABS: TabItem[] = [
  { key: 'members', label: 'Members' },
  { key: 'access', label: 'Access' },
  { key: 'rules', label: 'Rules' },
  { key: 'insights', label: 'Insights' },
  // No count: the System Log has no total until a window is read to its end.
  { key: 'activity', label: 'Activity' },
];

/** Props for {@link GroupDetailView}. */
export interface GroupDetailViewProps {
  /** The group to explain. Re-opens the loads when its identity changes. */
  group: GroupSummary;
  /** Connected Okta tab id; reads are disabled and the gate button greys out when null. */
  targetTabId: number | null;
  /**
   * Okta org origin, from the connected tab. Every "View in Okta" affordance on
   * this page is built from it plus a validated entity id; without it the links
   * are absent rather than broken.
   */
  oktaOrigin?: string | null;
  /** Deep-links a rule in the Rules tab (from either rule list, or a contribution). */
  onNavigateToRule?: (ruleId: string) => void;
  /**
   * Which pane the caller asked to land on; omitted by a plain drill-in, which
   * opens on `'members'`.
   *
   * Naming `'members'` additionally runs the gated member-source analysis once
   * per group, even over the auto-load budget; a plain drill-in loads the
   * roster only within it. No other pane reads anything: `'insights'` leaves its MFA scan
   * armed and un-run, since that walk is per-member and nothing may spend it
   * unasked.
   */
  initialPane?: GroupDetailTab;
  /**
   * With {@link GroupDetailViewProps.initialPane} `'members'`, a filter the
   * Members pane arrives with, the same seam the Insights → Members jump uses,
   * so a forwarded answer and an in-page jump land identically.
   */
  initialMemberFilter?: MemberFilter;
  /**
   * An arrival at one Insights section (today MFA coverage): the pane opens
   * there, the section opens and scrolls into view, and once the roster the
   * rung auto-loads is in hand the scan's confirm is showing. The roster is
   * never read beyond `AUTO_LOAD_MEMBER_CAP`, and the scan never runs.
   *
   * Identified by **object reference**: each navigation hands a fresh object,
   * spent on first sight, so re-navigating with the same destination lands
   * again, including on the rung already open.
   */
  sectionArrival?: InsightsSectionArrival | null;
  /**
   * Whether the Groups tab is the visible top-level tab. The view stays mounted
   * while another tab is selected, so its two read-only loads are deferred rather
   * than issued from a hidden tab. Defaults to `true`.
   */
  isActive?: boolean;
  /**
   * Opens the Export tab pre-scoped to this group's members. Omitting it omits
   * the action from {@link GroupActionBar} entirely rather than shipping it
   * disabled.
   */
  onExportGroup?: (groupId: string, groupName: string) => void;
  /**
   * Push the comparison rung for these groups: this one and the one its picker
   * chose. The tab owns the rung; this view only names the operands.
   */
  onCompareGroups: (groups: GroupSummary[]) => void;
}
