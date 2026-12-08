# Group rules

Writing, reading, and debugging the expression in a group rule's condition. The
rule's **lifecycle and blast radius** (activate / deactivate / delete,
`removeUsers`, who a rule holds up) belong to the `okta-api` skill —
`okta-api/references/groups-and-rules.md`. This file is the condition language.

## Contents

1. The object and the hard limits
2. What a rule condition may contain
3. Testing membership: `isMemberOf*` and `user.getGroups`
4. Testing status, null, and dates
5. When rules evaluate, and for whom
6. Design rules that keep a rule correct
7. Worked conditions
8. Open questions the docs do not settle

---

## 1. The object and the hard limits

```json
{
  "type": "group_rule",
  "name": "Engineering group rule",
  "conditions": {
    "people": { "users": { "exclude": ["00uFAKE…"] }, "groups": { "exclude": [] } },
    "expression": { "value": "user.role==\"Engineer\"", "type": "urn:okta:expression:1.0" }
  },
  "actions": { "assignUserToGroups": { "groupIds": ["00gFAKE…"] } }
}
```

`[spec]` `GroupRule` (management OpenAPI 2026.09.1):

- `expression.type` — "Only valid value is '`urn:okta:expression:1.0`'."
- `expression.value` — "Okta expression that would result in a Boolean value".
- `name` — 1–50 characters.
- `conditions.people.groups.exclude` — "Currently not supported". Exclusion is by
  user id only.
- Rules are created `INACTIVE`. Only inactive rules can be edited, and "You
  currently can't update the `actions` section" — changing targets means a new rule.
- Status enum `ACTIVE`, `INACTIVE`, `INVALID`; move between the first two with
  `/lifecycle/activate|deactivate`, never by writing `status`.

`[docs]` help _usgp-about-group-rules_, _usgp-create-group-rules_:

- At most **2000 rules** per org; at most **100 target groups** and **100
  excluded users** per rule.
- Rules can't assign users to admin groups, and a rule's target group can't be
  granted admin privileges.
- Only super admins and org admins can edit rules.
- "If you make an error while creating a group rule, the group rule is considered
  invalid and can't be in an Active state."

`[kb]` support.okta.com _okta-group-rule-limitations-and-restrictions_: rules are
org-wide (not realm-scoped); custom user-type attributes are not supported —
validation runs against the default user type only.

## 2. What a rule condition may contain

The condition is Classic EL, **even in an Identity Engine org**, and **must
evaluate to Boolean**. `[docs]`

| Allowed                                                                    | Source                                                                                                                             |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `user.<attr>` — Okta user profile attributes                               | `[docs]`                                                                                                                           |
| `user.getInternalProperty("status")` / `("id")`                            | `[docs]`                                                                                                                           |
| `String.*`                                                                 | `[docs]` "only allow `String`, `Arrays`, and `user` expressions"                                                                   |
| Group membership: `isMemberOf*`, `user.getGroups`                          | `[docs]` help ("rules … from one or more groups"); EL (`user.getGroups` "expanded to all features that allow Expression Language") |
| `AND`, `OR`, `!`, `==`, `!=`, `<`, `>`, `<=`, `>=`, `matches` (deprecated) | `[docs]`                                                                                                                           |

| Not allowed                                                                                | Source                                                                                                  |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `Convert.*` — even `Convert.toInt("2018") == user.yearJoined` with an integer `yearJoined` | `[docs]`, `[kb]`                                                                                        |
| `Time.*`                                                                                   | `[docs]`, `[kb]`                                                                                        |
| App attributes (`appuser.*`, `$app.*`), `app.*`, `session.*`, `access.*`                   | `[docs]` help: "Only group and user attributes are supported. Application attributes aren't supported." |
| `=` (assignment)                                                                           | `[docs]`                                                                                                |
| `user.status` (the OIE top-level property)                                                 | `[docs]` OIE reference: "You can't use the `user.status` expression directly with group rules."         |

**`Arrays.*` is a documented contradiction.** Quote both when it matters:

> "Group rule conditions only allow `String`, `Arrays`, and `user` expressions." …
> allowed: `Arrays.contains(user.favoriteColors, "blue")`
> — EL reference, _Expressions in group rules_

> "The following functions aren't supported in these conditions: Conversion, Array,
> Time" — EL reference, _Conditional expressions_ (which names group rules as a
> primary use)

The support article bans only `Convert` and `Time`. Okta's newer, more specific
section shows an `Arrays.contains` rule. A rule needing an array test should be
saved and previewed against a test user before anyone relies on it, and an answer
about it should cite both passages rather than pick one.

**Basic vs advanced.** The basic-condition UI accepts **string attributes only**;
anything else (booleans, integers, arrays, groups) needs "Use Okta Expression
Language (advanced)". Attributes from Workday, AD, or another source must be
**mapped onto the Okta user profile first** — a rule cannot see them where they
are. `[docs]`

## 3. Testing membership

```
isMemberOfGroup("00g…")                    # by id — exactly one group
isMemberOfAnyGroup("00g…", "00g…")         # by id, varargs
isMemberOfGroupName("Engineering")         # by name — EVERY source
isMemberOfGroupNameStartsWith("eng-")
isMemberOfGroupNameContains("contractor")
isMemberOfGroupNameRegex("^eng-.*$")
```

- **Name functions match across every group source.** `isMemberOfGroupName("sales")`
  matches an Okta group, a Workday group, and a Salesforce group of that name.
  `[docs]` This is the most common cause of a rule that over-matches; pin the group
  with `isMemberOfGroup("<id>")`, or use `user.getGroups` with `group.source.id`.
- **Ids are stable; names are not.** A renamed group silently changes what a name
  function matches. Prefer ids in rules that grant access.
- **`user.getGroups` defaults to `STARTS_WITH`.** As a rule condition:
  `Arrays.size(user.getGroups({'group.profile.name': 'Sales', 'operator': 'EXACT'})) > 0`
  — but that leans on `Arrays.*` (the contradiction above). The `isMemberOf*` forms
  avoid the question.
- **Case sensitivity of name matching is `[undocumented]`.**

### Cascading rules

`[docs]` help _usgp-group-rules-best_: "Eliminate cascading rules. Cascading rules
cause performance issues because they refer to a group that is populated by another
rule." Okta's fix — instead of

```
Rule 1: user.city == "San Francisco"                → California
Rule 2: isMemberOfGroupName("California")           → West Coast
```

write one rule, `user.city == "San Francisco"`, targeting **both** California and
West Coast. Before writing an `isMemberOf*` condition, check whether the referenced
group is itself rule-populated; if so, fold its condition in.

## 4. Testing status, null, and dates

**Status.** `user.getInternalProperty("status") == "ACTIVE"`. Values: `STAGED`,
`PROVISIONED`, `ACTIVE`, `RECOVERY`, `PASSWORD_EXPIRED`, `LOCKED_OUT`,
`SUSPENDED` — "`DEPROVISIONED` isn't supported for this function." `[docs]`
(Getting this wrong is not hypothetical: an evaluator that read `user.status` from
the profile answered no-match for every user in the org — see `docs/adr/0001-rule-assessment-certainty.md`.)

**Null vs empty.** Never-populated is `null`; populated-then-cleared is `""`.
`user.costCenter != null AND user.costCenter != ""` before any string test on an
attribute that can be either. `[docs]`

**Dates.** `Time.*` is banned, so compute the comparison in a **profile mapping**
and test the result — Okta's documented workaround `[docs]`:

1. Add a Boolean attribute to the Okta user profile, e.g. `createdAfterCutoff`.
2. Map it from the source app:
   `Time.fromIso8601ToWindows(appuser.whenCreated) >= Time.fromIso8601ToWindows("2022-01-01T00:00:00.000Z") ? true : false`
3. Rule condition: `user.createdAfterCutoff == true`.

The same pattern answers any condition that needs a banned function (`Convert`,
`Time`, app attributes, manager lookups): **derive it into a profile attribute
with a mapping, then test that attribute.** It costs a schema attribute and moves
the logic to where it is allowed. Mind the timing: the mapping re-evaluates only
when the source profile changes, not when the clock passes the cutoff.

## 5. When rules evaluate, and for whom

`[docs]` help _usgp-create-group-rules_, _usgp-group-rules-best_:

- An activated rule "is applied to your entire org" and "enforced immediately after
  [it is] activated". It then runs on a user "as their profile gets updated through
  import, direct updating, or other changes" — and on group-membership and
  lifecycle changes.
- A user whose attribute stops matching is removed from the target group
  automatically.
- **Manual removal of a rule-managed user adds them to the rule's exception list**
  ("Except the following users"). A user who drops out because an attribute changed
  is not added to it. `[kb]`
- Membership counts for rule-populated groups update only when processing finishes
  (and counts refresh "every two hours").
- Rule-driven drops in app membership **do not trigger import safeguards**.

**Which users a rule evaluates is a documented contradiction:**

> "The rule doesn't move users who are in the Pending or Inactive states." … "If a
> user status is specified, only users of that user status is included in the target
> group. If user status isn't specified, only active users are included in the
> target group." — help _usgp-create-group-rules_

> Rules apply to users who are Locked Out, Staged, Suspended, Password Reset, and
> Pending User Action, and not to Deactivated or Deleted users. — `[kb]`
> _okta-group-rule-limitations-and-restrictions_ (paraphrased)

To make the population explicit rather than inherited, put a status test in the
condition.

## 6. Design rules that keep a rule correct

1. **Ids over names** for every group reference in a rule that grants access.
2. **Parenthesise every mixed `AND`/`OR`** — Okta documents no precedence.
3. **Normalise case explicitly** when the attribute's casing is not controlled:
   `String.toLowerCase(user.department) == "sales"`.
4. **Guard null and empty** before string functions on optional attributes.
5. **No cascades** — a rule should not depend on a group another rule fills.
6. **Prefer `String.stringContains` / `String.startsWith` over `matches`** —
   `matches` is deprecated. When a pattern truly needs a regex, `matches` remains
   the documented route.
7. **Use the documented operator spellings** (`AND`, `OR`). `&&` / `||` are accepted
   in practice but not documented for Classic EL.
8. **Preview before activating.** The create page has a Preview field: pick a test
   user and read the result before saving. Activation is immediate and org-wide.
9. **Stay inside 100 targets and 50-character names** when consolidating rules —
   the union of targets must fit.

## 7. Worked conditions

All from Okta's docs unless marked otherwise.

| Intent                                    | Condition                                                                           |
| ----------------------------------------- | ----------------------------------------------------------------------------------- |
| Department contains "Sales"               | `String.stringContains(user.department, "Sales")`                                   |
| City equals                               | `user.city == "San Francisco"`                                                      |
| Numeric threshold                         | `user.salary >= 1000000`                                                            |
| Boolean attribute false                   | `!user.isContractor`                                                                |
| Compound                                  | `user.salary > 1000000 AND !user.isContractor`                                      |
| Department pattern (deprecated `matches`) | `user.department matches "California-[a-zA-Z]+-Sales"`                              |
| Case-insensitive regex                    | `user.title matches '(?i)engineer'`                                                 |
| Email domain                              | `String.stringContains(user.email, "@example.com")`                                 |
| Only active users                         | `user.getInternalProperty("status") == "ACTIVE"`                                    |
| Two attributes                            | `user.department == "Engineering" AND user.countryCode == "GB"`                     |
| Member of A but not B (composed)          | `isMemberOfGroup("00gA…") AND !isMemberOfGroup("00gB…")`                            |
| Employee, attribute populated (composed)  | `user.userType == "Employee" AND user.costCenter != null AND user.costCenter != ""` |

## 8. Open questions the docs do not settle

`[undocumented]` — no official statement found as of 2026-10-05. Test in the org
before asserting any of these:

- Maximum condition length (the spec has no `maxLength`).
- Whether deleting a referenced group, a target group, or a tested attribute moves a
  rule to `INVALID`. (The `okta-api` skill records that an `INVALID` rule cannot be
  updated or activated — only deleted.)
- Rule ordering or priority — the API has none.
- Whether app groups can be rule targets in general (help pages show AD groups as
  targets).
- Case sensitivity of `==` and of the name-matching functions.

## Sources

- Groups rule API (spec) — https://raw.githubusercontent.com/okta/okta-management-openapi-spec/master/dist/current/management-minimal.yaml (`GroupRule`)
- About group rules — https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-group-rules.htm
- Create group rules — https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-create-group-rules.htm
- Group rules best practices — https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-group-rules-best.htm
- Rule limitations (KB) — https://support.okta.com/help/s/article/okta-group-rule-limitations-and-restrictions
- EL reference: group rules — https://developer.okta.com/docs/reference/okta-expression-language/#expressions-in-group-rules
