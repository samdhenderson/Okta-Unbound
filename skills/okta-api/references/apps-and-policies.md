# Apps and policies

Apps are where access becomes visible; policies are where it becomes conditional.
Answering "who can get into this app, and what must they prove" needs both, because
assignment and enforcement are separate systems.

Marker legend lives in `../SKILL.md`.

## Apps

```
GET /api/v1/apps?limit=200                        # inventory
GET /api/v1/apps?q={query}&limit=20               # type-ahead
GET /api/v1/apps/{appId}                          # detail
GET /api/v1/apps/{appId}/users?limit=200          # assigned users
GET /api/v1/apps/{appId}/groups?limit=200         # assigned groups
GET /api/v1/apps?filter=user.id eq "{userId}"&limit=200   # one user's apps
```

`[verified: useOktaApi/appOperations]`

Useful list-row fields: `id`, `name` (the app _type_, e.g. `salesforce`), `label`
(the admin-visible instance name), `status`, `signOnMode`, `created`, `lastUpdated`.
`[verified: shared/schemas/okta → oktaAppListItemSchema]`

**`name` and `label` are different, and reports want `label`.** `name` identifies
the catalogue app type and repeats across instances; `label` is what an admin
recognises. Two Salesforce instances share a `name` and differ by `label`.

`status` is `ACTIVE` or `INACTIVE`. An `INACTIVE` app keeps its assignments — the
same assigned-versus-usable distinction as suspended users. `[docs]`

`signOnMode` (`SAML_2_0`, `OPENID_CONNECT`, `BOOKMARK`, `SECURE_PASSWORD_STORE`,
`AUTO_LOGIN`, …) determines which policy surface governs the app and whether
credentials are federated or stored. `[docs]`

Validate app rows leniently. `_links` and `_embedded` vary widely by app type, and
strict validation of those blocks drops whole apps from an inventory — a silent
under-report. Require `id`; let the rest pass through.
`[verified: shared/schemas/okta]`

### Two ways a user gets an app

**Direct** — assigned to the user. **Group-derived** — assigned to a group the user
is in. Assigning a group assigns the app to every member, and those app-user records
carry `scope: 'GROUP'`. `[docs]`

Read scope cheaply with `expand=user/{userId}`:

```
GET /api/v1/apps?filter=user.id eq "{userId}"&limit=200&expand=user/{userId}
```

Each app gains `_embedded.user` carrying the app-user record and its `scope`.

**The trap, restated because it silently inverts a conclusion:** Okta reports a
**single** `scope` per app-user and prefers `USER`. `scope: 'USER'` means "has a
direct assignment", **not** "direct only". A user assigned both directly and via a
group reports `USER`, and the group path is invisible.
`[verified: shared/schemas/okta → extractAppAssignmentScope]`

To establish that a user has _no_ group-derived path — the question that actually
matters before revoking a direct assignment — intersect the app's group assignments
with the user's groups:

```
GET /api/v1/apps/{appId}/groups?limit=200
GET /api/v1/users/{userId}/groups?limit=200
```

Removing the direct assignment while a group path exists changes nothing about the
user's access. Reports that skip this step produce revocations that quietly fail.

### App groups and push

```
GET /api/v1/apps/{appId}/groups?limit=200&expand=group
```

`expand=group` embeds the full group object per assignment, removing one lookup per
row. `expand=metadata` embeds assignment metadata. `[docs]`

Rows carry `id` (the group id), `priority`, and a `profile` whose contents depend on
the app. `[verified: shared/schemas/okta → oktaAppGroupSchema]`

**This listing carries no activation status for push-group mappings.** Presence is
not proof that a mapping is active; do not report it as such.
`[verified: sidepanel/components/groups/detail/GroupPushSection]`

For push groups specifically, prefer the dedicated documented API, which exists
precisely because `/apps/{appId}/groups` could not answer the question: `[docs]`

```
GET /api/v1/apps/{appId}/group-push/mappings
```

Older tooling infers push mappings from the group assignment listing because this
endpoint did not exist. Use it for anything push-related now.

**There is no single listing that answers "app → groups" for every app at
once.** `GET /api/v1/apps` accepts exactly one `expand` value —
`expand=user/{userId}`, and only paired with a `user.id eq "{userId}"` filter
for that same user — with no equivalent for group assignments. The only
documented route to an app's assigned groups is the per-app
`GET /api/v1/apps/{appId}/groups` above, and the only documented route to a
group's assigned apps is the mirror-image per-group
`GET /api/v1/groups/{groupId}/apps`. Whichever side an org-wide app↔group
report chooses to walk, it is a fan-out — one call per app or one call per
group — not a single listing. Checked directly against the `queryAppsExpand`
parameter in Okta's published OpenAPI spec, which enumerates only the
`user/{userId}` case.
`[docs: GET /api/v1/apps, github.com/okta/okta-management-openapi-spec —
component `queryAppsExpand`, description: "Only supports
`expand=user/{userId}`..."]`

Note the direction: an `APP_GROUP` is a group _sourced from_ an app, while an app
group assignment grants an app _to_ a group. They are unrelated, and confusing them
inverts the access story. See `groups-and-rules.md`.

### App users

```
GET /api/v1/apps/{appId}/users?limit=200
```

Rows carry `id`, `status`, `scope`, `syncState`, `created`, `lastUpdated`, and
`credentials.userName` — the identity the user presents _to that app_, which is
frequently not their Okta login. Report both when they differ.
`[verified: shared/schemas/okta → oktaAppUserSchema]`

Every row also carries the per-assignment `profile` (Okta's `AppUserProfile`, open
keys) by default, and `scope` is `USER` (direct) or `GROUP`. `expand=user` embeds the
whole Okta user in `_embedded.user` on the same page — the Okta profile a mapping
expression reads, for no extra request. `limit` defaults to 50, maximum 500.
`[docs: GET /api/v1/apps/{appId}/users, github.com/okta/okta-management-openapi-spec —
operation listApplicationUsers, parameter queryAppUserExpand, schema AppUser]`
Whether Okta echoes `expand=user` into its `next` link is undocumented; re-append it
(`preserveParams`). `[verified: useOktaApi/appProfileOperations →
src/sidepanel/hooks/useOktaApi/appProfileOperations.ts]` (code, not a live org).

### App user profiles: schema, mappings, overrides

```
GET /api/v1/meta/schemas/apps/{appId}/default
GET /api/v1/mappings?targetId={appId}&limit=200
GET /api/v1/mappings/{mappingId}
```

**The app user schema** has `definitions.base.properties` (Okta-defined) and
`definitions.custom.properties` (org-extended). Per property, besides `type`/`items`/
`title`: `scope` is `SELF` (the console's _User personal_ — a group cannot set it) or
`NONE` (_Group_; the default). `union` is `ENABLE` (_Combine values across groups_) or
`DISABLE` (_Use group priority_) and applies only to string, number and integer arrays,
never with `scope: SELF`. `[docs: GET /api/v1/meta/schemas/apps/{appId}/default,
github.com/okta/okta-management-openapi-spec — UserSchemaAttribute,
UserSchemaAttributeScope; the union field and its enum in Okta's generated SDKs
(UserSchemaAttribute.Union, UserSchemaAttributeUnion); Terraform
okta_app_user_schema_property docs for SELF = personal, NONE = group;
help.okta.com usgp-assign-app-group-priority]` Read in
`useOktaApi/appProfileOperations → getAppUserSchema`.

**Mappings.** `targetId` alone filters: "all returned mappings have this as their
`target.id`". The list returns `id`, `source`, `target` only — read each mapping for
its `properties`, keyed by target attribute, each `{ expression, pushStatus }`.
`pushStatus: PUSH` applies the mapping on create **and** update; `DONT_PUSH` on create
only. An org with several user types has one Okta→App mapping per type (`source.id` is
the user type, `source.type` is `user`). Default `limit` is 20, maximum 200.
`[docs: GET /api/v1/mappings, github.com/okta/okta-management-openapi-spec —
listProfileMappings, ProfileMapping, ProfileMappingPropertyPushStatus]`

**A mapping is a default, not a lock.** An admin can override a mapped attribute on one
user's assignment (Assignments → edit → Save); Okta then marks that attribute's source
`manual`, and **neither imports nor mapping updates change it** until someone clicks
Reset under the field. So a per-assignment value can survive a `PUSH` (create and
update) mapping as well as a `DONT_PUSH` one — check every mapped attribute per user,
not only create-only ones. A group assignment's value is overridden only by converting
the user to an individual assignment. `[docs:
help.okta.com/en-us/Content/Topics/users-groups-profiles/usgp-override-app-mapping.htm;
support.okta.com KB "user application profile attributes not updating on import or
according to the mappings"]` A stored value that differs from the mapping is therefore
an override, a create-only value set before the Okta profile changed, or a mapping edit
not yet re-applied — the read alone does not say which.

**Group priority.** For a user reached through several assigned groups, the
higher-priority group's profile applies (`ApplicationGroupAssignment.priority`; the
console's top of the list is priority 0). `[docs: ApplicationGroupAssignment.priority]`
What applies when the top group leaves an attribute blank is **not documented** — check
the model against group-assigned users' observed profiles before asserting a
resolution. `[unverified]`

## Policies

```
GET /api/v1/policies?type={POLICY_TYPE}&limit=200
GET /api/v1/policies/{policyId}
GET /api/v1/policies/{policyId}/rules
```

**`type` is required.** There is no "list all policies" call; enumerate by iterating
the types. `[verified: useOktaApi/policyOperations → OKTA_POLICY_TYPES]`

| `type`               | Governs                                               |
| -------------------- | ----------------------------------------------------- |
| `ACCESS_POLICY`      | App sign-on / authentication policy (Identity Engine) |
| `OKTA_SIGN_ON`       | Global Okta sign-on policy                            |
| `MFA_ENROLL`         | Authenticator (MFA) enrolment policy                  |
| `PASSWORD`           | Password requirements                                 |
| `IDP_DISCOVERY`      | Routing rules to identity providers                   |
| `PROFILE_ENROLLMENT` | Self-service registration                             |

`[docs]`

`MFA_ENROLL` is the policy type whose **name did not change** across the Identity
Engine transition even though the concept did: the Admin Console calls it the
authenticator enrolment policy, and its `settings` contain _authenticators_ on
policies created after the upgrade but _factors_ on ones created before. Handle
both shapes. `[docs]`

**Policy endpoints are commonly 403 for non-super-admins.** Treat a policy read as
optional enrichment: degrade to "policy unknown" rather than failing the report. A
group or app report that dies on a policy 403 is more broken than one that omits the
policy column. `[verified: useOktaApi/policyOperations]`

Policy `conditions` and `actions` shapes vary substantially by type. Validate
loosely and read defensively — a schema tight enough for `ACCESS_POLICY` will drop
`PASSWORD` rules entirely. `[verified: shared/schemas/okta → oktaPolicyRuleSchema]`

Rules are ordered by `priority` and evaluated in order; the first match wins, and a
`system` rule is Okta-managed. Reporting a policy's effect means reporting its rules
**in priority order** — an unordered list misrepresents which one applies.

### Finding the policy that governs an app

The app object links to its access policy rather than naming it:

```
GET /api/v1/apps/{appId}
→ _links.accessPolicy.href = "https://…/api/v1/policies/rst…"
```

Take the trailing path segment as the policy id, then read the policy and its rules.

**Validate the extracted id before putting it in a request path.** It arrives inside
a response body, which is untrusted input; a policy id matches
`^(?:rst|00p)[A-Za-z0-9]{15,}$`. Interpolating an unvalidated href fragment into a
URL is how a response turns into a request you did not intend.
`[verified: useOktaApi/policyOperations → extractAccessPolicyId]`

Not every app exposes `_links.accessPolicy` — absence means this app is not governed
by a dedicated access policy, not that it is unprotected. Fall back to the org-level
`OKTA_SIGN_ON` policy.

### Enrolment is not enforcement

The most common wrong conclusion in MFA reporting: a user having enrolled a strong
authenticator does not mean any app _requires_ it, and an app requiring MFA does not
mean every assigned user has enrolled.

- "Which users enrolled what" → User Factors (`users-and-mfa.md`).
- "What must a user prove for this app" → `ACCESS_POLICY` rules for the app.
- "What must a user enrol at all" → `MFA_ENROLL` policy.

A defensible posture report needs at least two of the three, and should say which
question it answers.

## Sources

- Applications API — https://developer.okta.com/docs/reference/api/apps/
- Application Users —
  https://developer.okta.com/docs/api/openapi/okta-management/management/tags/applicationusers
- Application Groups —
  https://developer.okta.com/docs/api/openapi/okta-management/management/tags/applicationgroups
- Group Push Mapping API —
  https://developer.okta.com/docs/api/openapi/okta-management/management/tags/applicationgrouppushmapping
- Policies concepts — https://developer.okta.com/docs/concepts/policies/
- Configure an access policy —
  https://developer.okta.com/docs/guides/configure-access-policy/main/
- Authenticator enrollment policy after upgrade —
  https://developer.okta.com/docs/guides/oie-upgrade-mfa-enroll-policy/main/

See `request-optimization.md` for the `expand` contracts, `users-and-mfa.md` for
enrolment, and `recipes.md` for app-access compositions.
