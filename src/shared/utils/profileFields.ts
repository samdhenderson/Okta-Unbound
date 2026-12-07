/**
 * @module shared/utils/profileFields
 * @description Splits an Okta user profile into the standard fields the Users tab renders
 * explicitly and the custom attributes, and drops the security-sensitive keys.
 *
 * @remarks
 * - Any consumer that renders custom attributes must go through {@link getCustomProfileFields},
 *   which applies the security filter.
 * - The excluded keys (security and recovery questions and answers, passwords, credentials)
 *   are never rendered.
 *
 * @see docs/security.md
 */

/** Security-sensitive profile field names that must never be rendered in the UI. */
export const EXCLUDED_PROFILE_FIELDS = new Set([
  'securityQuestion',
  'securityQuestionAnswer',
  'security_question',
  'security_answer',
  'recoveryQuestion',
  'recoveryAnswer',
  'recovery_question',
  'recovery_answer',
  'password',
  'credentials',
]);

/** A field name reduced to what the exclusion compares: lower case, no underscores. */
function normalizeFieldName(key: string): string {
  return key.toLowerCase().replace(/_/g, '');
}

const EXCLUDED_NORMALIZED = new Set([...EXCLUDED_PROFILE_FIELDS].map(normalizeFieldName));

/**
 * Profile keys the Users tab already renders in dedicated sections (Account,
 * Organization, Contact, Preferences, identity header). Anything not in this set,
 * and not excluded, is treated as a custom attribute.
 */
export const STANDARD_PROFILE_FIELDS = new Set([
  'login',
  'email',
  'firstName',
  'lastName',
  'secondEmail',
  'mobilePhone',
  'primaryPhone',
  'streetAddress',
  'city',
  'state',
  'zipCode',
  'countryCode',
  'department',
  'title',
  'manager',
  'managerId',
  'division',
  'organization',
  'costCenter',
  'employeeNumber',
  'userType',
  'locale',
  'timezone',
  'genderPronouns',
]);

/**
 * Whether a profile key is {@link EXCLUDED_PROFILE_FIELDS security-sensitive} and
 * must never be surfaced in the UI. Compared case-insensitively, ignoring underscores.
 * Single source of truth for the exclusion, so every consumer (custom attributes
 * and the "All attributes" view) stays in sync.
 */
export function isExcludedProfileField(key: string): boolean {
  return EXCLUDED_NORMALIZED.has(normalizeFieldName(key));
}

/**
 * Return the non-standard, non-excluded, non-empty profile entries to render as
 * "Custom Attributes".
 *
 * @param profile - The user's Okta profile object.
 * @returns `[key, value]` pairs for every field that is not a standard field,
 *   not a {@link isExcludedProfileField security-sensitive} field, and whose
 *   value is not `null`/`undefined`/`''`.
 */
export function getCustomProfileFields(profile: Record<string, unknown>): Array<[string, unknown]> {
  return Object.entries(profile).filter(
    ([key, value]) =>
      !STANDARD_PROFILE_FIELDS.has(key) &&
      !isExcludedProfileField(key) &&
      value !== null &&
      value !== undefined &&
      value !== '',
  );
}

/**
 * Okta's base user-profile attributes, in the order Okta's own documentation
 * lists them.
 *
 * **Fallback only.** The authoritative list is the org's own schema
 * (`getUserProfileSchema`), which carries titles, types, mutability, and the
 * org's custom attributes. Use this only when that call returns `null`, so the
 * inventory still shows every base attribute rather than collapsing to the keys
 * present on one profile.
 *
 * Not filtered here: consumers must still run every key through
 * {@link isExcludedProfileField}.
 */
export const BASE_PROFILE_ATTRIBUTES: readonly string[] = [
  'login',
  'email',
  'secondEmail',
  'firstName',
  'lastName',
  'middleName',
  'honorificPrefix',
  'honorificSuffix',
  'displayName',
  'nickName',
  'profileUrl',
  'title',
  'userType',
  'department',
  'division',
  'organization',
  'costCenter',
  'employeeNumber',
  'manager',
  'managerId',
  'primaryPhone',
  'mobilePhone',
  'streetAddress',
  'city',
  'state',
  'zipCode',
  'countryCode',
  'postalAddress',
  'preferredLanguage',
  'locale',
  'timezone',
] as const;
