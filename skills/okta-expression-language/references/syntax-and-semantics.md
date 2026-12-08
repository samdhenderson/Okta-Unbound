# Syntax and semantics

How an Okta expression is spelled and how it evaluates: the two dialects, the
context objects each surface binds, literals, operators, and the null / type /
case rules. Function signatures live in `functions.md`; this file is the grammar.

## Contents

1. Two dialects — pick one before writing anything
2. Context objects, and where each one is bound
3. Literals
4. Operators
5. Null, empty string, and absent
6. Types and coercion
7. Case sensitivity
8. What the docs do not say (test before relying on it)

---

## 1. Two dialects — pick one before writing anything

Okta ships two expression languages that share a name and most of a syntax, and an
expression that is correct in one is wrong in the other.

|                | Classic EL                                                                                                                                                                   | EL for Identity Engine (OIE EL)                                                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User attribute | `user.firstName`                                                                                                                                                             | `user.profile.firstName`                                                                                                                                                                   |
| Reference      | developer.okta.com/docs/reference/okta-expression-language/                                                                                                                  | developer.okta.com/docs/reference/okta-expression-language-in-identity-engine/                                                                                                             |
| Used by        | Group rules, profile mappings, username formats, IdP username transforms, legacy SAML attribute statements, legacy OIDC groups claim, **custom authorization server claims** | App sign-in (authentication) policy rules, federated claims (the new app claims UI, `/api/v1/apps/{id}/federated-claims`), Access Certification campaigns, Entitlement Management policies |

`[docs]` Classic EL "can [be used] throughout the Admin Console and API for Okta
Classic Engine and Okta Identity Engine." OIE EL: "Expressions used outside of
these areas should continue using the features and syntax of Expression Language."

**An OIE org still uses Classic EL almost everywhere.** "Identity Engine" names the
org's engine, not the dialect. A group rule in an OIE org is Classic EL; only the
surfaces in the right-hand column take OIE EL. `[kb]` support.okta.com
_okta-group-rule-limitations-and-restrictions_: OIE orgs must use "legacy Okta
Expression Language" features and syntax outside application policies.

Both dialects are "based on SpEL and [use] a subset of the functionalities offered
by SpEL." `[docs]` A SpEL feature is available only where Okta documents it — the
subset is not enumerated on the Classic page. The OIE page lists what it removes:
decrement, increment, `instanceof`, `between`, assignment, bean / constructor /
function / type / variable references, qualified identifiers. `[docs]`

OIE EL also changes the **function style** (method calls — `user.profile.email.substringBefore('@')`
instead of `String.substringBefore(user.email, "@")`) and the **logical operators**
(`&&` / `||` instead of `AND` / `OR`). The full OIE grammar, its context objects
(`security`, `device`, `login`, `accessRequest`), and its function table are in
`identity-engine-policies.md`. Everything below this point describes Classic EL.

## 2. Context objects, and where each one is bound

A binding that is not in scope on a surface is a save-time error or a silent
null, depending on the surface — never assume one carries over.

| Binding                                                                   | Means                                                                                                    | Bound on                                                                    | Source                                                                                                 |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `user.$attr`                                                              | Okta user profile attribute (Classic)                                                                    | Everywhere Classic EL runs                                                  | `[docs]` EL #okta-user-profile                                                                         |
| `user.getInternalProperty("id")` / `("status")`                           | User id / lifecycle status — not profile attributes                                                      | General; Okta recommends it for status in group rules                       | `[docs]` EL #okta-user-id-and-status                                                                   |
| `appuser.$attr`                                                           | Implicit, in-context app user profile                                                                    | Where an app is in context: App→Okta mappings, SAML statements, OIDC claims | `[docs]` EL #application-user-profile                                                                  |
| `appUser.$attr`                                                           | Same, as the mapping help page spells it                                                                 | App→Okta mapping only                                                       | `[docs]` help _usgp-attribute-mappings-expressions_                                                    |
| `$app.$attr` (e.g. `active_directory.managerUpn`, `google.nameGivenName`) | Explicit app user profile, by app **name** (not label); later instances get a suffix (`zendesk_9ao1g13`) | Mappings (either direction); **not** OIDC custom claims                     | `[docs]` EL #application-user-profile                                                                  |
| `source.$attr`                                                            | "The object on the left" of a mapping                                                                    | Either mapping direction; also username templates `${source.login}`         | `[docs]` help _usgp-attribute-mappings-expressions_; `[spec]` `ApplicationCredentialsUsernameTemplate` |
| `idpuser.$attr`                                                           | In-context IdP user profile                                                                              | **Only** the IdP username transform                                         | `[docs]` EL #idp-user-profile                                                                          |
| `app.$attr` (e.g. `app.domain`)                                           | Implicit in-context app instance properties                                                              | Where an app is in context                                                  | `[docs]` EL #application-properties                                                                    |
| `$app_app.$attr` (e.g. `office365_app.domain`)                            | Explicit app instance properties (name + `_app`)                                                         | **Not** OIDC custom claims                                                  | `[docs]` EL #application-properties                                                                    |
| `app.id`, `app.clientId`, `app.profile.*`                                 | OIDC app identity and its free-form JSON profile                                                         | **OAuth 2.0 / OIDC custom claims only** — "don't work for SAML 2.0 apps"    | `[docs]` EL #expressions-for-oauth-2-0-oidc-custom-claims                                              |
| `access.scope`                                                            | Array of granted scopes                                                                                  | Custom authorization server claims                                          | `[docs]` EL #access-scope-samples                                                                      |
| `org.$attr` (e.g. `org.name`, `org.subDomain`)                            | Org properties                                                                                           | General (per-surface availability not stated)                               | `[docs]` EL #organization-properties                                                                   |
| `session.amr`                                                             | Array of RFC 8176 AMR values, e.g. `["mfa","pwd","kba"]`                                                 | Documented for SAML attribute statements                                    | `[docs]` EL #session-properties                                                                        |
| `target_app.$attr` (e.g. `target_app.namingContext`)                      | The mapping's target app instance                                                                        | Appears in Okta's own Workday→AD mapping example                            | `[docs]` help _workday-provisioning_                                                                   |

`[docs]` Group rules: "Only group and user attributes are supported. Application
attributes aren't supported." Attributes from Workday, AD, or other sources must be
mapped onto the Okta user profile before a rule can test them.

`[docs]` Attribute names that differ only by case collide, including a custom
attribute that case-collides with a base attribute (`firstName` / `FirstName`).

## 3. Literals

| Kind                  | Example                                                                                        | Source                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| String                | `'Hello world'` or `"Hello world"` — both quote styles appear in Okta's examples               | `[docs]` EL #constants-and-operators                               |
| Integer               | `1234`                                                                                         | `[docs]`                                                           |
| Number                | `3.141`                                                                                        | `[docs]`                                                           |
| Boolean               | `true`                                                                                         | `[docs]`                                                           |
| Null                  | `null` (examples also write `NULL` inside `Arrays.*`)                                          | `[docs]` EL #check-for-null-and-blank-attributes, #array-functions |
| Array                 | `{1, 2, 3}` — curly braces, element access `{1, 2, 3}[0]` or `user.arrayProperty[0]`, 0-based  | `[docs]`                                                           |
| Map (search criteria) | `{'group.profile.name': 'Everyone', 'operator': 'EXACT'}` — only as `user.getGroups` arguments | `[docs]` EL #get-groups-for-users                                  |

A backslash appears unescaped inside a string in Okta's own examples
(`"XDOMAIN\" + …`). Okta does not document escape sequences.

## 4. Operators

| Operator             | Meaning                                                                                                                                           | Source                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `==`, `!=`           | Equality / inequality. `=` (assignment) is rejected in conditions                                                                                 | `[docs]` EL #conditional-expressions |
| `<`, `>`, `<=`, `>=` | Relational                                                                                                                                        | `[docs]`                             |
| `AND`, `OR`          | Logical, uppercase word forms as documented                                                                                                       | `[docs]`                             |
| `!`                  | NOT                                                                                                                                               | `[docs]`                             |
| `+`                  | String concatenation: `user.firstName + " " + user.lastName`                                                                                      | `[docs]`                             |
| `c ? a : b`          | Ternary; nests (`a ? x : b ? y : z`)                                                                                                              | `[docs]` EL #conditional-expressions |
| `a ?: b`             | Elvis — `b` when `a` is **null or empty string**                                                                                                  | `[docs]` EL #constants-and-operators |
| `matches`            | Regex match, `user.title matches '(?i)engineer'`. **Deprecated**, yet still the only documented regex test on a profile attribute in a group rule | `[docs]` EL #conditional-expressions |
| `.![expr]`           | SpEL collection projection over `user.getGroups(...)`                                                                                             | `[docs]` EL #get-groups-for-users    |

`[docs]` The Elvis example is `Groups.startsWith("OKTA", "TEST", 100) ?: {}` — the
idiomatic way to turn a null group list into an empty one.

## 5. Null, empty string, and absent

`[docs]` EL #check-for-null-and-blank-attributes:

- An attribute that has **never been populated** is `null` → test `user.x == null`.
- An attribute that was **populated and then cleared** is `""`, not `null` →
  test `user.x == ""`.
- Guard both when either can occur:
  `user.employeeNumber != "" AND user.employeeNumber != null ? user.employeeNumber : user.nonEmployeeNumber`
- Elvis `?:` treats null and `""` alike, which makes it the shortest guard when
  the fallback is a value: `user.nickName ?: user.firstName`.

Other documented null behaviour:

- `Arrays.size(NULL)` → `0`; `Arrays.isEmpty(NULL)` → `true`. `[docs]`
- `findDirectoryUser()` / `findWorkdayUser()` → `null` when the user has zero
  **or more than one** assignment; `hasDirectoryUser()` → `false` in both cases.
  Guard with the `has…` form. `[docs]`
- Time functions given `""` "might result in unexpected behavior" — check for empty
  first. `[docs]`
- New app claims (federated claims) on SAML: an expression that evaluates to empty
  omits the attribute; if every expression is empty, some SPs reject the assertion.
  `[docs]` help _federated-claims-overview_

**Whether a mapping that evaluates to null clears the target** is documented only
for SAML IdP → Okta mappings, where the previous value is **kept** by default.
`[kb]` For every other mapping direction it is `[undocumented]` — see
`profile-mappings.md`.

## 6. Types and coercion

- Group-rule conditions and ternary conditions **must evaluate to Boolean**. `[docs]`
- Every `Time.*` function returns **String** — including Unix and Windows
  timestamps. Compare them as strings only when they have equal width.
  `Iso3166Convert.toNumeric` also returns a String. `[docs]`
- `Convert.toInt(double)` rounds to nearest (`123.6` → `124`); `Convert.toNum`
  returns a Double. `[docs]`
- `Arrays.*` accept a CSV string and convert it to an array. `[docs]`
- `String.len` returns Integer; `String.substring(s, start, end)` is 0-based and
  end-exclusive (`String.substring("This is a test", 2, 9)` → `is is a`). `[docs]`
- Mapping into an enum or reference attribute must produce a value inside the app's
  allowed set, or the **app assignment fails**. `[docs]` help
  _usgp-map-attributes-provisioning_
- UD attribute types: `string`, `boolean`, `integer` (64-bit Long), `number`
  (64-bit Double), `array` (of string / number / integer / reference). `[spec]`
  `UserSchemaAttributeType`; `[docs]`

Okta does not publish implicit-coercion rules (e.g. `"5" == 5`). Convert explicitly
on surfaces that allow `Convert.*`; on group rules (which ban it), store the
attribute with the type the rule needs.

## 7. Case sensitivity

What is documented:

- Authorization-server `group_filter_type`: `STARTS_WITH`, `EQUALS`, `CONTAINS` are
  **not** case-sensitive; `REGEX` **is**. `[spec]` `OAuth2Claim.group_filter_type`
- Joda date patterns are case-sensitive: `MM` month vs `mm` minute, `dd` day of
  month vs `DD` day of year. Getting it wrong can make "the month always resolv[e]
  to `01`". `[docs]`
- `matches` takes Java regex; Okta's example uses the inline `(?i)` flag for a
  case-insensitive match. `[docs]`
- Attribute names collide case-insensitively (§2). `[docs]`

- OIE EL (only): "String operations in Okta Expression Language are case-sensitive."
  `[docs]` help _office365/custom-client-filter_; the OIE reference shows
  `'This is a test'.contains('Test')` → `False`. This statement sits on an OIE
  page and is not repeated on the Classic reference — do not carry it over.

What is **not** documented for Classic EL: case sensitivity of `==` on strings,
`String.stringContains`, `String.startsWith`, the `isMemberOfGroupName*` family,
`user.getGroups` name matching, and the SAML group statement filters. For a
case-insensitive test, normalise both sides explicitly —
`String.toLowerCase(user.department) == "sales"` — rather than relying on either
behaviour.

## 8. What the docs do not say (test before relying on it)

Each of these is `[undocumented]`: Okta's pages neither permit nor forbid it. An
answer that depends on one must be tested in the org (rule **Preview**, mapping
**Preview**, authorization server **Token Preview**) before it is stated as fact.

- Operator precedence. Parenthesise every mixed `AND`/`OR`.
- `&&`, `||`, lowercase `and`/`or`. (Real tenant rules use `&&`/`||` and Okta
  accepts them — `[verified: src/shared/ruleEvaluator.ts → RULE_CONNECTIVE_OPERATORS]`
  handles both because existing rules contain both — but Okta's docs show only
  `AND`/`OR`. Write the documented form.)
- Arithmetic (`+ - * /` on numbers).
- Safe navigation `?.` and collection selection `.?[ ]` — documented in neither
  dialect's reference. (`.?[ ]` appears in Okta's event-hook filter examples, which
  are a different feature.)
- String escape sequences.
- A maximum expression length for group rules and profile mappings. (Documented
  lengths: 1024 characters for an authorization-server claim expression and a SAML
  attribute statement value; 512 for a SAML group statement filter value; 9–1024
  for an IdP username template. `[docs]` / `[spec]`)

## Sources

- Okta Expression Language — https://developer.okta.com/docs/reference/okta-expression-language/
- EL in Identity Engine — https://developer.okta.com/docs/reference/okta-expression-language-in-identity-engine/
- Mapping expressions (contexts) — https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-attribute-mappings-expressions.htm
- Docs source, more reliably fetchable than the rendered pages —
  https://raw.githubusercontent.com/okta/okta-developer-docs/master/packages/@okta/vuepress-site/docs/reference/okta-expression-language/index.md
