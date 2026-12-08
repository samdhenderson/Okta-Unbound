# Function catalog

Every function the Classic EL reference names, with its signature, return type,
Okta's own example, and the surfaces it is allowed on. The last section maps each
family to its OIE EL method form. Source for every row, unless another is cited:
https://developer.okta.com/docs/reference/okta-expression-language/ (`[docs]`).

## Contents

1. Availability matrix — check this first
2. String
3. Arrays
4. Conversion (`Convert`, `Iso3166Convert`)
5. Time
6. Group functions
7. User-graph functions (linked object, manager / assistant, directory / Workday)
8. Classic → OIE EL equivalents
9. Functions that are not documented

---

## 1. Availability matrix — check this first

Okta publishes no single matrix. This one is assembled from the per-surface
statements, each cited. **✗** = Okta states it is not allowed. **✓** = Okta states
or demonstrates it on that surface. **conflict** = official sources disagree.
**—** = no statement either way: `[undocumented]`, test before relying on it.

| Family                                | Group rule                                                    | Profile mapping                          | SAML statement (legacy)         | Custom AS claim                        | OIE policy / federated claim   |
| ------------------------------------- | ------------------------------------------------------------- | ---------------------------------------- | ------------------------------- | -------------------------------------- | ------------------------------ |
| `String.*`                            | ✓                                                             | ✓                                        | ✓ ("namely string" works there) | ✓                                      | use the OIE method form (§8)   |
| `Arrays.*`                            | **conflict** ¹                                                | ✓                                        | —                               | ✓ (`Arrays.toCsvString(access.scope)`) | OIE method form                |
| `Convert.*`                           | ✗                                                             | ✓                                        | —                               | —                                      | OIE method form                |
| `Iso3166Convert.*`                    | — (falls under Conversion ✗ ²)                                | ✓                                        | —                               | —                                      | `parseCountryCode()`           |
| `Time.*`                              | ✗ (workaround: compute in a mapping)                          | ✓                                        | —                               | —                                      | OIE `DateTime` / parse methods |
| `isMemberOf*`                         | ✓ (rules "from one or more groups")                           | —                                        | —                               | —                                      | `user.isMemberOf({...})`       |
| `user.getGroups`                      | ✓ ("expanded to all features that allow Expression Language") | ✓ (same statement)                       | ✓ (same statement)              | ✓                                      | ✓                              |
| `getFilteredGroups`                   | —                                                             | —                                        | —                               | ✓                                      | —                              |
| `Groups.contains/startsWith/endsWith` | —                                                             | ✗ ("can't use … with property mappings") | —                               | ✓ (groups claim only)                  | —                              |
| `user.getLinkedObject`                | —                                                             | ✓                                        | —                               | —                                      | ✓ (in OIE reference)           |
| Manager / assistant                   | —                                                             | ✓                                        | —                               | —                                      | not in OIE reference           |
| `hasDirectoryUser` etc.               | —                                                             | ✓                                        | —                               | —                                      | not in OIE reference           |

¹ The Classic reference allows it in "Expressions in group rules" (`Arrays.contains(user.favoriteColors, "blue")`) and forbids it in "Conditional expressions" ("aren't supported in these conditions: Conversion, Array, Time"). Present both; see `group-rules.md`.
² `Iso3166Convert` is documented under the "Conversion functions" heading; group rules ban "Conversion". Okta does not name `Iso3166Convert` specifically.

`[docs]` help _usgp-attribute-mappings-expressions_: "All functions work in UD
mappings. While some functions (namely string) work in other areas of the product
(SAML 2.0 Template attributes and custom username formats for example), not all
do." The `Groups.*` exclusion above is the documented exception.

## 2. String

| Function                 | Signature → return                                                     | Example → output                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `String.append`          | (String str, String suffix) → String                                   | `String.append("This is", " a test")` → `This is a test`                                                                 |
| `String.join`            | (String separator, String... strings) → String                         | `String.join(",", "This", "is", "a", "test")` → `This,is,a,test`                                                         |
| `String.len`             | (String input) → Integer                                               | `String.len("This")` → `4`                                                                                               |
| `String.removeSpaces`    | (String input) → String                                                | `String.removeSpaces("This is a test")` → `Thisisatest`                                                                  |
| `String.replace`         | (String input, String match, String replacement) → String              | `String.replace("This is a test", "is", "at")` → `That at a test`                                                        |
| `String.replaceFirst`    | (String input, String match, String replacement) → String              | `String.replaceFirst("This is a test", "is", "at")` → `That is a test`                                                   |
| `String.startsWith`      | (String input, String starts) → Boolean                                | `String.startsWith("Kiss", "K")` → `true`                                                                                |
| `String.stringContains`  | (String input, String searchString) → Boolean                          | `String.stringContains("This is a test", "test")` → `true`                                                               |
| `String.stringSwitch`    | (String input, String defaultString, String... keyValuePairs) → String | `String.stringSwitch("First match wins", "default", "absent", "value1", "wins", "value2", "match", "value3")` → `value2` |
| `String.substring`       | (String input, int startIndex, int endIndex) → String                  | `String.substring("This is a test", 2, 9)` → `is is a`                                                                   |
| `String.substringAfter`  | (String input, String searchString) → String                           | `String.substringAfter("abc@okta.com", "@")` → `okta.com`                                                                |
| `String.substringBefore` | (String input, String searchString) → String                           | `String.substringBefore("abc@okta.com", "@")` → `abc`                                                                    |
| `String.toUpperCase`     | (String input) → String                                                | `String.toUpperCase("This")` → `THIS`                                                                                    |
| `String.toLowerCase`     | (String input) → String                                                | `String.toLowerCase("ThiS")` → `this`                                                                                    |

Semantics worth knowing:

- `String.replace` replaces **every** occurrence, including inside words (`This` →
  `That`). `[docs]`
- `String.stringSwitch` keys match as **substrings** (`"ring"` matches
  `"Substrings count"`), and when several keys match, the **first key in argument
  order** wins — not the first match position in the input. `[docs]`
- `String.substring` is 0-based, end-exclusive. `[docs]`
- `String.replace` / `replaceFirst` match arguments: the Classic page shows only
  literal matches. Whether `match` is a regex is not stated. (The repo's evaluator
  treats `replaceFirst`'s target as a regex — `[verified: src/shared/ruleEvaluator.ts → SUPPORTED_FUNCTIONS doc comment]` —
  an implementation choice, not an Okta statement.)

**Deprecated un-prefixed forms** — `toUpperCase(s)`, `toLowerCase(s)`,
`substringBefore(s, t)`, `substringAfter(s, t)`, `substring(s, i, j)`. Every row of
Okta's "Popular expressions" table and the built-in username templates
(`${fn:substringBefore(source.email, "@")}`) still use them. Read them; write the
`String.` form.

## 3. Arrays

Okta lists no parameter types for this family. `[docs]`

| Function                         | Return     | Example → output                                                                       |
| -------------------------------- | ---------- | -------------------------------------------------------------------------------------- |
| `Arrays.add(array, value)`       | Array      | `Arrays.add(user.arrayAttribute, 40)` → `{10, 20, 30, 40}`                             |
| `Arrays.remove(array, value)`    | Array      | `Arrays.remove(user.arrayAttribute, 20)` → `{10, 30}`                                  |
| `Arrays.clear(array)`            | Array      | → `{ }`                                                                                |
| `Arrays.get(array, position)`    | (unlisted) | `Arrays.get({0, 1, 2}, 0)` → `0`                                                       |
| `Arrays.flatten(list of values)` | Array      | `Arrays.flatten(10, {20, 30}, 40)` → `{10, 20, 30, 40}`                                |
| `Arrays.contains(array, value)`  | Boolean    | `Arrays.contains({10, 20, 30}, 10)` → `true`                                           |
| `Arrays.size(array)`             | Integer    | `Arrays.size(NULL)` → `0`                                                              |
| `Arrays.isEmpty(array)`          | Boolean    | `Arrays.isEmpty(NULL)` → `true`                                                        |
| `Arrays.toCsvString(array)`      | String     | `Arrays.toCsvString({"This", "is", " a ", "test"})` → `This,is, a ,test` (no trimming) |

"You can use comma-separated values (CSV) as an input parameter for all `Arrays*`
functions. These values are converted into arrays." `[docs]`

## 4. Conversion

| Function                           | Return  | Example → output                                                         |
| ---------------------------------- | ------- | ------------------------------------------------------------------------ |
| `Convert.toInt(string)`            | Integer | `'1234'` → `1234`                                                        |
| `Convert.toInt(double)`            | Integer | `123.4` → `123`; `123.6` → `124` (rounds to nearest; mind integer range) |
| `Convert.toNum(string)`            | Double  | `'3.141'` → `3.141`                                                      |
| `Iso3166Convert.toAlpha2(string)`  | String  | `"IND"` → `IN`                                                           |
| `Iso3166Convert.toAlpha3(string)`  | String  | `"840"` → `USA`                                                          |
| `Iso3166Convert.toNumeric(string)` | String  | `"USA"` → `840`                                                          |
| `Iso3166Convert.toName(string)`    | String  | `"IN"` → `India`                                                         |

`Iso3166Convert.*` accept Alpha-2, Alpha-3, or numeric input and detect which.
Full country names are not listed as accepted input (the OIE `parseCountryCode()`
does accept them). `[docs]`

## 5. Time

All inputs are Strings and **all outputs are Strings**. Empty-string input "might
result in unexpected behavior". Format patterns are case-sensitive Joda patterns
(`MM` month / `mm` minute; `dd` day-of-month / `DD` day-of-year). `[docs]`

| Function                    | Signature                                          | Example → output                                                                                            |
| --------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `Time.now`                  | (String timeZoneId, String format) — both optional | `Time.now()` → `2015-07-31T17:18:37.979Z`; `Time.now("EST", "YYYY-MM-dd HH:mm:ss")` → `2015-07-31 13:36:48` |
| `Time.fromWindowsToIso8601` | (String time)                                      | `"130000000000000000"` → `2012-12-14T23:06:40.000Z`                                                         |
| `Time.fromUnixToIso8601`    | (String time)                                      | `"1491868800"` → `2017-04-11T00:00:00.000Z`                                                                 |
| `Time.fromStringToIso8601`  | (String time, String format)                       | `("2017-04-11", "yyyy-MM-dd")` → `2017-04-11T00:00:00.000Z`                                                 |
| `Time.fromIso8601ToWindows` | (String time)                                      | → `131363424000000000`                                                                                      |
| `Time.fromIso8601ToUnix`    | (String time)                                      | → `1491868800`                                                                                              |
| `Time.fromIso8601ToString`  | (String time, String format)                       | `("2017-04-11T00:00:00.000Z", "MM/dd/yyyy")` → `04/11/2017`                                                 |

Okta's compound examples:

```
# AD accountExpires → readable date, "" for never-expires
appuser.accountExpires != "9223372036854775807" ? Time.fromIso8601ToString(Time.fromWindowsToIso8601(appuser.accountExpires), "dd-MM-yyyy") : ""

# yyyy-MM-dd hire date → Unix
Time.fromIso8601ToUnix(user.hireDate + "T00:00:00.000Z")

# reformat yyyy-MM-dd → MM/dd/yyyy
Time.fromIso8601ToString(Time.fromStringToIso8601(user.hireDate, "yyyy-MM-dd"), "MM/dd/yyyy")
```

Time zones: IDs and aliases from the reference's time-zone appendix
(https://developer.okta.com/docs/reference/okta-expression-language/#appendix-time-zone-codes),
e.g. `EST`, `UTC`, `Etc/UTC`. Okta's own `Time.now` example uses `YYYY` (Joda
year-of-era) where `yyyy` would be conventional; Okta does not comment.

## 6. Group functions

| Function                                      | Return  | Parameters                                      | Example                                                                        |
| --------------------------------------------- | ------- | ----------------------------------------------- | ------------------------------------------------------------------------------ |
| `isMemberOfGroup`                             | Boolean | Group ID                                        | `isMemberOfGroup("00g…")`                                                      |
| `isMemberOfAnyGroup`                          | Boolean | Group IDs as **varargs** (not an array literal) | `isMemberOfAnyGroup("00g1", "00g2", "00g3")`                                   |
| `isMemberOfGroupName`                         | Boolean | String                                          | `isMemberOfGroupName("group1")`                                                |
| `isMemberOfGroupNameStartsWith`               | Boolean | String                                          | `isMemberOfGroupNameStartsWith("San Fr")`                                      |
| `isMemberOfGroupNameContains`                 | Boolean | String                                          | `isMemberOfGroupNameContains("admin")`                                         |
| `isMemberOfGroupNameRegex`                    | Boolean | Regular expression                              | `isMemberOfGroupNameRegex("/.*admin.*")` (Okta's example, leading `/` and all) |
| `user.getGroups`                              | Array   | Search-criteria maps                            | see below                                                                      |
| `getFilteredGroups`                           | Array   | allowlist, group_expression, limit              | `getFilteredGroups({"00gml2xHE3RYRx7cM0g3"}, "group.name", 40)`                |
| `Groups.contains` / `startsWith` / `endsWith` | Array   | (app type or app instance id, pattern, limit)   | `Groups.startsWith("OKTA", "IT", 10)`                                          |

**`isMemberOfGroupName` matches across every group source.** "If you have separate
groups called `sales` in Salesforce, Workday, and Okta, then
`isMemberOfGroupName("sales")` returns all three groups." Pin one with
`isMemberOfGroup("<id>")`. `[docs]` The same over-match applies to the `…StartsWith`,
`…Contains`, and `…Regex` variants by construction (they match on name).

**Group functions in app assignments don't re-fire.** "The profile attributes of the
app user aren't updated or reapplied when the user's group membership changes."
`[docs]`

### `user.getGroups(criteria, …)` `[docs]` EL #get-groups-for-users

- Keys: `group.id`, `group.source.id`, `group.type`, `group.profile.name`.
- `group.id`, `group.source.id`, `group.type`: exact match only.
- `group.profile.name`: operators `EXACT` and `STARTS_WITH`, given as a sibling
  `"operator"` key. **The default is `STARTS_WITH`**, so
  `user.getGroups({'group.profile.name': 'Sales'})` also returns `Sales Ops`.
  Write `'operator': 'EXACT'` whenever you mean one group.
- Several values for one key → OR. Several criteria maps → AND.
- Types seen in examples: `BUILT_IN`, `OKTA_GROUP`, `APP_GROUP`.
- `group.source.id` disambiguates same-named groups from different sources.
- Collection projection: Classic writes `.![name]`
  (`user.getGroups({"group.profile.name": "Everyone", "operator": "STARTS_WITH"}).![name]`);
  the OIE reference writes `.![profile.name]`. Both are in Okta's docs — use the
  form that matches the dialect of the surface.
- It uses **Profile** attribute statements, where the other group functions use
  **Group** attribute statements (relevant on SAML apps).
- Okta's examples write name values like `'West Coast.*'` while describing them as
  "starts with". Okta documents no regex semantics for this key; write a plain
  prefix.

### `getFilteredGroups(allowlist, group_expression, limit)` `[docs]` customize-tokens-static

- `allowlist`: EL evaluating to a string array of group **ids**, e.g.
  `{"00g…", "00g…"}` or `app.profile.groupallowlist`. Groups the user is not in are
  ignored.
- `group_expression`: a **string containing an EL expression** evaluated per group,
  over `group.id`, `group.status`, `group.name`, `group.description`,
  `group.objectClass`, `group.profile` (AD groups add `groupType`, `samAccountName`,
  `objectSid`, `groupScope`, `windowsDomainQualifiedName`, `dn`, `externalID`).
  Okta's example:
  `"(group.objectClass[0] == 'okta:windows_security_principal') ? 'AD: ' + group.profile.windowsDomainQualifiedName : 'Okta: ' + group.name"`
- `limit`: integer 1–100 inclusive, or EL evaluating to one
  (`app.profile.maxLimit < 100 ? app.profile.maxLimit : 100`). More matches than
  `limit` → "an error is returned". The Authorization Code and Authorization Code +
  PKCE flows may use any limit. All three parameters are non-nullable.

### `Groups.contains / startsWith / endsWith(app, pattern, limit)` `[docs]`

- **Group claims only** — "You can't use these functions with property mappings."
  Okta labels them legacy and recommends `user.getGroups` + projection.
- `app`: app type or instance id — `"OKTA"`, `"active_directory"`,
  `"0oa13c5hnZFqZsoS00g4"`. `pattern` matches the group `name` (not, e.g., a Google
  group's email). `limit` 1–100, same Authorization Code exception.
- They "return all groups that match the specified criteria without needing to have
  groups specified in the app", including app groups from AD and Workday.
  `[docs]` customize-tokens-dynamic
- Null-safe idiom: `Groups.startsWith("OKTA", "TEST", 100) ?: {}`.

## 7. User-graph functions

| Function                                                      | Returns                                        | Notes                                                    |
| ------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------- |
| `user.getLinkedObject("manager").lastName`                    | User (then any attribute)                      | Follows the named **primary** linked-object relationship |
| `getManagerUser("active_directory").firstName`                | Manager's Okta user attribute                  |                                                          |
| `getManagerAppUser("active_directory", "google").firstName`   | Manager's app-user attribute for the named app |                                                          |
| `getAssistantUser("active_directory").firstName`              | Assistant's Okta user attribute                |                                                          |
| `getAssistantAppUser("active_directory", "google").firstName` | Assistant's app-user attribute                 |                                                          |
| `hasDirectoryUser()`                                          | Boolean                                        | `true` only with **exactly one** AD assignment           |
| `findDirectoryUser()`                                         | AD app user, or `null` for zero / several      |                                                          |
| `hasWorkdayUser()`                                            | Boolean                                        | Multi-assignment behaviour not stated                    |
| `findWorkdayUser()`                                           | Workday app user, or `null` for zero / several |                                                          |

Manager / assistant constraints `[docs]`: the source argument's "only currently
supported value is `"active_directory"`"; calling `getManagerUser()` /
`getManagerAppUser()` "doesn't trigger a user profile update after the manager is
changed"; unsupported for profiles sourced from several AD instances, and for
attributes from several app instances.

Idioms `[docs]`:

```
hasWorkdayUser() ? findWorkdayUser().employeeID : null
hasDirectoryUser() ? findDirectoryUser().managerUpn : null
hasWorkdayUser() ? (findWorkdayUser().managerUserName + "@" + target_app.namingContext) : null
```

## 8. Classic → OIE EL equivalents

OIE EL calls methods on values. Source: OIE reference
(https://developer.okta.com/docs/reference/okta-expression-language-in-identity-engine/).

| Classic                                                               | OIE EL                                                                                    | Note                                                                                             |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `String.toUpperCase(s)` / `toLowerCase(s)`                            | `s.toUpperCase()` / `s.toLowerCase()`                                                     |                                                                                                  |
| `String.substring(s, i, j)`                                           | `s.substring(i, j)`; also `s.substring(i)`                                                | start inclusive, end exclusive                                                                   |
| `String.replace` / `replaceFirst`                                     | `s.replace(m, r)` / `s.replaceFirst(m, r)`                                                | `'hello'.replace('l','p')` → `heppo`                                                             |
| `String.len(s)`                                                       | `s.length()`                                                                              |                                                                                                  |
| `String.removeSpaces(s)`                                              | `s.removeSpaces()`                                                                        |                                                                                                  |
| `String.stringContains(s, t)`                                         | `s.contains(t)`                                                                           | `'This is a test'.contains('Test')` → `False`                                                    |
| `String.substringBefore` / `After`                                    | `s.substringBefore(t)` / `s.substringAfter(t)`                                            |                                                                                                  |
| `String.startsWith`, `stringSwitch`, `append`, `join`                 | **none documented**                                                                       |                                                                                                  |
| `Arrays.contains` / `size` / `isEmpty` / `add` / `remove` / `flatten` | `a.contains(x)` / `a.size()` / `a.isEmpty()` / `a.add(x)` / `a.remove(x)` / `a.flatten()` |                                                                                                  |
| `Arrays.get`, `clear`, `toCsvString`                                  | **none documented**                                                                       |                                                                                                  |
| `Convert.toInt(s)` / `toNum(s)`                                       | `s.toInteger()` / `s.toNumber()`                                                          | throws on non-numeric input; `'-2147483649'.toInteger()` → `2147483647`                          |
| `Iso3166Convert.toAlpha2(s)`                                          | `s.parseCountryCode().toAlpha2()`                                                         | also accepts full names                                                                          |
| `Time.now()`                                                          | `DateTime.now()` → ZonedDateTime                                                          | `.plusDays(n)`, `.minusHours(n)`, `.withinDays(n)`, `.toZone(id)`, `.toUnix()`, `.toString(fmt)` |
| `Time.fromUnixToIso8601(s)` etc.                                      | `s.parseUnixTime()`, `s.parseWindowsTime()`, `s.parseStringTime(fmt)`                     |                                                                                                  |
| `isMemberOfGroup*`                                                    | `user.isMemberOf({'group.id': {...}})`                                                    | same criteria grammar as `user.getGroups`                                                        |
| `user.getGroups(...)`                                                 | `user.getGroups(...)`                                                                     | projection `.![profile.name]`                                                                    |
| `user.getLinkedObject`                                                | `user.getLinkedObject`                                                                    | same                                                                                             |
| `getFilteredGroups`, `Groups.*`, manager/assistant, directory/Workday | **not in the OIE reference**                                                              |                                                                                                  |

Also OIE-only: `versionGreaterThan(v)` / `versionLessThan(v)` on
`device.profile.osVersion` and `device.provider.oktaVerify.version` — documented
only on those two attributes.

## 9. Functions that are not documented

Okta's pages do not list these. A function absent from the reference is not
available until a test in the org shows it is — do not write it into an
expression meant to ship:

- `String.endsWith`, `String.trim`, `String.indexOf`, any `String` regex function.
- `isMemberOfAnyGroupName` (the repo's evaluator implements it —
  `[verified: src/shared/ruleEvaluator.ts → GROUP_MEMBERSHIP_FUNCTIONS]`; Okta's
  reference does not list it).
- OIE: `startsWith`, `stringSwitch`, `append`, `join`, array index access other than
  the one OIG example (`user.findGroupAndGetOwners(...)[0]`).
