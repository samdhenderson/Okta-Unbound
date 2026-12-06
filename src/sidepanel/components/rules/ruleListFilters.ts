/**
 * @module sidepanel/components/rules/ruleListFilters
 * @description The Rules list's two filter axes, `Status` and `Show`, and the pure helpers
 * that apply them and restore them from a saved tab state.
 *
 * @remarks
 * - The two axes combine, as Groups' and Apps' do: a reader can ask for the inactive rules
 *   that feed the current group.
 * - The status words come from {@link shared/ruleUtils.ruleStatusBadge}, so the pill, the
 *   row badge and the header fact say the same word.
 *
 * @see docs/component-primitives.md
 */
import type { FormattedRule, GroupRuleStatus } from '../../../shared/types';
import { ruleStatusBadge } from '../../../shared/ruleUtils';

/** The `Status` axis: every rule, or one Okta status. */
export type RuleStatusFilter = 'all' | 'active' | 'inactive' | 'broken';

/** The `Show` axis: every rule, the conflicting ones, or the current group's. */
export type RuleShowFilter = 'all' | 'conflicts' | 'current-group';

/** The Okta status each non-`all` status bucket keeps. */
const STATUS_OF: Record<Exclude<RuleStatusFilter, 'all'>, GroupRuleStatus> = {
  active: 'ACTIVE',
  inactive: 'INACTIVE',
  broken: 'INVALID',
};

/**
 * The status pills, in display order. Each label is the row badge's word for
 * that status, so a filter never names a state the rows do not.
 */
export const RULE_STATUS_OPTIONS: ReadonlyArray<{ value: RuleStatusFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'active', label: ruleStatusBadge('ACTIVE').text },
  { value: 'inactive', label: ruleStatusBadge('INACTIVE').text },
  { value: 'broken', label: ruleStatusBadge('INVALID').text },
];

/**
 * Whether a rule falls in a status bucket.
 *
 * @param rule - The rule to test.
 * @param filter - The chosen status bucket.
 * @returns `true` when the rule's status is the bucket's, or the bucket is `all`.
 */
export function ruleMatchesStatus(rule: Pick<FormattedRule, 'status'>, filter: RuleStatusFilter) {
  return filter === 'all' || rule.status === STATUS_OF[filter];
}

/** The two axes as a saved tab state may hold them. */
export interface SavedRuleFilters {
  /** The `Status` axis, as saved since the two-axis panel. */
  statusFilter?: string;
  /** The `Show` axis, as saved since the two-axis panel. */
  showFilter?: string;
  /** The single-chip filter a state saved before the two-axis panel holds. */
  activeFilter?: string;
}

const STATUS_VALUES = new Set<string>(['all', 'active', 'inactive', 'broken']);
const SHOW_VALUES = new Set<string>(['all', 'conflicts', 'current-group']);

/**
 * Read the two axes back out of a saved Rules tab state.
 *
 * A value this version does not offer restores as `all`. A state saved by the
 * one-chip panel maps its chip onto the axis it belonged to, except its old
 * "not in force" chip: that one covered two statuses the new axis keeps apart,
 * so picking either would narrow the list to something the reader never chose.
 *
 * @param saved - The persisted fields, any of which may be missing.
 * @returns Both axes, each a value the panel offers.
 */
export function restoreRuleFilters(saved: SavedRuleFilters): {
  statusFilter: RuleStatusFilter;
  showFilter: RuleShowFilter;
} {
  const statusFilter = (
    saved.statusFilter && STATUS_VALUES.has(saved.statusFilter) ? saved.statusFilter : 'all'
  ) as RuleStatusFilter;
  const showFilter = (
    saved.showFilter && SHOW_VALUES.has(saved.showFilter) ? saved.showFilter : 'all'
  ) as RuleShowFilter;
  if (saved.statusFilter !== undefined || saved.showFilter !== undefined) {
    return { statusFilter, showFilter };
  }
  switch (saved.activeFilter) {
    case 'active':
      return { statusFilter: 'active', showFilter: 'all' };
    case 'conflicts':
    case 'current-group':
      return { statusFilter: 'all', showFilter: saved.activeFilter };
    default:
      return { statusFilter: 'all', showFilter: 'all' };
  }
}
