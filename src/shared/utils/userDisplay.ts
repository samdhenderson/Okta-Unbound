/**
 * @module shared/utils/userDisplay
 * @description Presentation helpers for rendering an Okta user: display name,
 * avatar initials, and a stable avatar hue.
 */

import type { OktaUser } from '../types';

/**
 * Display name for an Okta user: "First Last", falling back to login, then email,
 * then the literal `'User'`.
 *
 * @remarks
 * - Not consolidated with `memberAnalytics.memberFullName`, which falls back to
 *   `name || login || ''` rather than `name || login || email || 'User'`. A swap
 *   would change rendered text.
 *
 * @returns A non-empty display string.
 */
export const userDisplayName = (user: OktaUser): string => {
  const name = `${user.profile.firstName || ''} ${user.profile.lastName || ''}`.trim();
  return name || user.profile.login || user.profile.email || 'User';
};

/**
 * Two-letter initials for an avatar, derived from first/last name, else the
 * first two characters of login/email, upper-cased.
 *
 * @returns Up to two upper-cased characters; `'?'` when no source is available.
 */
export const initialsOf = (user: OktaUser): string => {
  const first = (user.profile.firstName || '').trim();
  const last = (user.profile.lastName || '').trim();
  if (first || last) {
    return `${first[0] || ''}${last[0] || ''}`.toUpperCase() || '?';
  }
  const fallback = user.profile.login || user.profile.email || '?';
  return fallback.slice(0, 2).toUpperCase();
};

/**
 * Deterministic hue (0–359) derived from a user id, so avatar colors stay
 * consistent across renders: a `* 31` rolling hash mod 360. The exact arithmetic
 * is a rendering contract for the avatar gradient, so do not "simplify" it.
 *
 * @returns An integer hue in the range 0–359.
 */
export const hueFromId = (id: string): number => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 360;
};
