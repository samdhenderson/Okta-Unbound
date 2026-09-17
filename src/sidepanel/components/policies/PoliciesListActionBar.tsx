/**
 * @module sidepanel/components/policies/PoliciesListActionBar
 * @description The auth-policies rung's action strip.
 *
 * Follows `UserActionBar`'s reference shape with an **empty** `actions` row, for
 * the same reason `AppsListActionBar` does: this tab is read-only by design —
 * its `useOktaApi` operations are reads and it renders no mutation affordance
 * anywhere — so every verb it offers is selection-scoped and lives in the
 * register. `ActionBar` draws no row when there is nothing in it.
 *
 * The enumeration `docs/action-bars.md` asks for — every verb this rung could
 * offer, and the question each one fails today:
 *
 * - **Export** — `auth-policies` is a real export descriptor, reachable only
 *   from the Export hub. Deep-linking it needs an `ExportRequest` threaded
 *   through `App.tsx`, a separate concern from where the selection controls sit.
 * - **Reload** — already wired twice over: as this rung's answer to the
 *   app-level refresh control, and as the empty state's own load prompt. A
 *   refresh is never `primary`.
 * - **Activate / deactivate / edit a policy** — deliberately absent. The tab is
 *   read-only and holds no write operation to wire, and `AuthPoliciesTab.test`
 *   asserts no control anywhere names one.
 *
 * **No label here carries a count** — `PoliciesListPanel`'s `ListCountLine`
 * states both numbers once, above the rows. **Position one in the register is a
 * selection control**, `pinned`, so a future verb must be placed rather than
 * appended.
 */
import React from 'react';
import { ActionBar, type ActionDescriptor } from '../shared';

/** Props for {@link PoliciesListActionBar}. */
export interface PoliciesListActionBarProps {
  /**
   * The rung's search field, rendered inside the band beneath the (empty) action
   * row so the controls and the list dock as one surface.
   */
  search?: React.ReactNode;
  /**
   * How many policies are in the basket — including any ticked on another
   * screen. Drives only whether *Deselect all* is offered.
   */
  selectedCount: number;
  /** How many policies the current search matches — what *Select all* takes. */
  filteredCount: number;
  /**
   * Whether every currently searched policy is already picked. Passed rather
   * than derived from the two counts: the basket spans screens, so a partition
   * the same size as the search result is not evidence it holds the same
   * policies.
   */
  allFilteredSelected: boolean;
  /** Replaces the policy selection with every searched policy. */
  onSelectAll: () => void;
  /** Empties the policy partition, leaving other kinds' picks alone. */
  onDeselectAll: () => void;
}

/**
 * The auth-policies action strip: search in the sub-row, selection furniture in
 * the register, and no page verbs at all.
 */
const PoliciesListActionBar: React.FC<PoliciesListActionBarProps> = ({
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
            title: 'Clear every selected policy, including any picked on another screen',
            priority: 'pinned' as const,
          },
        ]
      : []),
    {
      /*
        Furniture, not a verb: disabled rather than omitted at the boundary, and
        never swapped for `Deselect all`. It holds position one whenever nothing
        is ticked, and a control that vanished there would hand that position to
        whatever followed.
      */
      id: 'select-all',
      label: 'Select all',
      variant: 'link',
      onClick: onSelectAll,
      disabled: filteredCount === 0 || allFilteredSelected,
      title:
        filteredCount === 0
          ? 'No policies match the current search'
          : allFilteredSelected
            ? `All ${filteredCount.toLocaleString()} policies matching the current search are already selected`
            : `Replace the policy selection with the ${filteredCount.toLocaleString()} policies matching the current search`,
      priority: 'pinned',
    },
  ];

  return (
    <ActionBar
      ariaLabel="Actions for the auth policies list"
      // Empty by declaration, not by accident — see the module doc's enumeration.
      actions={[]}
      subRow={search}
      register={{
        ariaLabel: 'Selection actions for the auth policies list',
        actions: registerActions,
      }}
      testId="policies-list-action-bar"
    />
  );
};

export default PoliciesListActionBar;
