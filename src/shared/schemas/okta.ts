/**
 * @module shared/schemas/okta
 * @description Zod schemas validating untrusted Okta JSON at the content-script fetch
 * boundary. Reach for them when a response is about to be rendered or branched on.
 *
 * @remarks
 * - Prefer the `z.infer` types over hand-written `any`-laden interfaces.
 * - Schemas `.passthrough()` unknown fields, so the boundary never decides what the app is
 *   allowed to know.
 * - List schemas degrade rather than crash: {@link parseOktaList} drops a malformed row, which
 *   is why leniency (`.optional().catch(undefined)`) on a field is load-bearing.
 */

import { z } from 'zod';
import { createLogger } from '../utils/logger';

const log = createLogger('Schema');

/** Enum of valid Okta account lifecycle statuses. */
export const userStatusSchema = z.enum([
  'ACTIVE',
  'DEPROVISIONED',
  'SUSPENDED',
  'STAGED',
  'PROVISIONED',
  'RECOVERY',
  'LOCKED_OUT',
  'PASSWORD_EXPIRED',
]);

/**
 * An optional Okta profile string: present, absent, **or explicitly `null`**.
 *
 * `.nullish()` rather than `.optional()`. Okta sends `null`, not an omitted key, for an
 * attribute that exists in the org's profile schema but holds no value on this user, and
 * `z.string().optional()` accepts `undefined` while rejecting `null`. Because
 * {@link parseOktaList} drops a row that fails validation, one nulled optional attribute would
 * cost the caller the entire user.
 *
 * A null must degrade to "not reported", which every reader here already handles, rather than
 * deleting a person from a membership list. The transform normalizes `null` to `undefined` so
 * the output still matches the `OktaUser` domain type's `field?: string`.
 */
const optionalProfileText = z
  .string()
  .nullish()
  .transform((v) => v ?? undefined);

/**
 * A user's profile. Known fields are typed; unknown extra attributes are allowed
 * (Okta profiles are org-extensible) via `.passthrough()`.
 *
 * Every optional attribute uses {@link optionalProfileText}: see there for why
 * `.optional()` is banned on this object. The four required fields (`login`,
 * `email`, `firstName`, `lastName`) deliberately keep their strict `z.string()`:
 * they are non-optional on the `OktaUser` domain type and on every reader, so
 * loosening them is a typed contract change, not a validation fix.
 */
export const oktaProfileSchema = z
  .object({
    login: z.string(),
    email: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    secondEmail: optionalProfileText,
    mobilePhone: optionalProfileText,
    department: optionalProfileText,
    title: optionalProfileText,
    manager: optionalProfileText,
    managerId: optionalProfileText,
  })
  .passthrough();

/** A user from `GET /api/v1/users/{id}`: identity, status, and profile. */
export const oktaUserSchema = z.object({
  id: z.string(),
  status: userStatusSchema,
  created: z.string().optional(),
  // Nullable per Okta: `null` on a never-activated (STAGED/PROVISIONED) user.
  // `.optional()` here dropped every such member from a group's roster.
  activated: optionalProfileText,
  statusChanged: optionalProfileText,
  lastLogin: z.string().nullish(),
  lastUpdated: z.string().optional(),
  passwordChanged: z.string().nullish(),
  managedBy: z
    .object({
      rules: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
    })
    .optional(),
  /**
   * Account-level mastering. `provider.type` is `'OKTA'` when Okta owns the
   * credential, or `'ACTIVE_DIRECTORY'`/`'IMPORT'`/`'FEDERATION'` when an external
   * directory does, the signal that decides whether `login` is editable.
   *
   * Not `.passthrough()`, unlike its siblings here: Okta also returns
   * `credentials.password` and `recovery_question` on this object, and stripping
   * that credential material at the boundary is the point.
   */
  credentials: z
    .object({
      provider: z
        .object({
          type: z.string().optional(),
          name: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
  /**
   * The user's type, reduced to its id. Additive and optional: absent when Okta
   * sends none, and a malformed value is caught to `undefined` rather than
   * dropping the member, so no other parse of a user changes behaviour. The rule
   * preview's custom-type count reads it.
   */
  type: z.object({ id: z.string() }).optional().catch(undefined),
  profile: oktaProfileSchema,
});

/**
 * A group as returned by `GET /api/v1/groups/{id}`.
 *
 * The three timestamps are typed rather than left to `.passthrough()` because
 * `lastMembershipUpdated` is load-bearing (see `GroupSummary` in `shared/types`)
 * and a named field is reachable from TypeScript. All are `.nullish()`: Okta
 * documents none as required, and a never-modified group may omit
 * `lastMembershipUpdated` entirely.
 */
export const oktaGroupSchema = z
  .object({
    id: z.string(),
    // Spelled out rather than reusing `groupTypeSchema`, which is declared below
    // this point in the file and is therefore not yet initialised here.
    type: z.enum(['OKTA_GROUP', 'APP_GROUP', 'BUILT_IN']).optional(),
    created: z.string().nullish(),
    lastUpdated: z.string().nullish(),
    /** When the group's *membership* last changed, not its profile. */
    lastMembershipUpdated: z.string().nullish(),
    profile: z.object({
      name: z.string(),
      description: z.string().nullish(),
    }),
  })
  .passthrough();

/**
 * Okta's `GroupRuleStatus`, in full: a rule is `ACTIVE`, deliberately `INACTIVE`,
 * or `INVALID`: the state Okta reports when the rule stopped being evaluable,
 * e.g. its expression or target names a group that has since been deleted.
 * `INVALID` must stay in the enum: rejecting it would drop exactly the broken
 * rows the rules surface exists to show.
 */
export const groupRuleStatusSchema = z.enum(['ACTIVE', 'INACTIVE', 'INVALID']);

/**
 * A group rule as returned by `POST`/`GET /api/v1/groups/rules`. Only the fields
 * the consolidation flow relies on are typed; org-specific extras pass through.
 */
export const oktaGroupRuleSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    status: groupRuleStatusSchema,
    type: z.string().optional(),
    conditions: z
      .object({
        expression: z.object({ value: z.string(), type: z.string() }).partial().optional(),
        people: z.unknown().optional(),
      })
      .passthrough()
      .optional(),
    actions: z
      .object({
        assignUserToGroups: z.object({ groupIds: z.array(z.string()) }).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

/** Source classification for a group, mirroring the `GroupType` domain union. */
export const groupTypeSchema = z.enum(['OKTA_GROUP', 'APP_GROUP', 'BUILT_IN']);

/**
 * A user as it appears in a *list* response (search results, group membership).
 *
 * Identical to {@link oktaUserSchema} but `.passthrough()` at the top level, so
 * endpoint- or org-specific extras survive validation. Use with
 * {@link parseOktaList}.
 */
export const oktaUserListItemSchema = oktaUserSchema.passthrough();

/**
 * The identity fields a user lookup flattens, and nothing else: unlisted keys are
 * stripped. Every field but `id` degrades to absent, so a sparse profile never
 * costs the row.
 */
export const oktaUserIdentitySchema = z.object({
  id: z.string(),
  status: z.string().optional().catch(undefined),
  lastLogin: z.string().nullish().catch(undefined),
  profile: z
    .object({
      email: z.string().optional().catch(undefined),
      firstName: z.string().optional().catch(undefined),
      lastName: z.string().optional().catch(undefined),
      login: z.string().optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});

/** The one field the last-login lookup reads off `GET /api/v1/users/{id}`. */
export const oktaUserLastLoginSchema = z.object({ lastLogin: z.string().nullish() });

/**
 * A user's profile where the four identity fields may be absent. Okta lets an org
 * make `firstName` and `lastName` optional, and a lookup must still find that user.
 */
const sparseProfileSchema = oktaProfileSchema.extend({
  login: optionalProfileText,
  email: optionalProfileText,
  firstName: optionalProfileText,
  lastName: optionalProfileText,
});

/**
 * One user looked up by id: {@link oktaUserSchema}, credential stripping included,
 * with the sparse profile.
 */
export const oktaUserLookupSchema = oktaUserSchema.extend({ profile: sparseProfileSchema });

/** A user search hit: {@link oktaUserLookupSchema}, keeping org-specific extras. */
export const oktaUserSearchHitSchema = oktaUserLookupSchema.passthrough();

/**
 * The name and type of a group, and nothing else: unlisted keys are stripped. A
 * `type` outside Okta's three fails the parse; a missing one is kept as absent.
 */
export const oktaGroupMetaSchema = z.object({
  type: groupTypeSchema.optional(),
  profile: z
    .object({
      name: z.string().optional().catch(undefined),
      description: z.string().optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});

/**
 * {@link oktaGroupMetaSchema} with `type` required, for a reader that gates a
 * write on `APP_GROUP`: a group with no readable type fails the parse.
 */
export const oktaGroupTypedSchema = oktaGroupMetaSchema.extend({ type: groupTypeSchema });

/** A group search hit: {@link oktaGroupMetaSchema} plus the id. */
export const oktaGroupHitSchema = oktaGroupMetaSchema.extend({ id: z.string() });

/**
 * A group as it appears in a *list* response (search results, membership).
 *
 * Lenient so a real list row is almost never dropped: only `id` is required, and
 * `.passthrough()` preserves `type`, `_embedded` member counts and `lastUpdated`.
 * Stripping `type` would corrupt an `APP_GROUP` into a `DIRECT` membership.
 * `description` is normalized `null → undefined`. Use with {@link parseOktaList}.
 */
export const oktaGroupListItemSchema = z
  .object({
    id: z.string(),
    type: groupTypeSchema.optional(),
    profile: z
      .object({
        name: z.string(),
        description: z
          .string()
          .nullish()
          .transform((value) => value ?? undefined),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

/**
 * An app as it appears in a *list* response (`GET /api/v1/apps`).
 *
 * Lenient: only `id` is required; identity fields are optional and unknown
 * fields `.passthrough()`. Shared by the app search op and the Apps export
 * descriptor. Use with {@link parseOktaList}.
 */
export const oktaAppListItemSchema = z
  .object({
    id: z.string(),
    // Every field below `id` is `.catch(undefined)`, and that is the contract,
    // not decoration: `parseOktaList` DROPS a row that fails validation, so one
    // unexpected value (Okta sends `signOnMode: null` for a Custom Identity
    // Source app) would cost the caller a whole application. A caught field
    // degrades to "not reported", which every reader here handles.
    name: z.string().optional().catch(undefined),
    label: z.string().optional().catch(undefined),
    status: z.string().optional().catch(undefined),
    signOnMode: z.string().optional().catch(undefined),
    created: z.string().nullish().catch(undefined),
    lastUpdated: z.string().nullish().catch(undefined),
    // `z.unknown()` because the link set varies per app and per endpoint; naming
    // it only makes what already survived `.passthrough()` reachable from
    // TypeScript. Readers must validate what they pull out — see
    // `extractAccessPolicyId`.
    _links: z.unknown().optional(),
    // `z.unknown()` — never a `z.object` — because what Okta embeds depends on
    // the request's `expand` parameter, and because a stricter shape would make a
    // malformed embed drop the whole app row, under-reporting access. Readers
    // must validate what they pull out — see {@link extractAppAssignmentScope}.
    _embedded: z.unknown().optional(),
    // The provisioning features Okta has enabled on this app instance. Named
    // because `PROFILE_MASTERING` is how Okta reports that an app is a profile
    // source — the per-user half of the profile-attribute editability gate. See
    // {@link isProfileSourceApp}. Absence is a lock, not an unlock, so the
    // `.catch()` degrades in the safe direction.
    features: z.array(z.string()).optional().catch(undefined),
    // The app's Okta Resource Name, e.g.
    // `orn:okta:idp:00oFAKE:custom_identity_source:0oaFAKE`. Corroborating only —
    // AD, LDAP and HR apps are profile sources without one — so
    // {@link isProfileSourceApp} gates on `features`. Kept because it says what
    // *kind* of source an app is.
    orn: z.string().optional().catch(undefined),
  })
  .passthrough();

/** Inferred type of a validated {@link oktaAppListItemSchema} row. */
export type OktaAppListItem = z.infer<typeof oktaAppListItemSchema>;

/**
 * A group assignment as it appears in `GET /api/v1/apps/{appId}/groups`.
 *
 * Lenient: only `id` (the assigned group's id) is required; the push-mapping
 * fields the UI reads are optional and unknown fields `.passthrough()`. Use with
 * {@link parseOktaList}.
 */
export const oktaAppGroupAssignmentSchema = z
  .object({
    id: z.string(),
    priority: z.number().optional(),
    profile: z
      .object({
        name: z.string().optional(),
        groupName: z.string().optional(),
      })
      .passthrough()
      .nullish(),
    _links: z
      .object({
        group: z.object({ href: z.string().optional() }).passthrough().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

/** Inferred type of a validated {@link oktaAppGroupAssignmentSchema} row. */
export type OktaAppGroupAssignment = z.infer<typeof oktaAppGroupAssignmentSchema>;

/**
 * One MFA factor as it appears in `GET /api/v1/users/{id}/factors`.
 *
 * Every field is optional and unknown fields `.passthrough()`: these fields are
 * summarized, never read as identifiers. Callers default them to `''` when
 * narrowing to the domain `OktaFactor` type.
 */
export const oktaFactorSchema = z
  .object({
    id: z.string().optional().catch(undefined),
    factorType: z.string().optional().catch(undefined),
    provider: z.string().optional().catch(undefined),
    status: z.string().optional().catch(undefined),
  })
  .passthrough();

/** Inferred type of a validated {@link oktaFactorSchema} row. */
export type OktaFactorListItem = z.infer<typeof oktaFactorSchema>;

/**
 * A user's assignment to an application, as returned by
 * `GET /api/v1/apps/{appId}/users`.
 *
 * Lenient: only `id` is required; the assignment lifecycle fields and the
 * embedded `credentials.userName` are optional. Unlisted keys are stripped at
 * every level, so nothing else on the assignment (its `credentials` block
 * included) reaches side-panel state. Shared with the App Users export
 * descriptor. Use with {@link parseOktaList}.
 */
export const oktaAppUserSchema = z.object({
  id: z.string(),
  status: z.string().optional(),
  scope: z.string().optional(),
  syncState: z.string().optional(),
  created: z.string().nullish(),
  lastUpdated: z.string().nullish(),
  credentials: z.object({ userName: z.string().optional() }).optional(),
  // Typed because `expand=user/{userId}` embeds this object, and when an
  // assignment reaches the user through a group Okta names that group as
  // `_links.group.href` — so `getUserApps` can say WHICH group grants an app
  // without a request per app. The `.catch(undefined)` is load-bearing: a
  // malformed link must degrade to "Okta named no group", never to a dropped
  // app row.
  _links: z
    .object({
      group: z.object({ href: z.string().optional() }).optional(),
    })
    .optional()
    .catch(undefined),
});

/** Inferred type of a validated {@link oktaAppUserSchema} row. */
export type OktaAppUser = z.infer<typeof oktaAppUserSchema>;

/**
 * An app user **with its app profile**, as `GET /api/v1/apps/{appId}/users`
 * returns it: {@link oktaAppUserSchema} plus the per-assignment `profile`
 * (Okta's `AppUserProfile`: arbitrary org- and app-defined keys) and, under
 * `expand=user`, the Okta user in `_embedded.user`.
 *
 * `profile` and `_embedded` `.catch(undefined)`: a malformed one degrades to
 * "not read" for that row, never to a dropped assignment. The embedded user is
 * `z.unknown()` here and validated by its reader with `oktaUserSchema`, which
 * strips credential material.
 */
export const oktaAppUserProfileSchema = oktaAppUserSchema.extend({
  profile: z.record(z.unknown()).optional().catch(undefined),
  _embedded: z.object({ user: z.unknown().optional() }).optional().catch(undefined),
});

/**
 * How Okta reports the origin of an app assignment on an app-user object.
 *
 * - `'USER'`: the user **has a direct assignment** to the app.
 * - `'GROUP'`: the assignment reaching this user comes from a group.
 *
 * Not an exclusive classification. Okta reports a single `scope` per app-user and
 * prefers `'USER'`, so `'USER'` means "has a direct assignment", never "direct
 * only". `'GROUP'` is exclusive: it does imply no direct assignment.
 */
export type AppAssignmentScope = 'USER' | 'GROUP';

/**
 * Read the app-assignment {@link AppAssignmentScope} out of an app list row's
 * `_embedded` value (populated by `GET /api/v1/apps?…&expand=user/{userId}`).
 *
 * Pure and total: the argument is `unknown` because
 * {@link oktaAppListItemSchema} does not constrain `_embedded`, and every failure
 * mode maps to `undefined` rather than an exception. The caller keeps the app
 * either way; only the scope is unknown.
 *
 * @param embedded - The row's raw `_embedded` value (shape not guaranteed).
 * @returns `'USER'` or `'GROUP'`, or `undefined` when the embed is missing,
 * malformed, or carries a scope value this app does not recognize. Never throws,
 * never guesses.
 * @example
 * const scope = extractAppAssignmentScope(app._embedded); // 'USER' | 'GROUP' | undefined
 */
export function extractAppAssignmentScope(embedded: unknown): AppAssignmentScope | undefined {
  if (typeof embedded !== 'object' || embedded === null) return undefined;

  // The embedded object is the app-user for this app/user pair — the same shape
  // `GET /api/v1/apps/{appId}/users` returns, so it reuses `oktaAppUserSchema`
  // rather than declaring a second schema for it.
  const parsed = oktaAppUserSchema.safeParse((embedded as Record<string, unknown>).user);
  if (!parsed.success) return undefined;

  const { scope } = parsed.data;
  return scope === 'USER' || scope === 'GROUP' ? scope : undefined;
}

/**
 * The `features` value that means an app instance is a **profile source**: what
 * Okta's admin console calls the profile master for the users assigned to it.
 *
 * `IMPORT_PROFILE_UPDATES` is not a synonym: an app can import profile updates
 * without owning the profile. `PROFILE_MASTERING` is the flag the console reads.
 */
const PROFILE_SOURCE_FEATURE = 'PROFILE_MASTERING';

/**
 * Whether Okta reports this app instance as a profile source.
 *
 * This is what turns an org-wide `master.type: 'PROFILE_MASTER'` on a schema
 * property into a verdict about one person; see
 * `sidepanel/components/users/profileEditability`. `undefined` features return
 * `false`, safe only because the gate never unlocks on this alone.
 *
 * @param features - The app row's `features` array, or `undefined`.
 * @returns `true` when the array contains `PROFILE_MASTERING`.
 */
export function isProfileSourceApp(features: readonly string[] | undefined): boolean {
  return features !== undefined && features.includes(PROFILE_SOURCE_FEATURE);
}

/**
 * The `features` value that means an app instance has **Group Push** turned on:
 * the integration that mirrors Okta groups into the downstream app.
 *
 * Load-bearing beyond labelling: it is the exact population the org snapshot
 * walks `/api/v1/apps/{id}/groups` for, so anything reasoning about the absence
 * of stored app-group assignments must gate on it or it reads "we never asked"
 * as "nothing is assigned".
 */
const GROUP_PUSH_FEATURE = 'GROUP_PUSH';

/**
 * Whether Okta reports Group Push as enabled on this app instance.
 *
 * @param features - The app row's `features` array, or `undefined`.
 * @returns `true` when the array contains `GROUP_PUSH`.
 * @example
 * isGroupPushApp(['GROUP_PUSH', 'IMPORT_NEW_USERS']); // true
 */
export function isGroupPushApp(features: readonly string[] | undefined): boolean {
  return features !== undefined && features.includes(GROUP_PUSH_FEATURE);
}

/**
 * Shape a string must match to be accepted as an Okta group id: the `00g`
 * prefix followed by an alphanumeric body, 18+ characters in total.
 *
 * Guards {@link extractAppGrantGroupId}: the value arrives inside an untrusted
 * response body and is destined for interpolation into a request path, so it is
 * checked rather than trusted.
 */
const GROUP_ID_PATTERN = /^00g[A-Za-z0-9]{15,}$/;

/**
 * Take the last non-empty path segment of an href.
 *
 * @param href - Raw href value; may be absolute or relative.
 * @returns The trailing segment, or `undefined` when there is none.
 * @remarks Query string and fragment are stripped first and trailing slashes
 * ignored, so `.../groups/{id}/?x=1` still yields `{id}`. A string scan rather
 * than `new URL`, so a relative href parses and no origin is inferred from
 * response data.
 */
function trailingPathSegment(href: string): string | undefined {
  const path = href.split('?')[0].split('#')[0].replace(/\/+$/, '');
  const segment = path.split('/').pop();
  return segment ? segment : undefined;
}

/**
 * Read the id of the group Okta named as the source of an app assignment, out of
 * an app list row's `_embedded` value (populated by
 * `GET /api/v1/apps?...&expand=user/{userId}`).
 *
 * Sibling of {@link extractAppAssignmentScope} over the same embed: that one
 * reads *how* an assignment was granted, this one reads *which group* granted it,
 * from `_embedded.user._links.group.href`.
 *
 * Not the complement of `scope`: a `'USER'` row may still carry a group link, and
 * both facts are true. A missing answer is `undefined`, never "direct": an
 * absent or rejected link means Okta named no group here, not that no group path
 * exists.
 *
 * @param embedded - The row's raw `_embedded` value (shape not guaranteed).
 * @returns The granting group's Okta id, or `undefined` when the embed is
 * missing or malformed, carries no group link, or yields a trailing segment that
 * does not match {@link GROUP_ID_PATTERN}. Never throws, never guesses.
 * @remarks The extracted segment is validated before return because callers
 * interpolate it into a request path; the href itself is never logged.
 */
export function extractAppGrantGroupId(embedded: unknown): string | undefined {
  if (typeof embedded !== 'object' || embedded === null) return undefined;

  // Same embed, same shape, same schema as `extractAppAssignmentScope` reads.
  const parsed = oktaAppUserSchema.safeParse((embedded as Record<string, unknown>).user);
  if (!parsed.success) return undefined;

  const href = parsed.data._links?.group?.href;
  if (typeof href !== 'string' || href.length === 0) return undefined;

  const candidate = trailingPathSegment(href);
  return candidate && GROUP_ID_PATTERN.test(candidate) ? candidate : undefined;
}

/**
 * An app-group assignment row as consumed by the App Groups export descriptor
 * (`GET /api/v1/apps/{appId}/groups`).
 *
 * Sibling of {@link oktaAppGroupAssignmentSchema} over the same endpoint: that
 * one types the push-mapping fields the enrichment path reads, this one the
 * export columns, keeping `profile` generic. Use with {@link parseOktaList}.
 */
export const oktaAppGroupSchema = z
  .object({
    id: z.string(),
    priority: z.number().optional(),
    lastUpdated: z.string().nullish(),
    profile: z.record(z.unknown()).optional(),
  })
  .passthrough();

/** Inferred type of a validated {@link oktaAppGroupSchema} row. */
export type OktaAppGroup = z.infer<typeof oktaAppGroupSchema>;

/**
 * A policy as it appears in a *list* response (`GET /api/v1/policies?type=…`),
 * covering every policy type (`ACCESS_POLICY`, `OKTA_SIGN_ON`, `MFA_ENROLL`,
 * `PASSWORD`, …).
 *
 * Lenient: only `id` is required and unknown fields `.passthrough()`, since
 * policy payloads differ per type. `_links` is `z.unknown()` because its shape
 * varies by policy type; consumers narrow it defensively. Use with
 * {@link parseOktaList}.
 */
export const oktaPolicyListItemSchema = z
  .object({
    id: z.string(),
    name: z.string().optional(),
    status: z.string().optional(),
    type: z.string().optional(),
    priority: z.number().nullish(),
    description: z.string().nullish(),
    system: z.boolean().optional(),
    created: z.string().nullish(),
    lastUpdated: z.string().nullish(),
    _links: z.unknown().optional(),
    _embedded: z.unknown().optional(),
  })
  .passthrough();

/**
 * Which kind of `ACCESS_POLICY` a policy is, from its `_embedded.resourceType`:
 * `APP` for an app sign-in policy, `END_USER_ACCOUNT_MANAGEMENT` for the Okta
 * account management policy (Okta's account management policy guide: "The
 * response includes all of your org's app sign-in policies and the Okta account
 * management policy").
 */
export type AccessPolicyKind = 'app' | 'accountManagement';

const resourceTypeSchema = z.object({ resourceType: z.string() }).passthrough();

/**
 * Read an `ACCESS_POLICY`'s kind from its untyped `_embedded`.
 *
 * Pure and total: any other shape, or a resource type this panel does not
 * know, is `undefined`: the kind is then not stated, never guessed.
 *
 * @param embedded - The policy's raw `_embedded` value (shape not guaranteed).
 * @returns The kind, or `undefined`.
 */
export function extractAccessPolicyKind(embedded: unknown): AccessPolicyKind | undefined {
  const parsed = resourceTypeSchema.safeParse(embedded);
  if (!parsed.success) return undefined;
  if (parsed.data.resourceType === 'APP') return 'app';
  if (parsed.data.resourceType === 'END_USER_ACCOUNT_MANAGEMENT') return 'accountManagement';
  return undefined;
}

/**
 * A policy rule as returned by `GET /api/v1/policies/{policyId}/rules`.
 *
 * Same lenient contract as {@link oktaPolicyListItemSchema}. `conditions` and
 * `actions` are `z.unknown()` because their deep shapes vary by policy type;
 * anything reading into those trees narrows them defensively. Use with
 * {@link parseOktaList}.
 */
export const oktaPolicyRuleSchema = z
  .object({
    id: z.string(),
    name: z.string().optional(),
    status: z.string().optional(),
    priority: z.number().nullish(),
    system: z.boolean().optional(),
    conditions: z.unknown().optional(),
    actions: z.unknown().optional(),
  })
  .passthrough();

/**
 * An `ACCESS_POLICY` rule's custom expression (`conditions.elCondition.condition`),
 * read three ways, because absent and unreadable are different facts
 * (`docs/claims.md`):
 *
 * - `none`: the rule has no `elCondition`, so no custom expression applies;
 * - `expression`: the expression text. **Untrusted**: tenant-written, so it
 *   is parsed, never evaluated as code, and rendered only through React;
 * - `unreadable`: an `elCondition` is present but its `condition` is not a
 *   string. Something applies that the panel cannot read.
 * - `blank`: an `elCondition` whose condition is empty or only whitespace.
 */
export type PolicyRuleCustomExpression =
  | { readonly kind: 'none' }
  | { readonly kind: 'expression'; readonly text: string }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'blank' };

const elConditionSchema = z.object({ elCondition: z.unknown().optional() }).passthrough();
const customConditionSchema = z.object({ condition: z.string() }).passthrough();

/**
 * Read a policy rule's custom expression out of its untyped `conditions`.
 *
 * Pure and total: `conditions` is `unknown` in {@link oktaPolicyRuleSchema}, so
 * every shape maps to one of the three answers rather than an exception.
 *
 * @param conditions - The rule's raw `conditions` value (shape not guaranteed).
 * @returns `none`, the `expression`, or `unreadable`.
 * @example
 * const custom = extractPolicyRuleCustomExpression(rule.conditions);
 */
export function extractPolicyRuleCustomExpression(conditions: unknown): PolicyRuleCustomExpression {
  const outer = elConditionSchema.safeParse(conditions);
  if (!outer.success) return { kind: 'none' };
  const { elCondition } = outer.data;
  if (elCondition === undefined || elCondition === null) return { kind: 'none' };
  const inner = customConditionSchema.safeParse(elCondition);
  if (!inner.success) return { kind: 'unreadable' };
  const text = inner.data.condition;
  return text.trim() === '' ? { kind: 'blank' } : { kind: 'expression', text };
}

/** Inferred type of a validated {@link oktaPolicyListItemSchema} row. */
export type OktaPolicyListItem = z.infer<typeof oktaPolicyListItemSchema>;

/** Inferred type of a validated {@link oktaPolicyRuleSchema} row. */
export type OktaPolicyRule = z.infer<typeof oktaPolicyRuleSchema>;

/** Inferred type of a validated {@link oktaUserSchema} response. */
export type OktaUserResponse = z.infer<typeof oktaUserSchema>;
/** Inferred type of a validated {@link oktaGroupSchema} response. */
export type OktaGroupResponse = z.infer<typeof oktaGroupSchema>;
/** Inferred type of a validated {@link oktaGroupRuleSchema} response. */
export type OktaGroupRuleResponse = z.infer<typeof oktaGroupRuleSchema>;
/** Inferred type of a validated {@link oktaUserListItemSchema} row. */
export type OktaUserListItem = z.infer<typeof oktaUserListItemSchema>;
/** Inferred type of a validated {@link oktaGroupListItemSchema} row. */
export type OktaGroupListItem = z.infer<typeof oktaGroupListItemSchema>;

/**
 * Thrown by {@link parseOkta} when a response does not fit its schema. A typed
 * error, so a surface can say "Okta's answer was not in the shape the panel reads"
 * from the type rather than from the message.
 */
export class OktaResponseShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OktaResponseShapeError';
  }
}

/**
 * Parse an Okta response with a schema, throwing a descriptive error on mismatch.
 * Use at the content-script boundary immediately after `response.json()`.
 *
 * @example
 * const user = parseOkta(oktaUserSchema, await res.json(), 'GET /users/{id}');
 */
export function parseOkta<T>(
  // The third type argument leaves the schema's *input* type unconstrained. Zod
  // defaults it to the output type, which stops inference dead on any schema
  // whose two differ — `.catch()`, `.transform()`, `.default()` — making a schema
  // harder to make more lenient.
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  data: unknown,
  context: string,
): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    // Log only issue paths + codes — never zod's default message, which echoes the
    // received values and would leak PII (identifiers and outcomes only).
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      code: issue.code,
    }));
    throw new OktaResponseShapeError(
      `Okta response validation failed (${context}): ${JSON.stringify(issues)}`,
    );
  }
  return result.data;
}

/**
 * Parse an Okta *list* response leniently: validate each item, keep the valid
 * ones, drop the malformed ones, and never throw. A non-array returns `[]`.
 * Warnings carry `{ context, dropped, total }` only, never field values or PII.
 *
 * @param itemSchema - Schema applied to each element (e.g. {@link oktaUserListItemSchema}).
 * @param data - The raw `response.data` from the content-script fetch boundary.
 * @param context - Human-readable request label for logs (e.g. `GET /api/v1/users?q`).
 * @returns The array of validated items (possibly empty). Never throws.
 *
 * @example
 * const users = parseOktaList(oktaUserListItemSchema, response.data, 'GET /users?q');
 */
export function parseOktaList<S extends z.ZodTypeAny>(
  itemSchema: S,
  data: unknown,
  context: string,
): z.infer<S>[] {
  if (!Array.isArray(data)) {
    // Path/code style, no values: the payload's contents are never logged.
    log.warn('Okta list response was not an array', { context, code: 'not_an_array' });
    return [];
  }

  const valid: z.infer<S>[] = [];
  let dropped = 0;
  for (const item of data) {
    const result = itemSchema.safeParse(item);
    if (result.success) {
      valid.push(result.data);
    } else {
      // Count only — never log the offending item or its issues (may carry PII).
      dropped += 1;
    }
  }

  if (dropped > 0) {
    // One warning per call, counts only — no field values / PII.
    log.warn('Dropped malformed items from Okta list response', {
      context,
      dropped,
      total: data.length,
    });
  }

  return valid;
}

/**
 * One property of the org's user-profile schema
 * (`GET /api/v1/meta/schemas/user/default`): a single attribute's metadata, not
 * a value.
 *
 * Every field is optional and unknown fields `.passthrough()`, because Okta emits
 * a different subset per property type and org-defined attributes add their own.
 * A property failing this shape is dropped, never thrown on.
 *
 * `mutability`, `type` and `master.type` are plain `z.string()`, not enums: an
 * unrecognized value from a future Okta release survives validation and is
 * narrowed by the reader rather than dropping the property.
 */
export const oktaUserSchemaPropertySchema = z
  .object({
    /** Human label Okta shows for the attribute; falls back to the key when absent. */
    title: z.string().optional(),
    /** JSON-schema type, e.g. `string`, `boolean`, `number`, `array`. */
    type: z.string().optional(),
    /** `READ_WRITE` | `READ_ONLY` | `WRITE_ONLY`: kept for the future editor. */
    mutability: z.string().optional(),
    /** Whether Okta requires a value. Kept for the future editor. */
    required: z.boolean().optional(),
    /** Allowed values, when the attribute is an enum. Values are org-defined JSON. */
    enum: z.array(z.unknown()).optional(),
    /**
     * Labelled enum variants (`{ const, title }`). `z.unknown()` per entry for the
     * same reason as `enum`: the value type is whatever the attribute's `type` is.
     */
    oneOf: z.array(z.unknown()).optional(),
    /**
     * Profile-mastering block. `type` is the mastering mode and `priority` the
     * ordered source list; the latter is `z.unknown()` because its entries vary by
     * mastering source and nothing reads into it yet.
     */
    master: z
      .object({
        type: z.string().optional(),
        priority: z.unknown().optional(),
      })
      .passthrough()
      .nullish(),
  })
  .passthrough();

/** Inferred type of a validated {@link oktaUserSchemaPropertySchema}. */
export type OktaUserSchemaProperty = z.infer<typeof oktaUserSchemaPropertySchema>;

/**
 * A `{ properties: … }` block, validated **per property**, for any property
 * schema.
 *
 * The transform applies {@link parseOktaList}'s lenient contract to an object:
 * each property is `safeParse`d on its own and the malformed ones are dropped
 * with a counts-only warning, rather than one bad attribute emptying the block.
 *
 * @param propertySchema - The per-property schema.
 * @param label - Names the schema in the warning; a constant, never org data.
 */
function lenientPropertiesSchema<P extends z.ZodTypeAny>(propertySchema: P, label: string) {
  return z.record(z.string(), z.unknown()).transform((raw, ctx) => {
    // No prototype: an Okta-sent `__proto__` key stays an own key, never a prototype.
    const properties: Record<string, z.infer<P>> = Object.create(null);
    let dropped = 0;
    for (const [key, value] of Object.entries(raw)) {
      const result = propertySchema.safeParse(value);
      if (result.success) {
        properties[key] = result.data;
      } else {
        // Count only — never the key or the value: org-defined attribute names
        // and titles are org data.
        dropped += 1;
      }
    }
    if (dropped > 0) {
      log.warn(`Dropped malformed properties from Okta ${label}`, {
        context: ctx.path.join('.') || 'definitions',
        dropped,
        total: Object.keys(raw).length,
      });
    }
    return properties;
  });
}

/** The user schema's per-property block (see {@link lenientPropertiesSchema}). */
const oktaUserSchemaPropertiesSchema = lenientPropertiesSchema(
  oktaUserSchemaPropertySchema,
  'user schema',
);

/** A `{ properties }` definition block (`definitions.base` / `definitions.custom`). */
const oktaUserSchemaDefinitionSchema = z
  .object({
    properties: oktaUserSchemaPropertiesSchema.optional(),
  })
  .passthrough();

/**
 * The org's user-profile schema, from `GET /api/v1/meta/schemas/user/default`.
 *
 * The only source of the complete attribute inventory: every base and org-defined
 * property, including ones unset on a given user and therefore absent from that
 * user's `profile`. One cached call per org (`cacheKeys.userSchema`).
 *
 * Nothing is required, unknown fields `.passthrough()`, and a malformed property
 * is dropped rather than failing the payload. `properties.profile.allOf` is
 * `z.unknown()`: nothing reads it.
 */
export const oktaUserProfileSchemaSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().optional(),
    definitions: z
      .object({
        base: oktaUserSchemaDefinitionSchema.optional(),
        custom: oktaUserSchemaDefinitionSchema.optional(),
      })
      .passthrough()
      .optional(),
    properties: z
      .object({
        profile: z
          .object({
            allOf: z.unknown().optional(),
          })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

/** Inferred type of a validated {@link oktaUserProfileSchemaSchema} response. */
export type OktaUserProfileSchema = z.infer<typeof oktaUserProfileSchemaSchema>;

/**
 * One property of an app's **app user** schema
 * (`GET /api/v1/meta/schemas/apps/{appId}/default`).
 *
 * Everything optional and `.passthrough()`, like the user schema's properties.
 * The three fields the assignment-profile analysis branches on:
 *
 * - `scope`: `SELF` (the console's *User personal*: never set by a group) or
 *   `NONE` (*Group*: a group assignment may set it). Okta's spec enumerates the
 *   two values (`UserSchemaAttributeScope`); Okta's Terraform provider documents
 *   `NONE` as the default.
 * - `union`: `ENABLE` (*Combine values across groups*) or `DISABLE` (*Use group
 *   priority*). Only an array attribute takes it.
 * - `items.type`: an array attribute's element type.
 *
 * Plain strings, never enums: an unrecognised value survives validation and is
 * narrowed by the reader (`shared/appProfiles/appUserSchema`).
 */
export const oktaAppUserSchemaPropertySchema = z
  .object({
    title: z.string().optional(),
    type: z.string().optional(),
    scope: z.string().optional(),
    union: z.string().optional(),
    items: z.object({ type: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();

/** A `{ properties }` block of the app user schema, validated per property. */
const oktaAppUserSchemaDefinitionSchema = z
  .object({
    properties: lenientPropertiesSchema(
      oktaAppUserSchemaPropertySchema,
      'app user schema',
    ).optional(),
  })
  .passthrough();

/**
 * An app's app-user schema, from `GET /api/v1/meta/schemas/apps/{appId}/default`:
 * `definitions.base` (Okta-defined) and `definitions.custom` (org-extended)
 * property blocks. Nothing required; a malformed property is dropped, never
 * thrown on.
 */
export const oktaAppUserSchemaSchema = z
  .object({
    id: z.string().optional(),
    definitions: z
      .object({
        base: oktaAppUserSchemaDefinitionSchema.optional(),
        custom: oktaAppUserSchemaDefinitionSchema.optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

/** Inferred type of a validated {@link oktaAppUserSchemaSchema} response. */
export type OktaAppUserSchemaResponse = z.infer<typeof oktaAppUserSchemaSchema>;

/** One side of a profile mapping: a user type (`type: 'user'`) or an app (`'appuser'`). */
const oktaProfileMappingEndSchema = z
  .object({
    id: z.string(),
    type: z.string().optional(),
    name: z.string().optional(),
  })
  .passthrough();

/**
 * A row of `GET /api/v1/mappings`: the list returns `id`, `source` and `target`
 * only, never the property expressions. Use with {@link parseOktaList}.
 */
export const oktaProfileMappingListItemSchema = z
  .object({
    id: z.string(),
    source: oktaProfileMappingEndSchema,
    target: oktaProfileMappingEndSchema,
  })
  .passthrough();

/** Inferred type of a validated {@link oktaProfileMappingListItemSchema} row. */
export type OktaProfileMappingListItem = z.infer<typeof oktaProfileMappingListItemSchema>;

/**
 * One mapped target property: the expression (Okta EL, **untrusted**, never
 * logged) and its push setting: `PUSH` applies the mapping on create and
 * update, `DONT_PUSH` on create only (Okta's `ProfileMappingPropertyPushStatus`).
 * Both nullable: Okta removes a mapping by nulling them.
 */
export const oktaProfileMappingPropertySchema = z
  .object({
    expression: z.string().nullish(),
    pushStatus: z.string().nullish(),
  })
  .passthrough();

/**
 * One profile mapping, from `GET /api/v1/mappings/{id}`. `properties` is keyed by
 * the **target** property name and validated per property.
 */
export const oktaProfileMappingSchema = z
  .object({
    id: z.string(),
    source: oktaProfileMappingEndSchema,
    target: oktaProfileMappingEndSchema,
    properties: lenientPropertiesSchema(oktaProfileMappingPropertySchema, 'profile mapping')
      .optional()
      .catch(undefined),
  })
  .passthrough();

/** Inferred type of a validated {@link oktaProfileMappingSchema} response. */
export type OktaProfileMapping = z.infer<typeof oktaProfileMappingSchema>;

/**
 * The slice of `GET /api/v1/users/me` audit attribution needs.
 *
 * Lenient (`passthrough`, everything optional): the only field that decides
 * anything is `profile.email`, whose absence is a valid answer
 * (`reason: 'no-email'`) rather than an error.
 */
export const currentUserSchema = z
  .object({
    id: z.string().optional(),
    profile: z.object({ email: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();

/** Inferred type of a validated {@link currentUserSchema} response. */
export type CurrentUserResponse = z.infer<typeof currentUserSchema>;

/** The longest piece of Okta error text that crosses a boundary or reaches the screen. */
export const OKTA_ERROR_TEXT_MAX = 300;

/** The most `errorCauses` entries that cross a boundary or reach the screen. */
export const OKTA_ERROR_CAUSES_MAX = 5;

/**
 * The slice of Okta's error body that names *why* a request failed:
 * `{ errorSummary, errorCauses: [{ errorSummary }] }`.
 *
 * Lenient (`passthrough`, everything optional), because it is read only to
 * extract text. The text is untrusted: Okta can echo the request back in it,
 * so it is bounded, rendered as React-escaped text only, and never logged.
 */
export const oktaErrorBodySchema = z
  .object({
    errorSummary: z.string().optional(),
    errorCauses: z.array(z.object({ errorSummary: z.string() }).passthrough()).optional(),
  })
  .passthrough();

/** Clip one piece of Okta error text to {@link OKTA_ERROR_TEXT_MAX} characters. */
function clipErrorText(text: string): string {
  return text.length > OKTA_ERROR_TEXT_MAX ? `${text.slice(0, OKTA_ERROR_TEXT_MAX - 1)}…` : text;
}

/**
 * Extract the bounded `errorCauses[].errorSummary` text from an Okta error body.
 * Runs at the content-script boundary; a body that does not match yields `[]`.
 *
 * @param body - The parsed JSON body of a failed response, untrusted.
 * @returns At most {@link OKTA_ERROR_CAUSES_MAX} non-empty strings, each at most
 *   {@link OKTA_ERROR_TEXT_MAX} characters.
 */
export function oktaErrorCauses(body: unknown): string[] {
  const parsed = oktaErrorBodySchema.safeParse(body);
  if (!parsed.success) return [];
  return (parsed.data.errorCauses ?? [])
    .map((cause) => clipErrorText(cause.errorSummary.trim()))
    .filter((cause) => cause.length > 0)
    .slice(0, OKTA_ERROR_CAUSES_MAX);
}

/**
 * The summary line of an Okta error body: `errorSummary`, else `message`. A body
 * that carries neither as a non-empty string yields `undefined`.
 */
export function oktaErrorSummary(body: unknown): string | undefined {
  const parsed = z
    .object({
      errorSummary: z.string().optional().catch(undefined),
      message: z.string().optional().catch(undefined),
    })
    .safeParse(body);
  if (!parsed.success) return undefined;
  const text = parsed.data.errorSummary || parsed.data.message;
  return text ? text.slice(0, OKTA_ERROR_TEXT_MAX) : undefined;
}

/**
 * The shape {@link oktaErrorCauses} produces, re-checked on the side-panel side
 * of the message boundary.
 */
const errorCausesSchema = z
  .array(z.string().min(1).max(OKTA_ERROR_TEXT_MAX))
  .max(OKTA_ERROR_CAUSES_MAX);

/**
 * Read a 400 for the screen: Okta's summary and its causes, both re-validated
 * after crossing the message boundary. Causes that do not match the boundary's
 * shape are dropped whole rather than trusted.
 *
 * @param error - The failure's `error` (Okta's `errorSummary`, or a fixed fallback).
 * @param causes - The failure's `errorCauses`, untrusted.
 */
export function readOktaRejection(
  error: unknown,
  causes: unknown,
): { summary: string; causes: string[] } {
  const summary = typeof error === 'string' ? clipErrorText(error.trim()) : '';
  const parsed = errorCausesSchema.safeParse(causes ?? []);
  return { summary, causes: parsed.success ? parsed.data : [] };
}

/**
 * One key credential from `GET /api/v1/apps/{appId}/credentials/keys`, Okta's
 * `JsonWebKey`, documented as an array of these.
 *
 * Only the two fields the app detail rung reads are named: `kid`, which the
 * app's `credentials.signing.kid` points at, and `expiresAt` ("Timestamp when
 * the certificate expires", `date-time`). Both are `.catch(undefined)`, so a
 * malformed value degrades to "not reported" rather than dropping the key. The
 * certificate chain (`x5c`) and the RSA parameters are deliberately not typed:
 * nothing reads them, and nothing stores them.
 */
export const oktaAppKeyCredentialSchema = z
  .object({
    kid: z.string().optional().catch(undefined),
    expiresAt: z.string().optional().catch(undefined),
  })
  .passthrough();

/** Shape of `credentials.signing.kid` on an app row, read by {@link extractAppSigningKid}. */
const appSigningCredentialsSchema = z.object({
  signing: z.object({ kid: z.string().min(1) }),
});

/**
 * The key id an app signs with: `credentials.signing.kid` on an app object.
 *
 * Okta documents the field on SAML 2.0, SAML 1.1, WS-Federation and OpenID
 * Connect apps; every other app has none, and neither does an app whose row
 * arrived without `credentials`. Read defensively because `credentials` rides
 * through `oktaAppListItemSchema`'s `.passthrough()` untyped.
 *
 * @param app - An app row, as the snapshot stores it.
 * @returns The signing key id, or `undefined` when the row names none.
 */
export function extractAppSigningKid(app: unknown): string | undefined {
  if (typeof app !== 'object' || app === null) return undefined;
  const parsed = appSigningCredentialsSchema.safeParse(
    (app as { credentials?: unknown }).credentials,
  );
  return parsed.success ? parsed.data.signing.kid : undefined;
}

/** A System Log string field that may be absent or malformed: degrades to `undefined`. */
const optionalLogString = z.string().nullish().catch(undefined);

/** One entity named in a System Log event's `actor` or `target`. */
const systemLogEntitySchema = z
  .object({
    id: z.string().nullish().catch(undefined),
    type: z.string().nullish().catch(undefined),
    displayName: z.string().nullish().catch(undefined),
    alternateId: z.string().nullish().catch(undefined),
  })
  .passthrough();

/**
 * One System Log event from `GET /api/v1/logs`.
 *
 * Only `uuid`, `published` and `eventType` are required: an event without them
 * cannot be placed on a timeline or classified. Everything else is caught to
 * `undefined`, so one odd field degrades a sentence rather than dropping the
 * event. `target` is an **array**: a membership change names the user and the
 * app, and readers select by `type`, never by position.
 *
 * The typed subsets of `client`, `transaction`, `authenticationContext`,
 * `securityContext` and `debugContext` are the fields the Activity panes read
 * (attribution evidence, sign-in facts, pivots). `debugContext.debugData` is not
 * a stable Okta contract, so a reader treats its absence as "not proven", never
 * as a fact; its values arrive as strings (`behaviors` and `risk` as `{k=v, …}`
 * text), and `activity/digest/eventFacts.ts` is the one place that reads them.
 * Every object keeps `passthrough` so the raw-event view shows all.
 */
export const systemLogEventSchema = z
  .object({
    uuid: z.string(),
    published: z.string(),
    eventType: z.string(),
    displayMessage: z.string().nullish().catch(undefined),
    severity: optionalLogString,
    outcome: z
      .object({ result: optionalLogString, reason: optionalLogString })
      .passthrough()
      .nullish()
      .catch(undefined),
    actor: systemLogEntitySchema.nullish().catch(undefined),
    target: z.array(systemLogEntitySchema).nullish().catch(undefined),
    client: z
      .object({
        ipAddress: optionalLogString,
        zone: optionalLogString,
        device: optionalLogString,
        userAgent: z
          .object({
            rawUserAgent: optionalLogString,
            os: optionalLogString,
            browser: optionalLogString,
          })
          .passthrough()
          .nullish()
          .catch(undefined),
        geographicalContext: z
          .object({
            city: optionalLogString,
            state: optionalLogString,
            country: optionalLogString,
          })
          .passthrough()
          .nullish()
          .catch(undefined),
      })
      .passthrough()
      .nullish()
      .catch(undefined),
    transaction: z
      .object({
        id: optionalLogString,
        type: optionalLogString,
        detail: z
          .object({ requestApiTokenId: optionalLogString })
          .passthrough()
          .nullish()
          .catch(undefined),
      })
      .passthrough()
      .nullish()
      .catch(undefined),
    authenticationContext: z
      .object({
        externalSessionId: optionalLogString,
        rootSessionId: optionalLogString,
        authenticationProvider: optionalLogString,
        credentialProvider: optionalLogString,
        credentialType: optionalLogString,
        interface: optionalLogString,
      })
      .passthrough()
      .nullish()
      .catch(undefined),
    securityContext: z
      .object({
        asOrg: optionalLogString,
        isp: optionalLogString,
        isProxy: z.boolean().nullish().catch(undefined),
      })
      .passthrough()
      .nullish()
      .catch(undefined),
    debugContext: z
      .object({
        debugData: z
          .object({
            triggeredByGroupRuleId: optionalLogString,
            requestUri: optionalLogString,
            requestId: optionalLogString,
            behaviors: optionalLogString,
            risk: optionalLogString,
            threatSuspected: optionalLogString,
            changedAttributes: optionalLogString,
            privilegeGranted: optionalLogString,
            grantType: optionalLogString,
            factor: optionalLogString,
          })
          .passthrough()
          .nullish()
          .catch(undefined),
      })
      .passthrough()
      .nullish()
      .catch(undefined),
  })
  .passthrough();

/** Inferred type of a validated {@link systemLogEventSchema} row. */
export type SystemLogEvent = z.infer<typeof systemLogEventSchema>;
