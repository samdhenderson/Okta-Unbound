/**
 * @module sidepanel/components/members/memberFacts
 * @description Builds the fact rows a member row's disclosure lists: browseable profile
 * attributes and lifecycle dates.
 *
 * @remarks
 * - Pure: no React and no I/O.
 * - The lifecycle rows come from `users/profileAttributes`' `lifecycleAttributes`, so the member
 *   row and the user page share labels and order.
 */
import type { OktaUser } from '../../../shared/types';
import { lifecycleAttributes } from '../users/profileAttributes';
import { EXCLUDED_ATTRIBUTES, dimensionTitle } from './memberAnalytics';
import type { MemberFact } from './MemberFactList';

/**
 * The member's browseable profile attributes: the same set the composition facets offer, so a
 * value that looks wrong in a row can be filtered on.
 *
 * @returns Facts with a non-empty scalar value, key-sorted.
 */
export function browseableAttributes(user: OktaUser): MemberFact[] {
  const profile = user.profile as Record<string, unknown>;
  return Object.entries(profile)
    .filter(([key]) => !EXCLUDED_ATTRIBUTES.has(key))
    .map(([key, raw]): [string, string] => {
      if (typeof raw === 'string') return [key, raw.trim()];
      if (typeof raw === 'number' || typeof raw === 'boolean') return [key, String(raw)];
      // Objects, arrays and null have no scalar rendering here, and inventing
      // one ("[object Object]") would read as a real value.
      return [key, ''];
    })
    .filter(([, value]) => value !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => ({ key, label: dimensionTitle(key), value, mono: true }));
}

/**
 * The lifecycle dates Okta returned for this member. An unset date gets no row,
 * except `lastLogin: null`, which is Okta's answer "never" and says so.
 */
export function lifecycleFacts(user: OktaUser): MemberFact[] {
  return lifecycleAttributes(user).flatMap((attribute): MemberFact[] => {
    if (!attribute.isEmpty) {
      return [{ key: attribute.key, label: attribute.label, value: attribute.value }];
    }
    if (attribute.name === 'lastLogin' && attribute.raw === null) {
      return [{ key: attribute.key, label: attribute.label, value: 'Never' }];
    }
    return [];
  });
}
