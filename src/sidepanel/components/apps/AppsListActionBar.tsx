/**
 * @module sidepanel/components/apps/AppsListActionBar
 * @description The applications-list rung's action strip: a search row and nothing else.
 *
 * @remarks
 * - Follows `UserActionBar`'s reference shape, with two differences. Its `actions` row is
 *   empty, because Applications is read-only and the tab declares no write anywhere. It passes
 *   no `register`, because the rung has no selection verb, so the second row would be reserved
 *   padding above nothing.
 * - `Select all` and `Deselect all` are furniture rather than verbs, and they live on
 *   {@link sidepanel/components/apps/AppsListPanel}'s `ListCountRow`, beside the figures they
 *   act on. The register exists to stop a selection verb popping into the band under the
 *   pointer that ticked a row; with no such verb there is nothing to protect, and the row is
 *   added back the day one is declared.
 * - The enumeration `docs/action-bars.md` asks for, every verb this rung could offer and the
 *   question each one fails today:
 *   - **Export**: `apps` is a real export descriptor, but it is reachable only from the Export
 *     hub. Deep-linking it needs an `ExportRequest` threaded through `App.tsx`, which is a
 *     different concern from where the selection controls live.
 *   - **Reload**: already the rung's answer to the app-level refresh control
 *     (`useRefreshSubject`) and the empty state's own prompt. A refresh is never `primary`,
 *     and a second copy of it in the row would be a third way to ask for the same walk.
 *   - **Open in Okta**: per app, not per rung. It is a real `<a>` on the row, and a descriptor
 *     carries no `href`.
 *   - Every lifecycle verb (activate, deactivate, assign, unassign): this tab holds no write
 *     operation to wire one to. An `ActionDescriptor` with no handler is never declared.
 * - No label here carries a count. `AppsListPanel`'s `ListCountRow`, above the rows, is the one
 *   place either number is written. What a control takes is named in its `title`, which is
 *   also its accessible description.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import { ActionBar } from '../shared';

/** Props for {@link AppsListActionBar}. */
export interface AppsListActionBarProps {
  /**
   * The rung's search and filter disclosure, rendered inside the band beneath
   * the (empty) action row so the controls and the list dock as one surface.
   */
  search?: React.ReactNode;
}

/**
 * The applications-list action strip: search in the sub-row, no page verbs, and
 * no selection register.
 *
 * @example
 * ```tsx
 * <AppsListActionBar search={<AppsToolbar {...toolbar} />} />
 * ```
 */
const AppsListActionBar: React.FC<AppsListActionBarProps> = ({ search }) => (
  <ActionBar
    ariaLabel="Actions for the applications list"
    // Empty by declaration, not by accident — see the module doc's enumeration.
    actions={[]}
    subRow={search}
    testId="apps-list-action-bar"
  />
);

export default AppsListActionBar;
