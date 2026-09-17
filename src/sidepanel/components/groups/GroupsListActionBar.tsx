/**
 * @module sidepanel/components/groups/GroupsListActionBar
 * @description The groups-list rung's action strip.
 *
 * Two rows, because there are two kinds of verb. A page-scoped `actions` row
 * whose object is the whole filtered rung, and a selection-scoped `register`
 * rendered as the band's last row on the same white surface. Verbs are buttons
 * at `sm`; selection furniture is `link` at `xs`. The register is passed
 * unconditionally, so ticking the first checkbox adds controls to a row that
 * already exists and nothing below the band moves.
 *
 * **No label here carries a count.** `GroupsListPanel`'s `ListCountLine`, above
 * the rows, is the one place either number is written — *Showing 50 of 128 · 3
 * selected*. A count on a button restates a fact the reader can already see two
 * inches away, and a label that grows a digit re-measures the row it sits in as
 * checkboxes are ticked. What a verb takes is named in its `title`, which is
 * also its accessible description.
 *
 * **Position one in the register is a safety property.** Every other control
 * there appears and disappears with the selection size, so whatever sits first
 * changes as you tick rows; a destructive verb landing there would sit under the
 * pointer that had just pressed *Select all*. The two selection controls lead
 * and are `pinned`, so the leftmost control costs at worst another click.
 *
 * `subRow` puts the rung's search field inside the band, under the verbs, so the
 * two dock as one sticky surface.
 *
 * The strip declares verbs only: every control it renders navigates, opens a
 * modal, or performs an operation. The rules for a panel toggle live in
 * `docs/action-bars.md` and in `RulesListActionBar`, the app's only strip with a
 * panel to open.
 */
import React from 'react';
import { ActionBar, type ActionDescriptor } from '../shared';

/** Props for {@link GroupsListActionBar}. */
interface GroupsListActionBarProps {
  /**
   * The rung's search field and filter toggle, rendered inside the band beneath
   * the verbs so the two dock as one sticky surface.
   */
  search?: React.ReactNode;
  /** Number of currently selected groups. */
  selectedCount: number;
  /** Number of groups after filtering — what *Select all* takes, and the gate on *Export list*. */
  filteredCount: number;
  /** Selects every filtered group. */
  onSelectAll: () => void;
  /** Clears the selection. */
  onDeselectAll: () => void;
  /** Opens the comparison modal (offered only for 2–5 selections). */
  onCompare: () => void;
  /** Exports the selected groups. */
  onExportSelection: () => void;
  /** Exports the current (filtered) groups list. */
  onExportGroupsList: () => void;
}

/**
 * The groups-list action strip.
 *
 * This rung has no verb that acts on the whole page — everything it offers
 * navigates, opens a modal, or produces an export — so *Export list* holds
 * `primary`: the one control present in every state whose object is what the
 * reader is looking at. Every other export, including *Export*, is `tier`.
 * A refresh is never `primary`.
 *
 * Selection-scoped verbs are **omitted** below their threshold rather than
 * shipped disabled. The two exceptions are deliberate: *Export list* acts on the
 * filter, so at zero rows it is a wired verb with an empty result, and *Select
 * all* stays visible and disabled because it is furniture, not a verb — it holds
 * position one whenever nothing is ticked, and a control that vanished at the
 * boundary would hand that position to whatever came next, which is the thing
 * position one exists to prevent. Both carry the reason in their `title`, which
 * is the button's accessible description.
 *
 * @example
 * ```tsx
 * <GroupsListActionBar
 *   selectedCount={selected.size}
 *   filteredCount={filtered.length}
 *   {...handlers}
 * />
 * ```
 */
const GroupsListActionBar: React.FC<GroupsListActionBarProps> = ({
  search,
  selectedCount,
  filteredCount,
  onSelectAll,
  onDeselectAll,
  onCompare,
  onExportSelection,
  onExportGroupsList,
}) => {
  /*
    The page-scoped row: verbs whose object is the whole filtered rung. Nothing
    on this rung acts on the whole page — the search field and filters act on the
    filter, the selection controls on what is ticked, a row on one group — which
    is why the export holds `primary` here and nowhere else. A future *Create
    group* would take it, and `Export list` would move to `tier`.
  */
  const actions: ActionDescriptor[] = [
    {
      // The rung's `primary` — see the component doc. `primary` implies `pinned`,
      // so it never leaves the row.
      id: 'export-list',
      label: 'Export list',
      icon: 'download',
      variant: 'primary',
      onClick: onExportGroupsList,
      disabled: filteredCount === 0,
      title:
        filteredCount === 0
          ? 'No groups match the current filter, so there is nothing to export'
          : 'Export the current groups list as CSV',
    },
  ];

  /*
    The selection register: everything whose object is the ticked rows. Position
    one is always a selection control and is `pinned` — see the module doc for
    why that is a safety property rather than a layout preference.
  */
  const registerActions: ActionDescriptor[] = [
    ...(selectedCount > 0
      ? [
          {
            id: 'deselect-all',
            label: 'Deselect all',
            variant: 'link' as const,
            onClick: onDeselectAll,
            priority: 'pinned' as const,
          },
        ]
      : []),
    {
      /*
        Always present, disabled rather than omitted once there is nothing left to
        take, and never swapped for `Deselect all`. It is furniture, not a verb:
        it holds position one whenever nothing is ticked, so a control that
        vanished at the boundary would hand that position to whatever followed.
        The count it once carried now lives in `ListCountLine` above the rows; the
        `title` still names which boundary it is sitting on. `link`, like
        `Deselect all` — furniture for the selection, not verbs acting on it.
      */
      id: 'select-all',
      label: 'Select all',
      variant: 'link',
      onClick: onSelectAll,
      disabled: filteredCount === 0 || selectedCount === filteredCount,
      title:
        filteredCount === 0
          ? 'No groups match the current filter'
          : selectedCount === filteredCount
            ? `All ${filteredCount} groups matching the filter are already selected`
            : 'Select every group the current filter matches',
      priority: 'pinned' as const,
    },
    ...(selectedCount >= 2 && selectedCount <= 5
      ? [
          {
            id: 'compare',
            label: 'Compare',
            icon: 'chart' as const,
            onClick: onCompare,
            // The label carries no count, so the `title` — which is also the
            // accessible description — names what the verb would act on.
            title: `Compare the ${selectedCount} selected groups`,
          },
        ]
      : []),

    /*
      Behind **More** from the start, under the flat export rule: an export
      forwards to the Export tab rather than producing a file in place, so it is
      `tier` everywhere except where it is a rung's `primary`. It spills into the
      strip's one tier — the register grows no disclosure of its own.

      The tier's other reason, consequence, has no occupant here today: a verb
      that changes membership with no symmetric undo starts here, never in the
      row.
    */
    ...(selectedCount > 0
      ? [
          {
            id: 'export-selection',
            label: 'Export',
            icon: 'download' as const,
            onClick: onExportSelection,
            title: `Export the ${selectedCount} selected ${selectedCount === 1 ? 'group' : 'groups'}`,
            priority: 'tier' as const,
          },
        ]
      : []),
  ];

  return (
    <ActionBar
      ariaLabel="Actions for the groups list"
      actions={actions}
      subRow={search}
      register={{ ariaLabel: 'Selection actions for the groups list', actions: registerActions }}
      testId="groups-list-action-bar"
    />
  );
};

export default GroupsListActionBar;
