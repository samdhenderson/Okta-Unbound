/**
 * @module sidepanel/components/shared/actionBarSplit
 * @description Pure helpers an `ActionBar` reads its descriptors with: the priority split the fit
 * pass sees, the register's button size, and whether a selection bar has a tier.
 *
 * @see docs/action-bars.md
 */
import type { ActionSelectionBar } from './ActionBarSelection';
import { priorityOf, type ActionDescriptor } from './actionBarTypes';

/** Whether a selection bar has anything behind its **More** at the default width. */
export function selectionTierHasContent(bar: ActionSelectionBar): boolean {
  const hasExpansion = bar.expansion !== undefined && bar.expansion !== null;
  return hasExpansion || bar.actions.some((action) => priorityOf(action) === 'tier');
}

/** Whether its `flex` verbs alone would fill that tier, below 400px. */
export function selectionTierHasNarrowContent(bar: ActionSelectionBar): boolean {
  return bar.actions.some((action) => priorityOf(action) !== 'tier');
}

/**
 * Split one row's descriptors into what the fit pass may see and what it may not.
 * Shared by the action row and the register so both read `pinned`/`flex`/`tier`
 * the same way.
 */
export const splitByPriority = (
  actions: readonly ActionDescriptor[],
): { ordered: ActionDescriptor[]; pinned: number; tierOnly: ActionDescriptor[] } => {
  const barEligible = actions.filter((a) => priorityOf(a) !== 'tier');
  const pinnedActions = barEligible.filter((a) => priorityOf(a) === 'pinned');
  return {
    ordered: [...pinnedActions, ...barEligible.filter((a) => priorityOf(a) === 'flex')],
    pinned: pinnedActions.length,
    tierOnly: actions.filter((a) => priorityOf(a) === 'tier'),
  };
};

/**
 * The register renders one size below the action row (24px against 36px), which
 * is what marks it subordinate to the page's own verbs. Declared once because the
 * visible row and its measurement probe must agree; see `MeasureProbe`.
 */
export const REGISTER_BUTTON_SIZE = 'xs' as const;
