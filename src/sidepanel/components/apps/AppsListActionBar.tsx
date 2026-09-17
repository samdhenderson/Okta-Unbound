/**
 * @module sidepanel/components/apps/AppsListActionBar
 * @description The applications-list rung's action strip.
 *
 * Follows `UserActionBar`'s reference shape, with one difference this rung
 * forces: its `actions` row is **empty**. Applications is read-only — the tab
 * declares no write anywhere — so every verb it offers is selection-scoped and
 * belongs in the register. `ActionBar` draws no row at all when there is nothing
 * in it, so the band is the search plus the register and no band of padding
 * above nothing.
 *
 * The enumeration `docs/action-bars.md` asks for — every verb this rung could
 * offer, and the question each one fails today:
 *
 * - **Export** — `apps` is a real export descriptor, but it is reachable only
 *   from the Export hub. Deep-linking it needs an `ExportRequest` threaded
 *   through `App.tsx`, which is a different concern from where the selection
 *   controls live.
 * - **Reload** — already the rung's answer to the app-level refresh control
 *   (`useRefreshSubject`) and the empty state's own prompt. A refresh is never
 *   `primary`, and a second copy of it in the row would be a third way to ask
 *   for the same walk.
 * - **Open in Okta** — per app, not per rung; it is a real `<a>` on the row,
 *   and a descriptor carries no `href`.
 * - Every lifecycle verb (activate, deactivate, assign, unassign) — this tab
 *   holds no write operation to wire one to. An `ActionDescriptor` with no
 *   handler is never declared.
 *
 * **No label here carries a count.** `AppsListPanel`'s `ListCountLine`, above
 * the rows, is the one place either number is written. What a control takes is
 * named in its `title`, which is also its accessible description.
 *
 * **Position one in the register is a safety property.** Nothing in this
 * register writes, so today the property is free — but it is declared here so
 * that a future verb has to be placed rather than appended: the two selection
 * controls lead and are `pinned`.
 */
import React from 'react';
import { ActionBar, type ActionDescriptor } from '../shared';

/** Props for {@link AppsListActionBar}. */
export interface AppsListActionBarProps {
  /**
   * The rung's search, filters and sort, rendered inside the band beneath the
   * (empty) action row so the controls and the list dock as one surface.
   */
  search?: React.ReactNode;
  /**
   * How many apps are in the basket — including any ticked on another screen,
   * which is why *Deselect all* says so in its title. Drives only whether that
   * control is offered.
   */
  selectedCount: number;
  /** How many apps the current search and filters match — what *Select all* takes. */
  filteredCount: number;
  /**
   * Whether every currently filtered app is already picked. Passed rather than
   * derived from the two counts above: the basket spans screens, so a partition
   * the same size as the filter is not evidence it holds the same apps.
   */
  allFilteredSelected: boolean;
  /** Replaces the app selection with every filtered app. */
  onSelectAll: () => void;
  /** Empties the app partition, leaving other kinds' picks alone. */
  onDeselectAll: () => void;
}

/**
 * The applications-list action strip: search in the sub-row, selection
 * furniture in the register, and no page verbs at all.
 *
 * @example
 * ```tsx
 * <AppsListActionBar
 *   search={<AppsToolbar {...toolbar} />}
 *   selectedCount={selection.selectedIds.size}
 *   filteredCount={filteredApps.length}
 *   allFilteredSelected={allFilteredSelected}
 *   onSelectAll={handleSelectAll}
 *   onDeselectAll={selection.deselectAll}
 * />
 * ```
 */
const AppsListActionBar: React.FC<AppsListActionBarProps> = ({
  search,
  selectedCount,
  filteredCount,
  allFilteredSelected,
  onSelectAll,
  onDeselectAll,
}) => {
  const registerActions: ActionDescriptor[] = [
    ...(selectedCount > 0
      ? [
          {
            id: 'deselect-all',
            label: 'Deselect all',
            variant: 'link' as const,
            onClick: onDeselectAll,
            title: 'Clear every selected app, including any picked on another screen',
            priority: 'pinned' as const,
          },
        ]
      : []),
    {
      /*
        Always present, disabled rather than omitted once there is nothing left
        to take, and never swapped for `Deselect all`. It is furniture, not a
        verb: it holds position one whenever nothing is ticked, so a control that
        vanished at the boundary would hand that position to whatever followed.
      */
      id: 'select-all',
      label: 'Select all',
      variant: 'link',
      onClick: onSelectAll,
      disabled: filteredCount === 0 || allFilteredSelected,
      title:
        filteredCount === 0
          ? 'No applications match the current search and filters'
          : allFilteredSelected
            ? `All ${filteredCount.toLocaleString()} apps matching the current search and filters are already selected`
            : `Replace the app selection with the ${filteredCount.toLocaleString()} apps matching the current search and filters`,
      priority: 'pinned',
    },
  ];

  return (
    <ActionBar
      ariaLabel="Actions for the applications list"
      // Empty by declaration, not by accident — see the module doc's enumeration.
      actions={[]}
      subRow={search}
      register={{
        ariaLabel: 'Selection actions for the applications list',
        actions: registerActions,
      }}
      testId="apps-list-action-bar"
    />
  );
};

export default AppsListActionBar;
