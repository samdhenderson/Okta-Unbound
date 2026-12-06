/**
 * @module sidepanel/components/policies/PoliciesListActionBar
 * @description The auth-policies rung's action strip: a search sub-row, and nothing else.
 *
 * @remarks
 * - Follows `UserActionBar`'s reference shape with an empty `actions` row, because this tab is
 *   read-only: its `useOktaApi` operations are reads and it renders no mutation affordance.
 *   `ActionBar` draws no row when there is nothing in it.
 * - This rung has no selection register, because it has no selection verb. *Select all* and
 *   *Deselect all* stand beside the figure they act on, in `PoliciesListPanel`'s count row
 *   ({@link module:sidepanel/components/shared/ListCountRow}). A register would be an empty
 *   measured row holding space for nothing: that row exists to stop a selection verb popping
 *   into the band on the first tick.
 * - No label here carries a count. `PoliciesListPanel`'s count row states both numbers once,
 *   above the rows.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import { ActionBar } from '../shared';

/** Props for {@link PoliciesListActionBar}. */
export interface PoliciesListActionBarProps {
  /**
   * The rung's search field, rendered inside the band beneath the (empty) action row so the
   * controls and the list dock as one surface.
   */
  search?: React.ReactNode;
}

/**
 * The auth-policies action strip: search in the sub-row, no page verbs, and no selection
 * register.
 *
 * @remarks
 * The verbs this rung could offer (`docs/action-bars.md` asks for the list), and the question
 * each one fails today:
 *
 * - **Export**: `auth-policies` is a real export descriptor, reachable only from the Export
 *   hub. Deep-linking it needs an `ExportRequest` threaded through `App.tsx`, a separate
 *   concern from this strip.
 * - **Reload**: already wired twice over, as this rung's answer to the app-level refresh
 *   control and as the empty state's own load prompt. A refresh is never `primary`.
 * - **Activate, deactivate or edit a policy**: absent by design. The tab is read-only and
 *   holds no write operation to wire, and `AuthPoliciesTab.test` asserts no control anywhere
 *   names one.
 * - **Compare selected policies**: the one verb that would earn a register here. No
 *   comparison view exists to open, and `docs/action-bars.md` forbids declaring a descriptor
 *   with no wired handler. The register returns with the verb.
 */
const PoliciesListActionBar: React.FC<PoliciesListActionBarProps> = ({ search }) => (
  <ActionBar
    ariaLabel="Actions for the auth policies list"
    // Empty by declaration, not by accident — see the component doc's enumeration.
    actions={[]}
    subRow={search}
    testId="policies-list-action-bar"
  />
);

export default PoliciesListActionBar;
