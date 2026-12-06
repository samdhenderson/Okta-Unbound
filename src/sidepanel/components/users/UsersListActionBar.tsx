/**
 * @module sidepanel/components/users/UsersListActionBar
 * @description The Users search rung's action strip: the search field as its sub-row, and one
 * verb that opens the org-wide report of who was refused or locked out today.
 *
 * @remarks
 * - Follows `UserActionBar`'s reference shape. The search rides in `subRow`, as on every other
 *   list rung, so the field and the results beneath it dock as one surface.
 * - *View refusals and lockouts* pushes the report's own rung on the Users view stack. It
 *   navigates and reads nothing (the report reads the System Log only when its own read button
 *   is pressed), so it is a `secondary` verb in the row, never `primary`, and it carries no open
 *   state, as `RulesListActionBar`'s *View duplicates* does not. It is declared only when the
 *   host wires a handler.
 * - This rung has no `primary`, which is a real answer rather than a gap to fill. It passes no
 *   `register`: a result row can be ticked for the panel-wide selection, but the rung declares no
 *   verb of its own over what is ticked.
 * - The enumeration that `docs/action-bars.md` asks for is tabulated on
 *   {@link UsersListActionBar}.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import { ActionBar, type ActionDescriptor } from '../shared';

/** Props for {@link UsersListActionBar}. */
export interface UsersListActionBarProps {
  /**
   * The rung's search field, rendered inside the band beneath the verbs so the
   * controls and the results dock as one surface.
   */
  search?: React.ReactNode;
  /**
   * Push the rung holding the org-wide report of who was refused or locked out
   * today. Omitted, the verb is omitted.
   */
  onOpenReport?: () => void;
  /**
   * Whether the band docks under the page header as it scrolls. Defaults to `true`;
   * the user guide passes `false`, since its page has no header to dock under.
   */
  sticky?: boolean;
}

/**
 * The Users search rung's action strip.
 *
 * Every verb this rung could offer, and the question each one fails for `primary`:
 *
 * | Candidate                                   | Fails                                        |
 * | ------------------------------------------- | -------------------------------------------- |
 * | The search field, its Clear                 | object is the query, not the rung            |
 * | *View refusals and lockouts*                | navigates to a rung; commits nothing         |
 * | A result row (open a user)                  | object is one user, and it navigates         |
 * | Ticking result rows                         | furniture for the panel-wide selection       |
 * | Export, lifecycle verbs, Add to group       | declared on `UserActionBar`, the detail rung |
 *
 * @example
 * ```tsx
 * <UsersListActionBar
 *   search={<UserSearchBar … />}
 *   onOpenReport={() => openReport('sign-in-trouble')}
 * />
 * ```
 */
const UsersListActionBar: React.FC<UsersListActionBarProps> = ({
  search,
  onOpenReport,
  sticky = true,
}) => {
  const actions: ActionDescriptor[] = onOpenReport
    ? [
        {
          id: 'open-sign-in-trouble',
          // Verb-led, as *View duplicates* is; the page it opens keeps the title.
          label: 'View refusals and lockouts',
          icon: 'lock',
          variant: 'secondary',
          priority: 'flex',
          onClick: onOpenReport,
          title:
            'Who was refused at sign-in or MFA, or locked out, across the org today. Opening it reads nothing.',
        },
      ]
    : [];

  return (
    <ActionBar
      ariaLabel="Actions for the user search"
      actions={actions}
      subRow={search}
      testId="users-list-action-bar"
      sticky={sticky}
    />
  );
};

export default UsersListActionBar;
