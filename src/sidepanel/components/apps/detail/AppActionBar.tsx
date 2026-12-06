/**
 * @module sidepanel/components/apps/detail/AppActionBar
 * @description The app detail rung's action strip. Today it has no verbs, so it renders
 * nothing.
 *
 * @remarks
 * - Every detail rung wraps the shared `ActionBar` in an `<Entity>ActionBar` (`UserActionBar`
 *   is the reference shape), so a future page verb lands here and nowhere else.
 * - The descriptor array is empty and an empty strip is not drawn, because `ActionBar` would
 *   render a band of padding above nothing. This returns `null`.
 * - **Open in Okta** is left out: the panel's address bar already offers it, built from the
 *   header's descriptor. **Refresh** is left out: the app-level refresh control
 *   (`useRefreshSubject`) answers it, and a refresh is never a page verb.
 * - **Count people** belongs to the Access summary it completes. **Convert individual
 *   assignments** and **add people to a group** each act on one group a Profiles scan found,
 *   so they live in that group's row in the Profiles pane.
 * - **Activate / deactivate** and **assign / unassign** are left out: the Apps tab holds no
 *   write operation to wire one to, and an `ActionDescriptor` with no handler is never
 *   declared.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import { ActionBar, type ActionDescriptor } from '../../shared';

/** Props for {@link AppActionBar}. */
export interface AppActionBarProps {
  /** The app's display label, for the strip's accessible name. */
  appLabel: string;
}

/**
 * The app rung's page verbs. None exist yet, so nothing renders.
 *
 * @example
 * ```tsx
 * <AppActionBar appLabel="Acme CRM" />
 * ```
 */
const AppActionBar: React.FC<AppActionBarProps> = ({ appLabel }) => {
  // Empty by declaration, not by accident. Each candidate and the question it fails
  // (docs/action-bars.md):
  // - Open in Okta: duplicates the address bar's handoff (not a page verb).
  // - Refresh: answered by the app-level refresh control (never a page verb).
  // - Count people: section-scoped to the Access summary (fails Q1, whole-rung object).
  // - Export: no app-scoped export descriptor exists to forward to (no handler).
  // - Activate / deactivate, assign / unassign: no write is wired (no handler).
  // - Convert in Okta, Add N users to a group: section-scoped to a Profiles group (Q1).
  const actions: ActionDescriptor[] = [];
  if (actions.length === 0) return null;
  return (
    <ActionBar ariaLabel={`Actions for ${appLabel}`} actions={actions} testId="app-action-bar" />
  );
};

export default AppActionBar;
