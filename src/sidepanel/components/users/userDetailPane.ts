/**
 * @module sidepanel/components/users/userDetailPane
 * @description The names of a user detail rung's panes, on their own so the
 * navigation layer can address a pane without importing the hook that loads
 * them.
 */

/** Which pane of the user-detail rung is on screen. */
export type UserDetailPane = 'groups' | 'apps' | 'profile' | 'activity';
