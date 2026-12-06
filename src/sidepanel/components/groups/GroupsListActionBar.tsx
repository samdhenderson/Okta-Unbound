/**
 * @module sidepanel/components/groups/GroupsListActionBar
 * @description The groups-list rung's action strip.
 *
 * @remarks
 * - There are two rows because there are two kinds of verb: a page-scoped `actions` row whose
 *   object is the whole filtered rung, and a selection-scoped `register` rendered as the
 *   band's last row on the same white surface. Verbs are buttons at `sm`; the register runs
 *   one size down at `xs`.
 * - The register holds selection verbs only: *Compare*, and *Export* in the tier. `Select all`
 *   and `Deselect all` are furniture, not verbs. They live on the rung's count row,
 *   {@link sidepanel/components/shared/ListCountRow}, which
 *   {@link sidepanel/components/groups/GroupsListPanel} renders directly above the rows they
 *   tick.
 * - Where a set of controls varies with the selection size, the leading position holds a
 *   control whose worst outcome is another click. The register's leading control is
 *   `Compare`, which opens a modal, and a verb that writes with no symmetric undo starts in
 *   the tier rather than being appended to the row.
 * - The register is passed in every state, empty or not. The row holds its space so the first
 *   tick adds controls to a row that already exists, and the tier region holds its space the
 *   same way.
 * - No label carries a count. `ListCountRow` is the one place either number is written
 *   (*Showing 50 of 128 · 3 selected*). What a verb takes is named in its `title`, which is
 *   also its accessible description.
 * - `subRow` puts the rung's search field inside the band, under the verbs, so the two dock
 *   as one sticky surface. The strip declares verbs only: every control it renders
 *   navigates, opens a modal, or performs an operation.
 *
 * @see docs/action-bars.md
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
  /** Number of currently selected groups, the gate on every register verb. */
  selectedCount: number;
  /** Number of groups after filtering, the gate on *Export list*. */
  filteredCount: number;
  /** Opens the comparison modal (offered only for 2–5 selections). */
  onCompare: () => void;
  /**
   * Opens the Export tab on the ticked groups. Omitted, *Export* is omitted
   * rather than shipped disabled.
   */
  onExportSelection?: () => void;
  /**
   * Opens the Export tab scoped to exactly the groups the filter left on screen.
   * Omitted, *Export list* is omitted rather than shipped disabled.
   */
  onExportGroupsList?: () => void;
}

/**
 * The groups-list action strip.
 *
 * This rung has no verb that acts on the whole page: everything it offers
 * navigates, opens a modal, or produces an export. So *Export list* holds
 * `primary`: the one control present in every state whose object is what the
 * reader is looking at. Every other export, including *Export*, is `tier`.
 * A refresh is never `primary`.
 *
 * Selection-scoped verbs are **omitted** below their threshold rather than
 * shipped disabled. *Export list* is the one deliberate exception: it acts on
 * the filter, so at zero rows it is a wired verb with an empty result, and it
 * carries the reason as `unavailableReason`: `aria-disabled`, so Tab still lands
 * on it and the reason is announced.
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
  onCompare,
  onExportSelection,
  onExportGroupsList,
}) => {
  /*
    The page-scoped row: verbs whose object is the whole filtered rung. Nothing
    on this rung acts on the whole page — the search field and filters act on the
    filter, the count row's controls on what is ticked, a row on one group —
    which is why the export holds `primary` here and nowhere else. A future
    *Create group* would take it, and `Export list` would move to `tier`.
  */
  const actions: ActionDescriptor[] = onExportGroupsList
    ? [
        {
          // The rung's `primary` — see the component doc. `primary` implies
          // `pinned`, so it never leaves the row.
          id: 'export-list',
          label: 'Export list',
          icon: 'download',
          variant: 'primary',
          onClick: onExportGroupsList,
          ...(filteredCount === 0
            ? {
                unavailableReason:
                  'No groups match the current filter, so there is nothing to export',
              }
            : {}),
          title:
            filteredCount === 0
              ? 'No groups match the current filter, so there is nothing to export'
              : 'Export the current groups list as CSV',
        },
      ]
    : [];

  /*
    The selection register: verbs whose object is the ticked rows. The two
    selection controls are not here — they are furniture and sit on the count row
    above the list — so everything below acts on the selection. It is still
    passed to the strip in every state, empty included: see the module doc.
  */
  const registerActions: ActionDescriptor[] = [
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
    ...(selectedCount > 0 && onExportSelection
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
