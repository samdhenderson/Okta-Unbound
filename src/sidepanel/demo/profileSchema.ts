/**
 * @module sidepanel/demo/profileSchema
 * @description The demo org's user profile schema, as Okta would answer
 * `GET /api/v1/meta/schemas/user/default`.
 *
 * The Profile pane's edit gate is deny-by-default (`profileEditability`), so an
 * org that answers `null` here has every attribute locked and never shows
 * `Edit`. The Users chapter turns on correcting a mis-typed attribute, so the
 * schema is fixture data rather than an absence.
 *
 * Every property declares `master: { type: 'OKTA' }`. `PROFILE_MASTER` would
 * unlock only once the user's app walk completed and found no profile source,
 * making the chapter depend on a race the camera cannot see — and no demo app
 * carries `features: ['PROFILE_MASTERING']`, so there is no profile source here.
 *
 * `login` stays locked on camera by the account-mastering check, which finds no
 * `credentials.provider` on a demo user and refuses on those grounds.
 *
 * Fake org data only: no real attribute names beyond Okta's documented base set,
 * no values, no org identifiers.
 */
import type { OktaUserProfileSchema, OktaUserSchemaProperty } from '../../shared/schemas/okta';

/** A writable string attribute, mastered by Okta. The shape most of the base set takes. */
const text = (title: string, required = false): OktaUserSchemaProperty => ({
  title,
  type: 'string',
  mutability: 'READ_WRITE',
  required,
  master: { type: 'OKTA' },
});

/** A writable attribute with a fixed set of labelled values. Renders as a select. */
const choice = (title: string, values: readonly string[]): OktaUserSchemaProperty => ({
  title,
  type: 'string',
  mutability: 'READ_WRITE',
  required: false,
  enum: [...values],
  master: { type: 'OKTA' },
});

/**
 * Okta's base profile attributes, as this org defines them — a subset, because a
 * Profile pane of thirty blanks reads as an empty account. `manager` and
 * `mobilePhone` are carried but empty on purpose: an attribute the org defines
 * and nobody filled in is a real state, distinct from one the schema never
 * mentioned.
 */
const BASE: Record<string, OktaUserSchemaProperty> = {
  login: {
    title: 'Username',
    type: 'string',
    mutability: 'READ_WRITE',
    required: true,
    master: { type: 'OKTA' },
  },
  email: text('Primary email', true),
  secondEmail: text('Secondary email'),
  firstName: text('First name', true),
  lastName: text('Last name', true),
  displayName: text('Display name'),
  title: text('Title'),
  userType: text('User type'),
  department: text('Department'),
  organization: text('Organization'),
  manager: text('Manager'),
  mobilePhone: text('Mobile phone'),
  city: text('City'),
  state: text('State'),
  countryCode: choice('Country code', ['US', 'GB', 'DE', 'IE', 'CA', 'AU']),
};

/**
 * The org's own attributes. `employeeType` is not in Okta's base set and the
 * demo org's rules key on it (`RULE_FED`'s contractor exclusions). Declared as a
 * choice so the pane renders a select, putting "picked from a list" on camera
 * beside `department`, which is typed freely — which is how the chapter's typo
 * happened.
 */
const CUSTOM: Record<string, OktaUserSchemaProperty> = {
  employeeType: choice('Employee type', ['FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'INTERN']),
};

/** The whole schema, in the shape `oktaUserProfileSchemaSchema` validates. */
export const DEMO_USER_PROFILE_SCHEMA: OktaUserProfileSchema = {
  id: 'https://example.okta.com/meta/schemas/user/default',
  name: 'user',
  definitions: {
    base: { id: '#base', type: 'object', properties: BASE, required: ['login'] },
    custom: { id: '#custom', type: 'object', properties: CUSTOM, required: [] },
  },
};
