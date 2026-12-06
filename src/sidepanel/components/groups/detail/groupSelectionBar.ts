/**
 * @module sidepanel/components/groups/detail/groupSelectionBar
 * @description The group page's selection bar as `ActionBar` data: the count,
 * the one-line note about people ticked elsewhere, *Set attribute* in the bar,
 * and *Remove from this group* behind its **More**.
 *
 * @remarks
 * - Every verb is omitted, never disabled, when it cannot run: no handler, or, for the
 *   removal, an `APP_GROUP`, whose membership the app masters.
 */
import { createElement } from 'react';
import type { ActionDescriptor, ActionSelectionBar } from '../../shared';
import type { GroupSummary } from '../../../../shared/types';
import GroupRemoveTicked from './GroupRemoveTicked';

/** What the rung hands the strip about the ticked rows of this group. */
export interface GroupSelectionState {
  /** Whether the bar is the row on screen. */
  active: boolean;
  /** Members ticked in this group's list. */
  count: number;
  /** People ticked on other pages: counted, never acted on. */
  elsewhere: number;
  /** Untick this group's ticked rows. */
  onClear: () => void;
  /** Open *Set attribute* over the ticked members. Absent ⇒ omitted. */
  onSetAttribute?: () => void;
  /** Open *Remove from this group* over the ticked members. Absent ⇒ omitted. */
  onRemove?: () => void;
}

/**
 * The note under the count. Short enough to sit on one line beside the bar's
 * verbs at 480px and 360px; absent when nothing is ticked elsewhere.
 */
export function elsewhereNote(elsewhere: number): string | undefined {
  return elsewhere > 0 ? `${elsewhere.toLocaleString()} more elsewhere, not included` : undefined;
}

/**
 * Build the strip's `selectionBar` for a group.
 *
 * @param group - The group on screen.
 * @param state - The ticked rows and the two openers.
 * @returns The bar, as data.
 */
export function groupSelectionBar(
  group: Pick<GroupSummary, 'name' | 'type'>,
  state: GroupSelectionState,
): ActionSelectionBar {
  const canRemove = state.onRemove !== undefined && group.type !== 'APP_GROUP';
  const actions: ActionDescriptor[] = state.onSetAttribute
    ? [
        {
          id: 'set-attribute-ticked',
          label: 'Set attribute',
          onClick: state.onSetAttribute,
          title: `Set one profile attribute on the members ticked in ${group.name}`,
        },
      ]
    : [];
  return {
    active: state.active,
    count: state.count,
    note: elsewhereNote(state.elsewhere),
    ariaLabel: `Actions for the members ticked in ${group.name}`,
    clearLabel: 'Untick the members ticked here',
    onClear: state.onClear,
    actions,
    ...(canRemove && state.onRemove
      ? { expansion: createElement(GroupRemoveTicked, { onRemove: state.onRemove }) }
      : {}),
  };
}
