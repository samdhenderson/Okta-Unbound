/**
 * @module sidepanel/components/groupsTab/GroupsTabProps
 * @description The props the Groups tab takes from the shell.
 * @see docs/state-management.md
 */
import type React from 'react';
import type { ExportRequest } from '../export/ExportTab';
import type { GroupDetailTab, GroupInsightsSection } from '../groups/detail/groupDetailTab';
import type { MemberFilter } from '../members/memberAnalytics';

export interface GroupsTabProps {
  /** Chrome tab id of the connected Okta tab; API/search actions are disabled when null. */
  targetTabId: number | null;
  /** Okta org origin used to build deep links to group admin pages. */
  oktaOrigin?: string;
  /** Deep-link to a rule in the Rules tab, from a group's feeding rules. */
  onNavigateToRule?: (ruleId: string) => void;
  /** Group id to open in its detail rung, when a group link elsewhere in the panel was followed. */
  selectedGroupId?: string | null;
  /**
   * The detail pane the arrival asked for; omitted, the rung opens on its default
   * pane. Home's task rows are the callers (`'members'`, `'rules'`, `'access'`,
   * `'insights'`).
   */
  selectedGroupPane?: GroupDetailTab;
  /**
   * With {@link GroupsTabProps.selectedGroupPane} `'members'`, the filter the
   * Members pane arrives already applied: a forwarded answer naming the members
   * who hold one attribute value.
   */
  selectedGroupMemberFilter?: MemberFilter;
  /**
   * With {@link GroupsTabProps.selectedGroupPane} `'insights'`, the section the
   * pane arrives at: open, in view, and readied for its next press (for MFA
   * coverage: the scan's confirm, never the scan).
   */
  selectedGroupSection?: GroupInsightsSection;
  /** Called once the requested group's rung has been pushed, so the parent can clear the request. */
  onGroupSelected?: () => void;
  /**
   * Opens the Export tab pre-scoped to a group's members: the detail view's
   * page-level "Export members" action. Optional only so a story or a test can mount
   * this tab without an Export route; omitting it **omits the action** rather than
   * disabling it.
   */
  onExportGroup?: (groupId: string, groupName: string) => void;
  /**
   * Opens the Export tab with a request: the list's *Export list* (scoped to the
   * filtered ids) and *Export* (the ticked groups). Optional only so a story or a
   * test can mount this tab without an Export route; omitting it **omits both
   * verbs** rather than disabling them.
   */
  onNavigateToExport?: (request: ExportRequest) => void;
  /**
   * Whether this is the selected top-level tab. The tab stays mounted while
   * hidden, so background work that could reach Okta (the live-search debounce)
   * is gated on it. Defaults to `true` for standalone use.
   */
  isActive?: boolean;
  /**
   * The panel's one scroller (`App`'s content region). The rung's list scrolls it
   * rather than a box of its own, so the offset that has to survive a push into the
   * detail view lives here. A no-op when omitted.
   */
  scrollRootRef?: React.RefObject<HTMLElement | null>;
}
