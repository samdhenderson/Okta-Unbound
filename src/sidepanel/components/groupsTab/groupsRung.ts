/**
 * @module sidepanel/components/groupsTab/groupsRung
 * @description The Groups tab's view-stack rung types and the breadcrumb label and key for a rung.
 * @see docs/page-shell.md
 */
import type { GroupSummary } from '../../../shared/types';
import type { GroupDetailTab } from '../groups/detail/groupDetailTab';
import type { InsightsSectionArrival } from '../groups/detail/useInsightsSectionArrival';
import type { MemberFilter } from '../members/memberAnalytics';

/** A rung on the Groups tab's view stack: one group, or a comparison of 2–5. */
export type GroupsRung =
  { kind: 'group'; group: GroupSummary } | { kind: 'compare'; groups: GroupSummary[] };

/**
 * Set when a push was requested *in order to* read one pane: the detail view
 * opens there rather than on its landing tab, and Members additionally runs its
 * gated analysis instead of waiting for a second click.
 */
export type PanePush = {
  groupId: string;
  pane: GroupDetailTab;
  memberFilter?: MemberFilter;
  /** A fresh object per navigation, so the rung can tell a second arrival from a re-render. */
  sectionArrival?: InsightsSectionArrival;
};

/** Breadcrumb label for a rung pushed onto the view stack. */
export const groupCrumbLabel = (rung: GroupsRung): string =>
  rung.kind === 'group' ? rung.group.name : 'Compare';

/** Stable breadcrumb key for a rung pushed onto the view stack. */
export const groupCrumbKey = (rung: GroupsRung): string =>
  rung.kind === 'group' ? rung.group.id : `compare:${rung.groups.map((g) => g.id).join(',')}`;
