/**
 * @module sidepanel/components/policies/PolicyActionBar
 * @description The policy rung's action strip. On a read-only rung, no strip at all.
 *
 * @remarks
 * - Every detail rung wraps the shared `ActionBar` in an `<Entity>ActionBar` (`UserActionBar`
 *   is the reference shape), so the day this rung gains a page verb it lands here and nowhere
 *   else.
 * - The descriptor array is empty, and an empty strip is not drawn: `ActionBar` would render a
 *   band of padding above nothing, so this returns `null`.
 * - **Activate, deactivate, edit, delete** are absent. The Auth Policies tab holds no write
 *   operation, by design, and an `ActionDescriptor` with no handler is never declared.
 * - **Export** is absent. The Export tab's Auth Policies descriptor is org-wide, with no
 *   policy-scoped mode to forward to.
 * - **Open in Okta** is absent. The Admin Console has no per-policy route this panel can build
 *   (`OktaAdminTarget` has no policy kind). **Refresh** is answered by the app-level refresh
 *   control, never a page verb.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import { ActionBar, type ActionDescriptor } from '../shared';

/** Props for {@link PolicyActionBar}. */
export interface PolicyActionBarProps {
  /** The policy's display name, for the strip's accessible name. */
  policyName: string;
}

/**
 * The policy rung's page verbs. None exist, so nothing renders.
 *
 * @example
 * ```tsx
 * <PolicyActionBar policyName="Any two factors" />
 * ```
 */
const PolicyActionBar: React.FC<PolicyActionBarProps> = ({ policyName }) => {
  const actions: ActionDescriptor[] = [];
  if (actions.length === 0) return null;
  return (
    <ActionBar
      ariaLabel={`Actions for ${policyName}`}
      actions={actions}
      testId="policy-action-bar"
    />
  );
};

export default PolicyActionBar;
