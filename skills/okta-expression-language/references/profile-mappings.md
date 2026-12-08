# Profile mappings

Expressions that move attributes between an app, directory, or IdP and the Okta user
profile — plus username formats and IdP username transforms, which use the same
language. Classic EL throughout.

## Contents

1. Direction, and which bindings each direction has
2. Functions available in mappings
3. Apply-on-create vs create-and-update; "Do not map"
4. Types, enums, and the assignment failures they cause
5. Null, empty, and clearing a value
6. Who owns the attribute: profile and attribute-level sourcing
7. Username formats and overrides
8. Directory specifics: Active Directory, Workday
9. IdP mappings and username transforms
10. The Mappings API
11. Worked mappings
12. Open questions

---

## 1. Direction, and which bindings each direction has

There are two mapping directions and **the bindings differ between them**. `[docs]`
help _usgp-attribute-mappings-expressions_, verbatim:

| Binding                                                                        | Means                                        | Direction                                       |
| ------------------------------------------------------------------------------ | -------------------------------------------- | ----------------------------------------------- |
| `source.$attr`                                                                 | "The object on the left"                     | Either                                          |
| `user.$attr`                                                                   | The Okta user profile                        | **Okta → App only**                             |
| `appUser.$attr` / `appuser.$attr`                                              | The in-context app user (implicit)           | **App → Okta only**                             |
| `<appName>.$attr` (e.g. `google.nameGivenName`, `active_directory.managerUpn`) | A specific app user profile, by app **name** | Either — references an app outside this mapping |

- An app's name, not its label. Further instances of the same app get a suffix:
  `google`, `google_<random>`, … — read the exact name in Profile Editor (lighter
  text under the label). `[docs]`
- Okta's pages spell the implicit binding both `appUser` and `appuser`; whether it
  is case-insensitive is `[undocumented]`. Okta's EL reference and its Workday and
  Smart Card examples use `appuser`.
- Mappings are always **Okta ↔ App**. "Same type source/target mappings aren't
  supported." `[spec]` `ProfileMapping`

`[docs]` help _usgp-about-attribute-mappings_ — two facts that decide where logic
belongs:

> "Mappings are applied when the Okta user profile is updated, and not when the
> source profile is updated. To ensure mapped data is consistently sent to target
> apps, the expressions used in profile mappings should only include Okta user
> profile attributes."

> "Attributes aren't updated or reapplied when the user's group membership
> changes."

So an Okta → App expression that reads another app's profile, or a group
membership, goes stale until something touches the Okta profile. Pull the foreign
value into an Okta attribute with an App → Okta mapping first, then map that
attribute outward.

## 2. Functions available in mappings

"All functions work in UD mappings." `[docs]` That includes `Convert.*`,
`Iso3166Convert.*`, `Time.*`, `Arrays.*`, manager / assistant,
`hasDirectoryUser` / `findDirectoryUser`, `hasWorkdayUser` / `findWorkdayUser`,
`user.getLinkedObject`, and `user.getGroups`. **Exception:** `Groups.contains /
startsWith / endsWith` "can't [be used] with property mappings". `[docs]` EL — the
more specific statement wins over the help page's "all".

This is why mappings are where to compute what group rules can't: a date
comparison, a type conversion, or a manager lookup lands in an Okta attribute, and
the rule tests that attribute (`group-rules.md` §4).

Manager functions take `"active_directory"` as their only source and **do not
re-fire when the manager changes**. `[docs]`

## 3. Apply-on-create vs create-and-update; "Do not map"

`[docs]` help _usgp-about-selective-profile-push_:

- **Apply mapping on user create and update** — pushes on create and on every
  profile change.
- **Apply mapping on user create only** — pushes once, on create.
- **Do not map** — removes the mapping.
- "During any profile update, Okta pushes the **full** profile of an app user,
  including attributes that are set to Apply mapping on user create only and Do not
  map. Okta never pushes only a subset of attributes." "Create only" stops the
  _expression_ re-evaluating; it does not stop the attribute being sent.
- Profile push is one-way, Okta → app.

API equivalent: `pushStatus` `PUSH` (create and update) / `DONT_PUSH` (create
only). Remove a mapping with `{"properties": {"nickName": {"expression": null, "pushStatus": null}}}`.
`[spec]`

After saving: **Save Mappings → Apply updates now**; on provisioning apps, **Force
Sync** applies new mappings immediately. The mapping editor's Preview shows green
for valid (including valid-but-empty) and red with an error for invalid. `[docs]`

## 4. Types, enums, and the assignment failures they cause

- UD types: `string`, `boolean`, `integer` (64-bit Long), `number` (64-bit
  Double), `array` (of string / number / integer / reference), `reference`; enum
  supports every type except boolean. `[docs]`, `[spec]`
- The expression's result must match the target's type. Convert explicitly
  (`Convert.toInt(appuser.employeeNumber)`), and remember `Time.*` and
  `Iso3166Convert.toNumeric` return **strings**. `[docs]`
- **Enum and reference targets:** "ensure that the evaluated values are within the
  sets defined by the assigned app. App assignments fail when these values don't
  match." `[docs]` A `String.stringSwitch` or ternary with an explicit default that
  is itself a legal enum value avoids this.
- Workday custom fields arrive as strings; set a type with the
  `<type>:<name>` override prefix (`string`, `boolean`, `integer`, `number`,
  `decimal`). `[docs]`
- Up to five unique attributes per user type, sharing one namespace; an import that
  would break uniqueness fails for those users. `[docs]`
- Reserved names a custom attribute can't take: `id, profile, status,
transitioningtostatus, created, activated, statuschanged, lastlogin,
lastupdated, passwordchanged, type, realm, realmId, password, credentials,
_links, _embedded, class, classloader`. `[docs]`

## 5. Null, empty, and clearing a value

- Never-populated is `null`; populated-then-cleared is `""`. `[docs]`
- Elvis gives a fallback for both: `appuser.preferredName ?: appuser.firstName`.
- An attribute whose source priority is "Override profile source" "has a null value
  and must be mapped". `[docs]`
- **SAML IdP → Okta:** when the IdP sends null or blank, "Okta preserves the previous
  user profile attribute value rather than clearing it"; Okta Support can change
  this. `[kb]`
- **Whether a mapping that evaluates to `null` clears the target in any other
  direction is `[undocumented]`.** Don't promise that returning `null` will blank a
  downstream attribute; verify on one user (Preview, then a single assignment) first.
- Workday: removing a custom attribute in Workday and re-importing "doesn't erase
  the custom attribute value that was previously imported." `[docs]`

## 6. Who owns the attribute: profile and attribute-level sourcing

An expression on an attribute that another source masters gets overwritten on that
source's next import. Check ownership before writing a mapping.

- "At any given time, there can only be one profile source for a user's profile."
  `[docs]`
- Attribute-level sourcing designates per-attribute sources: Inherit from profile
  source (default), Inherit from Okta, or **Override profile source**. It applies to
  Okta user profiles only. `[docs]`
- Editing an attribute in the Admin Console "is not available if the user is not
  sourced by Okta". `[docs]`
- Profile source + "Update User Attributes" on one app: "Okta to app updates can
  overwrite attributes that are sourced by another identity source. There's no
  partial push option." `[docs]`

The `okta-api` skill's `references/users-and-mfa.md` (Profile sourcing) covers
finding a user's profile source through the API.

## 7. Username formats and overrides

App username formats are mapping expressions in the `${…}` template form with a
`source` binding. The built-in set `[spec]` `ApplicationCredentialsUsernameTemplate`:

| Name                            | Template                                      |
| ------------------------------- | --------------------------------------------- |
| Okta username                   | `${source.login}` (the default)               |
| Okta username prefix            | `${fn:substringBefore(source.login, "@")}`    |
| Email                           | `${source.email}`                             |
| Email (lowercase)               | `${fn:toLowerCase(source.email)}`             |
| Email prefix                    | `${fn:substringBefore(source.email, "@")}`    |
| AD SAM Account Name             | `${source.samAccountName}`                    |
| AD SAM Account Name (lowercase) | `${fn:toLowerCase(source.samAccountName)}`    |
| AD User Principal Name          | `${source.userName}`                          |
| AD User Principal Name prefix   | `${fn:substringBefore(source.userName, "@")}` |
| AD Employee ID                  | `${source.employeeID}`                        |
| LDAP UID + custom suffix        | `${source.userName}${instance.userSuffix}`    |

`type` is `BUILT_IN`, `CUSTOM`, or `NONE`; `pushStatus` decides whether a CUSTOM
username is pushed on update. `[spec]`

**Overrides** `[docs]` help _usgp-about-expressions_, _usgp-override-app-username_:

- A username override in Profile Editor replaces the app's selected format; the
  username mapping shown on the app's Sign On page is the source of truth for
  Okta → App.
- To keep an app username continuously updated: override with a mapping and set it
  to **Apply mapping on user create and update** — works for any app, provisioning
  or not.
- AD, LDAP, and SAML IdP username overrides are made in Profile Editor; for AD the
  username is `cn`.
- Changing the username while the Sign On page has "User sets username and
  password" selected errors.
- Okta's own username is overridden on the **App to Okta User** tab →
  "Override with mapping".

## 8. Directory specifics

**Active Directory** `[docs]` help _directory_ad_field_mappings_:

- Default Okta → AD: `sAMAccountName ← substringBefore(user.login, "@")`,
  `cn ← user.firstName + " " + user.lastName`.
- `managerUpn` needs the manager in the same domain; `managerDn` allows another.
- A user missing an AD attribute Okta requires is ignored (email falls back to UPN).
  A custom attribute marked required in Profile Editor with no AD field
  **deprovisions** the user on the next import or JIT sign-in.
- `onPremisesSamAccountName`, `onPremisesDomainName`, and
  `onPremisesUserPrincipalName` "aren't synced by default. Adding mapping to these
  attributes cause the provisioning to fail." `[docs]` help _usgp-map-profile-attribute_
- `accountExpires` (Windows file time, `9223372036854775807` = never):
  `appuser.accountExpires != "9223372036854775807" ? Time.fromIso8601ToString(Time.fromWindowsToIso8601(appuser.accountExpires), "dd-MM-yyyy") : ""`

**Workday** `[docs]` help _workday-provisioning_ — Okta's recommended Workday →
Okta mappings include `appuser.businessTitle → title`, `appuser.businessUnit →
department`, `appuser.employeeID → employeeNumber`, `appuser.managerUserName →
manager`, `appuser.supervisoryOrg → organization`, `appuser.workPhone →
primaryPhone`. "Okta doesn't import or set the value of secondEmail." Okta → AD
manager UPN:
`hasWorkdayUser() ? (findWorkdayUser().managerUserName + "@" + target_app.namingContext) : null`

## 9. IdP mappings and username transforms

- IdP → Okta attribute mappings live under Security → Identity Providers → (IdP) →
  Edit Profile and Mappings → Map Attributes. `[docs]`
- `idpuser.*` is bound **only** in the IdP username transform. `[docs]` Default
  IdP username: `idpuser.email`; default match against: Okta Username. `[docs]`
- The transform "must return a string, evaluate to a single value, and it must
  match the value of the IdP Match against field." `[docs]` Smart Card help
- `idpuser` isn't available when testing; test with `appuser`, then substitute
  `idpuser` everywhere before saving. `[docs]` Smart Card help
- Template length 9–1024 characters; "You must define an IdP user profile
  attribute before it can be referenced". `[spec]` `PolicyUserNameTemplate`
- JIT fails when the target username isn't unique or a required Okta attribute is
  missing after mapping — Okta's own wording is that it "may fail". JIT creates only
  users who aren't already Okta users. `[spec]`, `[docs]`

## 10. The Mappings API

```
GET  /api/v1/mappings?sourceId={id}&targetId={id}    # user type id or app instance id; limit ≤ 200, Link-paginated
GET  /api/v1/mappings/{mappingId}
POST /api/v1/mappings/{mappingId}                    # partial update of properties
```

```json
{
  "properties": {
    "fullName": { "expression": "user.firstName + \" \" + user.lastName", "pushStatus": "PUSH" }
  }
}
```

`[spec]` `ProfileMapping`, `ProfileMappingProperty`. Entitlement-managed app
integrations map attributes through discovery; admins can't edit their mappings.
`[docs]` For call budgeting and pagination, use the `okta-api` skill.

## 11. Worked mappings

From Okta's docs unless marked composed.

| Intent                                 | Direction  | Expression                                                                                                                                                               |
| -------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full name with optional middle initial | App → Okta | `firstName + " " + (String.len(middleInitial) == 0 ? "" : (String.substring(middleInitial, 0, 1) + ". ")) + lastName`                                                    |
| Title prefix, falling back             | App → Okta | `(courtesyTitle != "" ? (courtesyTitle + " ") : honorificPrefix != "" ? (honorificPrefix + " ") : "") + firstName + " " + lastName`                                      |
| First initial + last name              | Okta → App | `String.substring(user.firstName, 0, 1) + user.lastName` (Okta's example uses the deprecated `substring(...)`)                                                           |
| `DOMAIN\user` from email               | Okta → App | `String.toUpperCase(String.substringBefore(String.substringAfter(user.email, "@"), ".")) + "\" + String.substringBefore(user.email, "@")`                                |
| Employee number with fallback          | Either     | `user.employeeNumber != "" AND user.employeeNumber != null ? user.employeeNumber : user.nonEmployeeNumber`                                                               |
| Workday id when present                | App → Okta | `hasWorkdayUser() ? findWorkdayUser().employeeID : null`                                                                                                                 |
| Country name from Alpha-2              | App → Okta | `Iso3166Convert.toName(appuser.countryCode)` (composed)                                                                                                                  |
| Department code → label, enum-safe     | Okta → App | `String.stringSwitch(user.departmentCode, "Other", "ENG", "Engineering", "FIN", "Finance")` (composed — note substring matching: a code `ENGX` also maps to Engineering) |
| Boolean flag for a rule                | App → Okta | `Time.fromIso8601ToWindows(appuser.whenCreated) >= Time.fromIso8601ToWindows("2022-01-01T00:00:00.000Z") ? true : false`                                                 |

## 12. Open questions

`[undocumented]` as of 2026-10-05:

- Whether a `null` result clears the target (outside SAML IdP → Okta).
- Maximum mapping expression length.
- Whether credentials can be mapped (only that `password` and `credentials` are
  reserved attribute names is documented).
- Case-insensitivity of `appuser` / `appUser`.

## Sources

- Mapping expressions — https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-attribute-mappings-expressions.htm
- About attribute mappings — https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-attribute-mappings.htm
- Selective profile push — https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-selective-profile-push.htm
- Map attributes (provisioning) — https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-map-attributes-provisioning.htm
- Attribute sourcing — https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-attribute-sourcing.htm
- Username expressions — https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-expressions.htm
- AD field mappings — https://help.okta.com/oie/en-us/content/topics/directory/directory_ad_field_mappings.htm
- Workday provisioning — https://help.okta.com/oie/en-us/content/topics/provisioning/workday/workday-provisioning.htm
- IdP mappings — https://help.okta.com/oie/en-us/content/topics/security/idp-config-ud-mappings.htm
- Smart Card IdP expressions — https://help.okta.com/en-us/content/topics/security/idp-smart-card-expre-lang.htm
- IdP null handling (KB) — https://support.okta.com/help/s/article/user-attribute-value-is-not-cleared-when-idp-sends-null-or-empty-value-for-attribute
