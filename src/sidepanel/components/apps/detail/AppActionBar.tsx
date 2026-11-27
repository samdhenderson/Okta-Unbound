/**
 * @module sidepanel/components/apps/detail/AppActionBar
 * @description The app detail rung's action strip — today, no strip at all.
 *
 * Every detail rung wraps the shared `ActionBar` in an `<Entity>ActionBar`
 * (`docs/action-bars.md`; `UserActionBar` is the reference shape), so the day
 * the rung gains a page verb it lands here and nowhere else. Until then the
 * descriptor array is empty, and an empty strip is not drawn: `ActionBar` would
 * render a band of padding above nothing, so this returns `null`.
 *
 * The enumeration the doc asks for — every verb this rung could offer, and the
 * question each one fails today:
 *
 * - **Open in Okta** — the panel's address bar already offers it, built from
 *   the header's descriptor; a second copy here would be a duplicate.
 * - **Refresh** — the rung's answer to the app-level refresh control
 *   (`useRefreshSubject`). A refresh is never a page verb.
 * - **Count people** — section-scoped: it belongs to the Access summary it
 *   completes, not to the page.
 * - **Activate / deactivate, assign / unassign** — the Apps tab holds no write
 *   operation to wire one to. An `ActionDescriptor` with no handler is never
 *   declared.
 * - **Convert individual assignments, add people to a group** — section-scoped:
 *   each acts on one group a Profiles scan found, so each lives in that
 *   group's row in the Profiles pane (ADR-0023), not on the page strip.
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
