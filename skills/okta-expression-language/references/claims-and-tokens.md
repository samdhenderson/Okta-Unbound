# Claims and tokens

Expressions that put user data into a SAML assertion or an OIDC / OAuth 2.0 token.
Three separate configuration surfaces exist, and they do not share a dialect.

## Contents

1. Pick the surface first — three surfaces, two dialects
2. SAML attribute statements (legacy)
3. SAML group attribute statements (legacy)
4. App-level claims, new configuration (federated claims) — OIE EL
5. OIDC on the org authorization server
6. Custom authorization server claims
7. Groups in tokens: choosing the function
8. Limits
9. Failure behaviour and how to debug
10. Worked claims
11. Open questions

---

## 1. Pick the surface first

| Surface                                                                                         | Where                                                                                                             | Dialect    | User attribute           |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------ |
| **Legacy app claims** — SAML attribute statements, SAML group statements, OIDC app groups claim | App → Sign On → "Show legacy configuration"; API `settings.signOn.attributeStatements`                            | Classic EL | `user.firstName`         |
| **New app claims** (federated claims) — SAML and OIDC **ID token**                              | App → Sign On → Attribute Statements / Token claims → Add expression; API `/api/v1/apps/{appId}/federated-claims` | **OIE EL** | `user.profile.firstName` |
| **Custom authorization server claims** — ID and access tokens                                   | Security → API → Authorization Servers → Claims; API `/api/v1/authorizationServers/{id}/claims`                   | Classic EL | `user.firstName`         |

`[docs]` help _federated-claims-overview_:

- New claims use "Okta Expression Language for Okta Identity Engine (EL for OIE)".
  "You can no longer define claims when creating a SAML or OIDC app integration."
- Legacy claims are **not migrated** — "you need to recreate the expressions using
  the Okta Expression Language for OIE."
- "Both the legacy and new expressions coexist and are **additive**." Two
  Before adding a new claim, open "Show legacy configuration" and check what the app
  already sends. How a name defined in both configurations resolves is
  `[undocumented]`.

Authorization-server claims are documented against the Classic reference only.
`[docs]` customize-tokens-returned-from-okta, customize-authz-server

## 2. SAML attribute statements (legacy)

`[docs]` help _define-attribute-statements_; `[spec]` `SamlAttributeStatementExpression`:

- **Name** — up to 512 characters, unique across **all** user and group attribute
  statements on the app.
- **Name format** — Unspecified, URI Reference, or **Basic (default)**. API
  `namespace`: `urn:oasis:names:tc:SAML:2.0:attrname-format:basic` / `:uri` /
  `:unspecified`.
- **Value** — a Classic EL expression, up to 1024 characters. API `values` is a
  string array.
- Bindings: `user.*`, `appuser.*` (Okta's example for a Profile Editor app
  attribute is `appuser.NewRole`), `app.*`, `org.*`, `session.amr`.
- `app.id` / `app.clientId` / `app.profile` "don't work for SAML 2.0 apps" — those
  are OIDC-claim-only. `[docs]` EL
- `session.amr` with Name format **Unspecified** emits one `AttributeValue` per
  method (`pwd`, `mfa`, `swk`, …). With a federated IdP as primary authenticator,
  the value is only `pwd` (smart card: only `sc`). `[docs]` help _pass-authn-context_
- OIN apps process attribute statements through Dynamic SAML; the expression
  language is unchanged. `[docs]`

## 3. SAML group attribute statements (legacy)

`[docs]` help _define-group-attribute-statements_; `[spec]` `SamlAttributeStatementGroup`:

- **Filter** — Starts with, Equals, Contains, Matches regex (API `filterType`:
  `STARTS_WITH`, `EQUALS`, `CONTAINS`, `REGEX`); **Value** — up to 512 characters,
  matched against Okta group names.
- Send every group: Filter **Matches regex**, Value `.*`. `[docs]`
- Okta sets no limit on the number of attributes; the SP or browser may reject a
  large assertion. `[docs]`
- Case sensitivity of these SAML filters is `[undocumented]` — the
  case rules published for authorization-server `group_filter_type` (§6) are a
  different object; don't carry them over.
- Group statements don't use `user.getGroups`, which goes through **profile**
  attribute statements instead. `[docs]` EL

## 4. App-level claims, new configuration (federated claims) — OIE EL

`[docs]` help _federated-claims-overview_; guide _federated-claims_; `[spec]` `FederatedClaim`.

| Expression                                    | Example                                                                                                                                   |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| User profile attribute                        | `user.profile.firstName`                                                                                                                  |
| Groups                                        | `user.getGroups({'group.id': {'00gjitX9HqABSoqTB0g3'}}, {'group.profile.name': 'Engineering.*'})` — project names with `.![profile.name]` |
| Device profile                                | `device.profile.managed`                                                                                                                  |
| Entitlements (needs Okta Identity Governance) | `appuser.entitlements.role`                                                                                                               |
| Session AMR / id                              | `session.amr`, `session.id`                                                                                                               |

- API body: `{"name": "<claim name>", "expression": "<OIE EL>"}`.
- Multi-valued results become several SAML `AttributeValue`s, or a JSON array in the
  ID token. `[docs]`
- **SAML empty handling:** "If a SAML attribute statement expression evaluates to
  empty, Okta omits that claim from the SAML response. If all expressions evaluate
  to empty, Okta may send an assertion with an empty AttributeStatement element,
  which some service providers reject, causing sign-in failures." `[docs]`
- OIE reference: custom token claims support only `user.id`, `user.status`,
  `user.profile.*`, `user.displayName`, `user.locale`, `user.username`,
  `user.fullName`, `user.realmId` — not `user.created`, `user.lastUpdated`,
  `user.passwordChanged`, `user.lastLogin`. `[docs]`
- `appuser.entitlements.*` works in federated claims only, not in sign-in policies.
  `[docs]` (One paragraph of the federated-claims guide writes
  `appuser.entitlement.` — singular. Every other source, the API spec included,
  writes `appuser.entitlements.`.)
- Function syntax is the OIE method style — `functions.md` §8.

## 5. OIDC on the org authorization server

- "You can only add custom claims to a custom authorization server, not the org
  authorization server." The org server supports a **groups claim on the ID token
  only**, configured on the app. `[docs]` customize-tokens-returned-from-okta,
  customize-tokens-groups-claim
- App → Sign On → OpenID Connect ID Token → **Groups claim type**: **Filter**
  (Starts with / Equals / Contains / Matches regex against Okta group names) or
  **Expression** (`Groups.startsWith("OKTA", "IT", 10)`, `getFilteredGroups(...)`,
  `user.getGroups(...)`). "For groups not sourced in Okta, you need to use an
  expression." `[docs]`
- **Thin vs fat ID token.** Implicit, Interaction Code, Resource Owner Password,
  and SAML 2.0 Assertion grants get a **thin** ID token: "Profile attributes and
  groups aren't returned, even if those scopes are included in the request" — call
  `/userinfo` with the access token. Authorization Code (± PKCE), and a bare
  `response_type=id_token`, get a fat ID token with groups. `[docs]`
- A missing groups claim on the org server is a thin-token question before it is
  an expression question.

## 6. Custom authorization server claims

`[spec]` `OAuth2Claim`; `[docs]` customize-authz-server, customize-tokens-returned-from-okta:

| Field                  | Values and meaning                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claimType`            | `IDENTITY` (ID token) or `RESOURCE` (access token)                                                                                                                                                      |
| `valueType`            | `EXPRESSION` (Classic EL), `GROUPS` (filter), `SYSTEM` (Okta-created)                                                                                                                                   |
| `value`                | EL when `EXPRESSION`; a **string literal** matched by `group_filter_type` when `GROUPS`. Expressions up to **1024 characters**                                                                          |
| `group_filter_type`    | `STARTS_WITH`, `EQUALS`, `CONTAINS` — **not case-sensitive**; `REGEX` — **case-sensitive**                                                                                                              |
| `alwaysIncludeInToken` | Always true for access-token claims. False on an ID-token claim → omitted from the ID token when it's issued alongside an access token or by `authorization_code`; the client reads it from `/userinfo` |
| `conditions.scopes`    | Claim is returned only when one of these scopes is granted                                                                                                                                              |
| `status`               | Disable to test without deleting                                                                                                                                                                        |

Bindings available here (Classic EL):

- `user.*`, `appuser.*` (Okta's example: `appuser.username`), `user.getInternalProperty("id")`.
- `app.id`, `app.clientId`, `app.profile.*` — "You can access any values that are
  put inside the app profile using `app.profile`"; the app profile "accepts any
  JSON-compliant content". `[docs]` This makes per-client configuration (an
  allowlist, a limit, a tenant id) possible without one claim per client.
- `access.scope` — granted scopes as an array; a claim may be named `scope`.
  Space-delimited: `String.replace(Arrays.toCsvString(access.scope),","," ")`.
- **Not allowed:** explicit app references — `zendesk.firstName`,
  `office365_app.domain`. "Explicit references to apps aren't supported for OAuth
  2.0/OIDC custom claims." Use implicit `appuser.*` / `app.*`. `[docs]`
- `org.*` and `session.*` availability in these claims is `[undocumented]`.

Other rules:

- The custom server needs an access policy and rule, "or the request fails".
  `[docs]` customize-tokens-static
- Claims are never published in the discovery document (`/.well-known/...`); custom
  scopes appear only when marked publicly discoverable. `[spec]` oauth-minimal
- **Token Preview** (the authorization server's tab) evaluates claims for a chosen
  client, user, grant type, and scopes without minting a real token. Use it before
  shipping any claim. `[docs]`

## 7. Groups in tokens: choosing the function

| Need                                                 | Use                                                               | Why                                                                                |
| ---------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Okta-sourced groups by name pattern, org AS ID token | App groups claim **Filter**                                       | No expression needed                                                               |
| Groups from AD / Workday / apps by prefix            | `Groups.startsWith("active_directory", "App-", 50)`               | Filters by source; legacy but documented for claims                                |
| A fixed allowlist of group ids, per client           | `getFilteredGroups(app.profile.groupallowlist, "group.name", 40)` | Allowlist lives on the app profile; unaffected by renames and same-name collisions |
| Groups whose names collide across sources            | `getFilteredGroups` or `user.getGroups` with `group.source.id`    | `Groups.*` match on `name` only                                                    |
| Anything on the **new** app claims                   | `user.getGroups({...}).![profile.name]`                           | OIE EL; `Groups.*` and `getFilteredGroups` are not in the OIE reference            |
| Custom formatting per group (prefix AD vs Okta)      | `getFilteredGroups` `group_expression`                            | It's evaluated per group                                                           |
| Empty list instead of null                           | `… ?: {}`                                                         | Elvis on null or empty                                                             |

`Groups.*` "return all groups that match the specified criteria without needing to
have groups specified in the app" — app assignment does not scope them. `[docs]`

## 8. Limits

- Groups: "Up to 100 groups are included in the claim. If the filter results in
  more than that, the request fails." `[docs]` customize-authz-server. On the org
  server, the API can't create ID tokens when more than 100 groups match **and** the
  grant is anything other than Authorization Code (± PKCE). `[docs]` help
- `Groups.*` and `getFilteredGroups` `limit`: 1–100 ("Must be a valid EL expression
  and evaluate to a value between 1-100"), except under Authorization Code (± PKCE),
  where any limit works. More matches than `limit` → "an error is returned". The
  static-allowlist guide also says "must be less than 100" in another sentence —
  the docs disagree on whether 100 itself is allowed.
- Expression: 1024 characters (authorization server claim; SAML statement value).
  SAML group statement filter value: 512. SAML attribute name: 512.
- Maximum token or assertion size: `[undocumented]`.

## 9. Failure behaviour and how to debug

- A claim that can't be evaluated logs System Log event
  **`app.oauth2.as.evaluate.claim`** (category `outbound-federation`) with the
  client id, user id, and the claims that failed. `[docs]` event-types catalog —
  query it with the `okta-api` skill's `references/system-log.md`.
- Whether an `EXPRESSION` claim that evaluates to null (or errors) is omitted or
  fails the token is `[undocumented]`. Assert only what Token Preview or the System
  Log shows for that configuration.
- More than 100 groups → the token request fails. `[docs]`
- Debug order:
  1. Right **surface and dialect**? (`user.firstName` on a new app claim fails.)
  2. On the org server: thin token? Groups claim requires a fat token or `/userinfo`.
  3. On a custom server: is the claim gated by `conditions.scopes` the request
     didn't ask for? Is `alwaysIncludeInToken` false on an ID-token claim?
  4. Token Preview with the exact client, grant, user, and scopes.
  5. System Log `app.oauth2.as.evaluate.claim`.

## 10. Worked claims

From Okta's docs unless marked composed.

| Surface                          | Name                   | Value                                                                                                              | Output                          |
| -------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| Custom AS, ID token              | `IDTClaim`             | `user.preferredLanguage`                                                                                           | `"eng"`                         |
| Custom AS, access token          | `ATClaim`              | `user.secondEmail`                                                                                                 | `"juser@gmail.com"`             |
| Custom AS, Groups, Matches regex | `GroupsClaim`          | `.*`                                                                                                               | `["Midwest Sales","Everyone"]`  |
| Org AS, groups claim expression  | `groups`               | `Groups.startsWith("OKTA", "IT", 10)`                                                                              | `["IT"]`                        |
| Org / custom AS                  | `groups`               | `getFilteredGroups(app.profile.groupallowlist, "group.name", 40)`                                                  | `["IT"]`                        |
| Custom AS                        | `scope`                | `String.replace(Arrays.toCsvString(access.scope),","," ")`                                                         | granted scopes, space-delimited |
| Custom AS                        | `app_label`            | `app.profile.label`                                                                                                | the app's label                 |
| SAML legacy                      | `FirstName`            | `user.firstName`                                                                                                   |                                 |
| SAML legacy, Unspecified         | `amr`                  | `session.amr`                                                                                                      | one value per method            |
| New claims (OIE)                 | `PermissionAssignment` | `appuser.entitlements.permission`                                                                                  | `["Read","Write"]`              |
| New claims (OIE)                 | `groups`               | `user.getGroups({'group.profile.name': 'App-', 'operator': 'STARTS_WITH'}).![profile.name]`                        | (composed)                      |
| Custom AS (composed)             | `employee_id`          | `user.employeeNumber != null AND user.employeeNumber != "" ? user.employeeNumber : user.getInternalProperty("id")` |                                 |

## 11. Open questions

`[undocumented]` as of 2026-10-05 — test in the org (Token Preview, a test SAML
sign-in) before asserting:

- Null or error in an authorization-server `EXPRESSION` claim: omitted vs request
  fails.
- Legacy SAML statements over a multi-valued (array) attribute: one CSV value vs
  several `AttributeValue`s. (Forum threads mention an org flag
  `SAML_SUPPORT_ARRAY_ATTRIBUTES`; that is not official documentation.)
- Null in a legacy SAML statement: attribute omitted vs empty value.
- Which claim names the Claims API rejects on create. (The token inline hook
  documents that system claims like `iss` and `ver` can't be modified; that's a
  different surface.)
- `org.*` / `session.*` in authorization-server claims; any claim context in a
  client-credentials (no-user) token.

## Sources

- Customize tokens — https://developer.okta.com/docs/guides/customize-tokens-returned-from-okta/main/
- Groups claim — https://developer.okta.com/docs/guides/customize-tokens-groups-claim/main/
- Dynamic allowlist (`Groups.*`) — https://developer.okta.com/docs/guides/customize-tokens-dynamic/main/
- Static allowlist (`getFilteredGroups`) — https://developer.okta.com/docs/guides/customize-tokens-static/main/
- Authorization server claims — https://developer.okta.com/docs/guides/customize-authz-server/main/
- Federated claims — https://developer.okta.com/docs/guides/federated-claims/main/ and https://help.okta.com/oie/en-us/content/topics/apps/federated-claims-overview.htm
- SAML attribute statements — https://help.okta.com/en-us/content/topics/apps/define-attribute-statements.htm
- SAML group statements — https://help.okta.com/oie/en-us/content/topics/apps/define-group-attribute-statements.htm
- Authentication context in SAML — https://help.okta.com/en-us/content/topics/apps/pass-authn-context.htm
- OIDC app wizard — https://help.okta.com/oie/en-us/content/topics/apps/apps_app_integration_wizard_oidc.htm
- System Log event types — https://developer.okta.com/docs/reference/api/event-types/
