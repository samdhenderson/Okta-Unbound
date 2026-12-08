# Recipes

End-to-end builds that cross surfaces. Each one names the surfaces, gives the
expressions in order, says how to verify, and lists the traps. Expressions marked
**composed** combine documented pieces in a way Okta's docs don't show verbatim —
run the named preview before shipping one.

| #   | Recipe                                                  | Surfaces                       |
| --- | ------------------------------------------------------- | ------------------------------ |
| 1   | Group membership from a value a rule can't compute      | mapping → rule                 |
| 2   | Department groups for a whole org                       | rules                          |
| 3   | An app username with a fallback chain                   | username format / mapping      |
| 4   | Manager details into a downstream app                   | mapping (App → Okta → App)     |
| 5   | A role claim derived from groups                        | custom AS claim                |
| 6   | Per-client group allowlists in one authorization server | custom AS claim + app profile  |
| 7   | The same claim on legacy and new app claims             | SAML legacy + federated claims |
| 8   | Tiered risk and device sign-in policy                   | app sign-in policy rules       |
| 9   | Phishing-resistant-first enrollment                     | account management policy      |
| 10  | Route sign-in to an IdP by email domain                 | IdP routing                    |

---

## 1. Group membership from a value a rule can't compute

**Goal:** put users in a group based on something a rule condition bans — a date,
a number held as a string, an app attribute, a manager lookup.

1. **Profile Editor → Okta user → add a Boolean attribute**, e.g. `hiredBefore2022`.
2. **App → Okta mapping** (the source app, e.g. Workday or AD), on that attribute:
   ```
   Time.fromIso8601ToWindows(appuser.whenCreated) < Time.fromIso8601ToWindows("2022-01-01T00:00:00.000Z") ? true : false
   ```
   (Okta's documented workaround uses `>=`; flip it for "before".)
3. **Group rule:** `user.hiredBefore2022 == true` → target group.

Verify: mapping Preview on two users either side of the cutoff → green, expected
values; rule Preview on the same users; then activate.

Traps:

- The mapping re-evaluates when the **source profile changes**, not when time
  passes. "Hired before a fixed date" is stable; "hired more than 90 days ago" is
  not expressible this way — it would go stale.
- The source attribute must actually be mapped into the Okta profile for the rule
  to see the result (rules see `user.*` only).
- `Time.*` return strings; this comparison works because both sides are the same
  fixed-width Windows timestamp format.

## 2. Department groups for a whole org

**Goal:** one group per department, membership automatic.

A rule's targets are fixed at creation, and an expression can't choose its target
— so this is **one rule per department**, each:

```
user.department != null AND String.toLowerCase(user.department) == "finance"
```

Design decisions:

- Normalise case in the expression unless the source guarantees it; Okta doesn't
  document `==` case behaviour.
- If departments arrive with variants (`Finance`, `Finance & Accounting`), map a
  clean `departmentCode` attribute first (recipe 1's pattern, with
  `String.stringSwitch`) and key the rules on the code. Remember `stringSwitch`
  matches substrings and the first **key** wins — order specific keys first.
- Name each rule after its target — names are capped at 50 characters.
- Budget: 2000 rules per org; one rule can target up to 100 groups, so a "region"
  rule can fill several groups at once instead of chaining.
- Do **not** build a second tier ("all of EMEA") with `isMemberOfGroupName("Finance-EMEA")`
  — that's a cascading rule. Give the EMEA rule the underlying attribute condition,
  or add the EMEA group to the department rules' targets.

Verify: rule Preview on a user per department; after activation, the group's member
count (counts refresh on a delay).

## 3. An app username with a fallback chain

**Goal:** `first.last` from the profile, falling back to the email prefix when names
are missing, always lowercase.

Okta → App username (custom format or Profile Editor override), **composed**:

```
String.toLowerCase(
  (user.firstName != null AND user.firstName != "" AND user.lastName != null AND user.lastName != "")
    ? String.removeSpaces(user.firstName) + "." + String.removeSpaces(user.lastName)
    : String.substringBefore(user.email, "@")
)
```

To keep it current after a name change: Override with mapping + **Apply mapping on
user create and update**.

Verify: mapping Preview on a user with full names, one with a blank last name
(cleared → `""`), one never populated (`null`).

Traps:

- Uniqueness is the app's problem — Okta doesn't de-duplicate generated usernames.
  Two Jane Smiths collide. If the app requires uniqueness, base the username on a
  unique attribute (`user.employeeNumber`, `user.login` prefix).
- "User sets username and password" on the Sign On page blocks username changes.
- `String.removeSpaces` removes spaces only — apostrophes and hyphens stay
  (`o'brien`).

## 4. Manager details into a downstream app

**Goal:** the app needs the manager's email; the relationship lives in AD.

Two options, choose by what masters the relationship:

- **AD manager functions** (AD sources the user):
  App → Okta mapping onto a `managerEmail` attribute:
  `getManagerUser("active_directory").email`.
  Then Okta → App: `user.managerEmail`.
- **Linked objects** (Okta holds a `manager` primary relationship):
  `user.getLinkedObject("manager").email`.

Why two hops rather than reading the manager directly in the Okta → App mapping:
"Mappings are applied when the Okta user profile is updated, and not when the
source profile is updated" — keep Okta → App expressions on Okta attributes.

Traps:

- `getManagerUser()` / `getManagerAppUser()` "doesn't trigger a user profile update
  after the manager is changed." The value refreshes on the user's next profile
  update. Plan a re-apply when managers change in bulk.
- Unsupported when the profile is sourced from several AD instances.
- `managerUpn` requires the manager in the same domain; `managerDn` doesn't.

## 5. A role claim derived from groups

**Goal:** an access-token claim `role` = `admin` if the user is in App-Admins, else
`user`.

Custom authorization server → Claims → Add claim: name `role`, token type Access
Token, value type Expression, include in scope `api.read` (or any scope). Value,
**composed** — the allowlist form, keyed by group id so renames and same-name groups
from other sources don't change the answer:

```
Arrays.size(getFilteredGroups({"00gFAKEadmins"}, "group.id", 1)) > 0 ? "admin" : "user"
```

Verify: **Token Preview** with an admin and a non-admin, the client, a grant type,
and the scope. If the claim is missing, check System Log
`app.oauth2.as.evaluate.claim`.

Traps:

- `isMemberOf*` functions in authorization-server claims are not documented
  either way; `getFilteredGroups` is the documented claims function.
- The claim is returned only when a scope in `conditions.scopes` is granted.
- Don't put authorisation decisions in an **ID token** claim — access tokens are for
  APIs.

## 6. Per-client group allowlists in one authorization server

**Goal:** several OIDC clients share a custom authorization server; each should
receive only its own groups.

1. On each client app, set its profile (Apps API, `profile` accepts any JSON):
   `{"groupallowlist": ["00gFAKE1", "00gFAKE2"], "maxLimit": 50}`.
2. One claim on the authorization server, `groups`, value:
   ```
   getFilteredGroups(app.profile.groupallowlist, "group.name", app.profile.maxLimit < 100 ? app.profile.maxLimit : 100)
   ```
   (both pieces are Okta's documented examples).

Verify: Token Preview per client.

Traps:

- `app.*` is OIDC-claim-only — this doesn't port to SAML.
- More matching groups than `limit` → error, except under Authorization Code
  (± PKCE).
- Group names are what the client gets; if names are not unique across sources,
  emit ids (`"group.id"`) or a prefixed form via `group_expression`.

## 7. The same claim on legacy and new app claims

**Goal:** an app's SAML assertion carries `department`; the org is moving to the new
claims UI.

| Configuration                        | Expression                |
| ------------------------------------ | ------------------------- |
| Legacy attribute statement (Classic) | `user.department`         |
| New claim (OIE)                      | `user.profile.department` |

Steps: add the new claim; test a sign-in; then delete the legacy statement. Legacy
and new claims "coexist and are additive", and nothing migrates automatically —
leaving both is how an assertion ends up carrying the attribute twice or from
two different expressions.

Traps:

- Copy-pasting Classic syntax into the new UI fails: `user.firstName`,
  `String.toLowerCase(...)`, `AND` are all Classic forms. The OIE forms are
  `user.profile.firstName`, `….toLowerCase()`, `&&`.
- New-claims SAML expressions that evaluate empty are **omitted**; if all are empty,
  some SPs reject the empty AttributeStatement.

## 8. Tiered risk and device sign-in policy

**Goal:** for one app — block high risk; require phishing-resistant MFA for admins
off managed devices; allow everyone else with standard MFA.

Rules evaluate by priority, first match wins. Express each tier as its own rule
(OIE EL in "AND The following custom expression is true"):

| Priority | Rule                   | Custom expression                                                                                                                    | Action                                  |
| -------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| 0        | High risk              | `security.risk.level == 'HIGH'`                                                                                                      | Deny                                    |
| 1        | Admins, managed device | `user.isMemberOf({'group.id': {'00gFAKEadmins'}}) && device.profile.registered == true && device.profile.managed == true` (composed) | Allow, MFA                              |
| 2        | Admins, anything else  | `user.isMemberOf({'group.id': {'00gFAKEadmins'}})` (composed)                                                                        | Allow, phishing-resistant authenticator |
| 99       | Catch-all (default)    | —                                                                                                                                    | Allow, MFA                              |

Verify: a test sign-in per tier; the System Log `policy.evaluate_sign_on` event
"identifies the policy rule evaluated during an authentication flow".

Traps:

- Writing tier 2 as "not managed" (`device.profile.managed != true`) inverts Okta's
  guidance to include `device.profile.registered == true` with device conditions;
  let priority order express "everything else" instead.
- Device attributes need FastPass / Okta Verify; a browser without it never matches
  tier 1.
- `user.isMemberOf` by name defaults to `STARTS_WITH` — use ids or
  `'operator': 'EXACT'`.
- Parenthesise any `&&`/`||` mix — Okta documents no precedence.
- Group membership could also go in the rule's native `people.groups` condition; the
  expression is only needed when combining it with device or risk logic in one
  condition.

## 9. Phishing-resistant-first enrollment

**Goal:** a user's first authenticator enrollment must be phishing-resistant.

Okta account management policy → rule → custom expression (from Okta's help):

```
accessRequest.operation == 'enroll' && (accessRequest.authenticator.key == 'okta_verify' || accessRequest.authenticator.key == 'webauthn' || accessRequest.authenticator.key == 'smart_card_idp' || accessRequest.authenticator.key == 'yubikey_token')
```

Traps:

- With Flexible Okta Verify enabled (EA), `'okta_verify'` "is no longer accepted" —
  use `okta_verify_fastpass` (and `_push` / `_totp` as policy demands).
- Okta's API guide prints a variant `A || B && (…)` that doesn't mean the same
  thing as the help-centre's version. Parentheses are the fix.
- If password-expiry recovery is enabled, its rule expression
  (`accessRequest.operation == 'recover' && accessRequest.metadata.type == 'expiry'`)
  must be preserved.

## 10. Route sign-in to an IdP by email domain

**Goal:** `@contoso.example` users go to the Contoso IdP, `@fabrikam.example` users to
Fabrikam, everyone else to Okta.

IdP routing rule, `idpSelectionType: DYNAMIC`:

```yaml
matchCriteria:
  - providerExpression: login.identifier.substringAfter('@')
    propertyName: name
```

Name each IdP exactly after its domain (`contoso.example`). The expression returns
a **string**, matched against the IdP's `name`.

Traps:

- `login.identifier` is Early Access — the org needs the feature.
- With `DYNAMIC`, `providers` must be empty.
- Copy the balanced `substringAfter('@')`, not the unbalanced `'@))` printed in the
  help text.
- Case: the identifier is whatever the user typed. If the IdP names are lowercase,
  lowercase the expression: `login.identifier.substringAfter('@').toLowerCase()`
  (composed).
- For a fixed list of domains without EL, a user-identifier condition ("Domain list
  on login") + a specific IdP is simpler — and its `matchType: EXPRESSION` is regex,
  not EL.
