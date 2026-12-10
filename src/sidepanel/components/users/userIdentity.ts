/**
 * @module sidepanel/components/users/userIdentity
 * @description Turns a user into the page header's identity descriptor.
 *
 * @remarks
 * - Pure by design: an `OktaUser` in, plain data out. No JSX and no `oktaOrigin`.
 * - The status always leads, a dot and the Admin Console's word for it. The page header draws
 *   no badge, so `Locked out` and `Deactivated` sit in the same place as `Active`, told apart
 *   by their `danger` tone and ink.
 *
 * @see docs/page-shell.md
 */
import type { OktaUser } from '../../../shared/types';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import { formatDateShort, getRelativeTime } from '../../../shared/utils/dateFormat';
import { userStatusVariant, userStatusWord } from '../shared/status';
import {
  summaryCount,
  type EntityIdentityDescriptor,
  type SummaryCount,
} from '../shared/identityDescriptor';

/** Options for {@link userIdentity}. */
export interface UserIdentityOptions {
  /**
   * How many groups the user belongs to, when the tab has already loaded them. Omitted
   * while memberships are still resolving, which drops the fact rather than showing a
   * misleading `0`.
   */
  groupCount?: number;
  /**
   * How many applications are assigned to the user, when the tab has already loaded them.
   * Omitted while the apps request is outstanding, since a user with no apps and a user
   * whose apps have not been fetched are different answers. The count must come from the
   * full assignment list, not a first-page count.
   */
  appCount?: number;
}

/**
 * When the user last signed in, as the lead's trait. A `null` last login is Okta's answer
 * "never", not a missing one, so it is stated; an absent one is left out.
 */
function lastSignIn(lastLogin: OktaUser['lastLogin']): string | null {
  if (lastLogin === undefined) return null;
  if (lastLogin === null) return 'Never signed in';
  const relative = getRelativeTime(lastLogin);
  return `Last sign-in ${relative ?? formatDateShort(lastLogin)}`;
}

/**
 * Build the header identity descriptor for a user.
 *
 * @remarks
 * - The lead is the status in the panel's words (`Password expired`), then when the user
 *   last signed in. The counts are groups, then apps, then the rules that grant membership.
 *   Created and the other lifecycle dates are the Profile pane's.
 * - Facts Okta has not reported are omitted rather than zeroed. `managedBy.rules` is absent
 *   until the membership analysis has run, and both counts are absent until their payload
 *   lands.
 *
 * @param user - The user being browsed.
 * @param options - The counts the tab has loaded.
 * @returns The descriptor the Users tab spreads onto `PageHeader`.
 *
 * @example
 * ```ts
 * userIdentity(user, { groupCount: memberships.length, appCount: apps?.length }).summary;
 * // → ● Active · Last sign-in 2 days ago  |  42 groups  7 apps
 * ```
 */
export function userIdentity(
  user: OktaUser,
  options: UserIdentityOptions = {},
): EntityIdentityDescriptor {
  const { groupCount, appCount } = options;

  const counts: SummaryCount[] = [];
  if (groupCount !== undefined) counts.push(summaryCount(groupCount, 'group'));
  if (appCount !== undefined) counts.push(summaryCount(appCount, 'app'));
  const managingRules = user.managedBy?.rules?.length ?? 0;
  if (managingRules > 0) counts.push(summaryCount(managingRules, 'membership rule'));

  const signIn = lastSignIn(user.lastLogin);

  return {
    key: user.id,
    name: userDisplayName(user),
    id: user.id,
    summary: {
      lead: {
        mark: { tone: userStatusVariant(user.status), text: userStatusWord(user.status) },
        traits: signIn ? [signIn] : [],
      },
      counts,
    },
    link: { type: 'user', id: user.id },
  };
}
