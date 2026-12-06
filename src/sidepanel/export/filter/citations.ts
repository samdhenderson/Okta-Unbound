/**
 * @module sidepanel/export/filter/citations
 * @description The documentation each filterable attribute/operator pair stands on.
 *
 * @remarks
 * - A descriptor may declare an operator for an attribute only with one of these citations
 *   attached (`FilterField.operators` maps operator to citation), so the builder never
 *   offers a pair Okta has not documented for that endpoint. Okta can answer an
 *   unsupported filter with a 200 and every row, which looks like a real match on screen,
 *   so a pair without a citation is withheld, not guessed.
 * - Every citation quotes the endpoint's own `search`/`q` parameter description, or one of
 *   its own worked examples, in Okta's management OpenAPI spec
 *   (`github.com/okta/okta-management-openapi-spec`,
 *   `dist/current/management-minimal.yaml`), read 2026-11-25.
 * - Where an endpoint's operator sentence ("sw, eq, and co") and its own examples
 *   (`created lt "..."`) disagree, the example is cited for exactly the attribute and
 *   operator it shows and nothing wider.
 */

/** The spec every citation below is read from. */
const SPEC = 'okta-management-openapi-spec, management-minimal.yaml';

/** `GET /api/v1/users` `search`: the operator sentence. */
export const USERS_SEARCH_OPERATORS = `${SPEC}: listUsers search — "Searches for users can be filtered by the following operators: sw, eq, and co" over "any user profile attribute, including custom-defined attributes"`;

/** `GET /api/v1/users` `search`: where `co` is allowed. */
export const USERS_SEARCH_CONTAINS = `${SPEC}: listUsers search — "You can only use co with these select user profile attributes: profile.firstName, profile.lastName, profile.email, and profile.login"`;

/** `GET /api/v1/users` `search`: `status eq` example. */
export const USERS_SEARCH_STATUS_EQ = `${SPEC}: listUsers search — example searchByStatus, status eq "STAGED"`;

/** `GET /api/v1/users` `search`: `created lt` example. */
export const USERS_SEARCH_CREATED_LT = `${SPEC}: listUsers search — example searchByProfileDepartmentCreatedAndStatus, created lt "2014-01-01T00:00:00.000Z"`;

/** `GET /api/v1/users` `search`: `lastUpdated gt` example. */
export const USERS_SEARCH_LAST_UPDATED_GT = `${SPEC}: listUsers search — example searchByLastUpdatedAfterDate, lastUpdated gt "2014-01-01T00:00:00.000Z"`;

/** `GET /api/v1/groups` `search`: the operator sentence. */
export const GROUPS_SEARCH_OPERATORS = `${SPEC}: listGroups search — "Searches for groups can be filtered by the following operators: sw, eq, and co" over "any group profile attribute" and type`;

/** `GET /api/v1/groups` `search`: where `co` is allowed. */
export const GROUPS_SEARCH_CONTAINS = `${SPEC}: listGroups search — "You can only use co with these select profile attributes: profile.name and profile.description"`;

/** `GET /api/v1/groups` `search`: `created lt` example. */
export const GROUPS_SEARCH_CREATED_LT = `${SPEC}: listGroups search — example searchByIdTypeAndCreationDate, created lt "2014-01-01T00:00:00.000Z"`;

/** `GET /api/v1/groups` `search`: `lastMembershipUpdated gt` example. */
export const GROUPS_SEARCH_MEMBERSHIP_GT = `${SPEC}: listGroups search — example searchByLastMembershipUpdatedAfterDate, lastMembershipUpdated gt "2024-01-01T00:00:00.000Z"`;

/** `GET /api/v1/devices` `search`: `status eq` example. */
export const DEVICES_SEARCH_STATUS_EQ = `${SPEC}: listDevices search — example FilterByDeviceStatus, status eq "ACTIVE"`;

/** `GET /api/v1/devices` `search`: `profile.displayName eq` example. */
export const DEVICES_SEARCH_NAME_EQ = `${SPEC}: listDevices search — example FilterByDeviceDisplayName, profile.displayName eq "Bob"`;

/** `GET /api/v1/devices` `search`: `profile.platform eq` example. */
export const DEVICES_SEARCH_PLATFORM_EQ = `${SPEC}: listDevices search — example FilterByDevicePlatform, profile.platform eq "WINDOWS"`;

/** `GET /api/v1/devices` `search`: where `co` is allowed. */
export const DEVICES_SEARCH_CONTAINS = `${SPEC}: listDevices search — "You can only use co with these select device profile attributes: profile.displayName, profile.serialNumber, profile.imei, profile.meid, profile.udid, and profile.sid"`;

/** `GET /api/v1/devices` `search`: `lastUpdated gt` example. */
export const DEVICES_SEARCH_LAST_UPDATED_GT = `${SPEC}: listDevices search — example FilterByLastUpdatedTime, lastUpdated gt "2024-12-23T00:00:00.000Z"`;

/** `GET /api/v1/apps` `q`. */
export const APPS_Q = `${SPEC}: listApplications q — "Searches for apps with name or label properties that starts with the q value using the startsWith operation"`;
