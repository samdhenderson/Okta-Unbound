# Identity Engine EL and policies

The OIE dialect — its grammar, context objects, and functions — and every policy
surface that accepts an expression. Source unless cited otherwise: the OIE
reference, https://developer.okta.com/docs/reference/okta-expression-language-in-identity-engine/
(`[docs]`), and the management OpenAPI spec v5.1.0 (`[spec]`).

## Contents

1. Which policies take an expression — and which don't
2. OIE grammar: how it differs from Classic
3. Context objects
4. Functions
5. App sign-in policy rules (`elCondition`)
6. Okta account management policy
7. IdP routing rules (dynamic IdP)
8. Password policy blocked words
9. Okta Identity Governance
10. Gotchas
11. Worked policy expressions
12. Open questions

---

## 1. Which policies take an expression — and which don't

Checked against every `*PolicyRuleConditions` schema in the spec:

| Policy                                                     | EL field                                         | Must return     | Notes                                                             |
| ---------------------------------------------------------- | ------------------------------------------------ | --------------- | ----------------------------------------------------------------- |
| App sign-in (authentication) policy rule — `ACCESS_POLICY` | `conditions.elCondition.condition`               | Boolean         | Console: "AND The following custom expression is true"            |
| Okta account management policy rule                        | same `elCondition` (it is an `ACCESS_POLICY`)    | Boolean         | Policy is read-only; its rules are editable                       |
| Office 365 app sign-on rules                               | same `elCondition`                               | Boolean         | Adds `request.userAgent`                                          |
| IdP routing rule — `IDP_DISCOVERY`                         | `actions.idp.matchCriteria[].providerExpression` | **String**      | With `idpSelectionType: DYNAMIC`; `login` context is Early Access |
| Password policy                                            | `settings.password.complexity.oelStatement`      | (blocks a word) | `LIMITED_GA`                                                      |
| Global session policy — `OKTA_SIGN_ON`                     | **none**                                         | —               | conditions: `authContext, identityProvider, network, people`      |
| Authenticator enrollment policy                            | **none**                                         | —               | conditions: `app, network, people`                                |
| Profile enrollment policy                                  | **none**                                         | —               | "Policy rule conditions aren't supported for this policy type."   |
| Device assurance policy                                    | **none**                                         | —               | device posture reaches policy through `device.*` in `elCondition` |
| Authorization server policy rule                           | **none**                                         | —               | conditions: `grantTypes, people, scopes`                          |

**Not EL, despite the name:** an IdP routing rule's user identifier condition with
`matchType: EXPRESSION` is a **regex** — "For regex, use `EXPRESSION`." `[spec]`
`conditions.userIdentifier.patterns[]`. The console calls it "Regex on login".

When a user asks for an expression on a policy that has no EL field (e.g. "an
expression in the global session policy"), say the field doesn't exist and offer
the policy's native conditions — or move the logic to an app sign-in policy rule.

## 2. OIE grammar: how it differs from Classic

|                                       | Classic EL                           | OIE EL                                                                                                 |
| ------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| User attribute                        | `user.department`                    | `user.profile.department`                                                                              |
| Top-level user properties             | `user.getInternalProperty("status")` | `user.id`, `user.status`, `user.created`, `user.lastUpdated`, `user.passwordChanged`, `user.lastLogin` |
| Function style                        | `String.toLowerCase(s)`              | `s.toLowerCase()`                                                                                      |
| Logical operators                     | `AND`, `OR`, `!`                     | `&&`, `\|\|`, `!`                                                                                      |
| Membership                            | `isMemberOfGroup*`                   | `user.isMemberOf({...})`                                                                               |
| Elvis `?:`, `matches`, `[i]` indexing | documented                           | not documented                                                                                         |

Same in both: `==`, `!=`, `<`, `>`, `<=`, `>=`, ternary `c ? a : b`, string
concatenation with `+`, `{…}` array literals, conditions must return Boolean, no
assignment. OIE adds: "User properties referenced in an expression must exist."

Unsupported SpEL features (OIE): decrement, increment, `instanceof`, `between`,
assignment, bean / constructor / function / type / variable references, qualified
identifiers.

**`AND` / `OR` in OIE is a documented inconsistency.** The OIE reference lists only
`&&` / `||`. OIG entitlement-policy help says "AND or && … OR or ||", and the
Office 365 page and the `oelStatement` example use `OR` / `AND`. Write `&&` / `||`
— the reference's form — in OIE expressions.

## 3. Context objects

### `user`

- `user.profile.<attr>` — profile attributes, including custom.
- `user.id`, `user.status`, `user.created`, `user.lastUpdated`,
  `user.passwordChanged`, `user.lastLogin`.
- `user.status` can't be used in group rules (those are Classic — use
  `user.getInternalProperty("status")`).
- In custom token claims only `user.id`, `user.status`, `user.profile.*`,
  `user.displayName`, `user.locale`, `user.username`, `user.fullName`,
  `user.realmId` are supported.

### `security` — app sign-in policy rules

| Expression            | Type                     | Values                                                                                                                               |
| --------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `security.risk.level` | String                   | `'LOW'`, `'MEDIUM'`, `'HIGH'`                                                                                                        |
| `security.behaviors`  | Array of behaviour names | defaults `'New IP'`, `'New Device'`, `'New Location'`, `'New Velocity'`, `'New ASN'`, plus custom behaviours from Behavior Detection |

`security.behaviors.contains('New IP') && security.behaviors.contains('New Device')`

### `device`

Core (from the OIE reference):

| Expression                                                                                                                       | Type / values                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `device.profile.registered`                                                                                                      | Boolean                                                                                               |
| `device.profile.managed`                                                                                                         | Boolean — needs Device Trust or `DEVICE_CONDITION_IDX_ADVANCED`                                       |
| `device.profile.platform`                                                                                                        | `IOS`, `ANDROID`, `WINDOWS`, `MACOS`, `MOBILE_OTHER`, `DESKTOP_OTHER`, `CHROMEOS` (help adds `LINUX`) |
| `device.profile.osVersion`                                                                                                       | String — compare with `.versionGreaterThan('14.2.1')` / `.versionLessThan(...)`                       |
| `device.profile.diskEncryptionType`                                                                                              | `NONE`, `FULL`, `USER`, `ALL_INTERNAL_VOLUMES`, `SYSTEM_VOLUME`                                       |
| `device.profile.secureHardwarePresent`                                                                                           | Boolean (TPM / Secure Enclave)                                                                        |
| `device.profile.integrityJailbreak` / `…Debug` / `…Emulator` / `…Hook` / `…Repackage`                                            | Boolean                                                                                               |
| `device.profile.manufacturer`, `.model`, `.displayName`, `.serialNumber`, `.udid`, `.sid`, `.imei`, `.meid`, `.tpmPublicKeyHash` | String (availability varies)                                                                          |
| `device.assurance.screenLockType`                                                                                                | `NONE`, `PASSCODE`, `BIOMETRIC`                                                                       |
| `device.caller.binaryIdentifier`, `.bindingType` (`LOOPBACK`, `APPLE_SSO_EXTENSION`), `.validationStatus` (`SUCCESS`)            | String                                                                                                |
| `device.id`                                                                                                                      | String — only after FastPass on an enrolled device                                                    |
| `device.provider.oktaVerify.version`                                                                                             | String — use `versionGreaterThan` / `versionLessThan` or `==`                                         |
| `device.provider.deviceAccess.joined`                                                                                            | Boolean                                                                                               |
| `device.provider.<vendor>.<signal>`                                                                                              | EDR signals — see below                                                                               |

EDR signals `[docs]` help _edr-integration-available-signals_:

- CrowdStrike `zta`: `overall`, `os` (Integer, higher = more trusted, e.g.
  `device.provider.zta.overall >= 60`), `sensorConfig`, `csSerialNumber`, `cid`,
  `csPlatform`, `aid`, `expirationDateTime` / `issuedDateTime`
  (`device.provider.zta.expirationDateTime.parseUnixTime() > DateTime.now()`).
- Windows Security Center `wsc`: `antiVirus`, `fireWall`, `autoUpdateSettings`,
  `internetSettings`, `userAccountControl`, `securityCenterService` (values
  `GOOD`, `NOT_MONITORED`, `POOR`, `SNOOZE`, `UNKNOWN` given for `antiVirus`).
- Android Device Trust `azt`: `playProtectVerdict`, `deviceIntegrityLevel` (list —
  `.contains('MEETS_STRONG_INTEGRITY')`), `screenLockComplexity`,
  `usbDebuggingDisabled`, `networkProxyDisabled`, `wifiSecurityLevel`.

**Where `device.profile` is allowed is a documented contradiction.** The OIE
reference: "You can only use `device.profile` attributes with federated claims, and
`device.provider` isn't supported in that context." But Okta's help center and its
own sign-in policy examples use `device.profile.registered == true && device.profile.managed == true && …`
in app sign-in policies, and the account-management guide lists `device.profile.*`
for its rules. Quote both; confirm by saving the rule in the org.

Device prerequisites `[docs]` help _el-device-attributes_: "Always include
`device.profile.registered == true` if you want to include device conditions in
your custom expression." "In general, device attributes can only be used if Okta
FastPass is enabled." "Device attributes can only be evaluated if Okta Verify is
installed."

### `session`

`session.amr` (array, e.g. `["pwd", "otp", "mfa"]`), `session.id`.

### `login` — Early Access

`login.identifier` — the username being signed in with. IdP routing only.

### `accessRequest` — Okta account management policy only

| Expression                        | Values                                                                                       |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| `accessRequest.operation`         | `'enroll'`, `'unenroll'`, `'recover'`, `'unlockAccount'`                                     |
| `accessRequest.authenticator.key` | e.g. `'okta_verify'`, `'okta_password'`, `'webauthn'`, `'smart_card_idp'`, `'yubikey_token'` |
| `accessRequest.authenticator.id`  | an authenticator id (e.g. a Custom Authenticator)                                            |
| `accessRequest.metadata.type`     | only `'expiry'`, only with `recover`                                                         |

The reference's table writes `accessRequest.$operation`; every example uses the
literal `accessRequest.operation`.

With **Flexible Okta Verify** enabled (EA), `accessRequest.authenticator.key == 'okta_verify'`
"is no longer accepted" — use `okta_verify_totp`, `okta_verify_push`, or
`okta_verify_fastpass`. `[spec]`

### `appuser.entitlements` — federated claims only

"You can't use these entitlements in app sign-in policies." See
`claims-and-tokens.md`.

### `request.userAgent` — Office 365 rules only

Documented only on the Office 365 custom-client page:
`request.userAgent.toLowerCase().contains("winword")`. `request.userAgent.contains("")`
"Matches all requests". Office 365 custom-client rules are not migrated from Classic
Engine. `[docs]` help _office365/custom-client-filter_

## 4. Functions

Method style — full table with Classic equivalents in `functions.md` §8. Highlights:

- Strings: `toUpperCase()`, `toLowerCase()`, `substring(i[, j])`, `replace`,
  `replaceFirst`, `length()`, `removeSpaces()`, `contains(t)`,
  `substringBefore(t)`, `substringAfter(t)`.
- Arrays: `contains(x)`, `size()`, `isEmpty()`, `add(x)`, `remove(x)`, `flatten()`.
- Conversion: `toInteger()` / `toNumber()` — **throw** on non-numeric input;
  `toInteger()` saturates or overflows at the 32-bit bounds
  (`'-2147483649'.toInteger()` → `2147483647`; `2147483647.7.toInteger()` →
  `-2147483648`). `parseCountryCode().toAlpha2()` etc.
- Time: `DateTime.now()`; `s.parseUnixTime()`, `.parseWindowsTime()`,
  `.parseStringTime([fmt])`; on the result `.plusDays(n)` / `.minusHours(n)` / …,
  `.withinDays(n)` / `.withinHours(n)` / … (Boolean), `.toZone(id)`, `.toUnix()`,
  `.toWindows()`, `.toString([fmt])`. (Examples also use `Time.now()`; only
  `DateTime.now` has its own table row.)
- Groups: `user.getGroups(criteria…)` → Array; `user.isMemberOf(criteria…)` →
  Boolean. Same criteria grammar as Classic `user.getGroups`: keys `group.id`,
  `group.source.id`, `group.type`, `group.profile.name`; `group.profile.name`
  takes `'operator': 'EXACT' | 'STARTS_WITH'` and **defaults to `STARTS_WITH`**;
  several values for a key → OR; several criteria → AND.
  `user.isMemberOf({'group.profile.name': 'West Coast', 'operator': 'EXACT'})`.
- Projection: `user.getGroups({...}).![profile.name]` (also `.![id]`, `.![type]`,
  `.![created]`, `.![lastUpdated]`, `.![lastMembershipUpdated]`,
  `.![profile.description]`).
- `user.getLinkedObject("manager").profile…` — linked objects.
- Versions: `versionGreaterThan(v)` / `versionLessThan(v)` on the two device version
  attributes.

## 5. App sign-in policy rules (`elCondition`)

```json
{
  "conditions": {
    "elCondition": { "condition": "security.risk.level == 'HIGH'" }
  }
}
```

- `AccessPolicyRuleCustomCondition.condition` — required string, OIE EL, Boolean.
  `[spec]`
- The rule's other conditions (`people`, `network`, `device`, `platform`,
  `riskScore`, `userType`, `office365Client`) still apply: "All policy conditions,
  as well as conditions for at least one rule must be met." `[spec]`
- Context: `user`, `user.getGroups` / `isMemberOf`, `security`, `device`,
  `session`. Not `appuser.entitlements`.
- Limits: up to 5000 app sign-in policies per org, 100 rules per policy; the default
  rule is priority 99, the highest settable is 0. No expression length limit is
  documented. `[spec]`
- Console: Applications → Authentication Policies → (policy) → Add rule → "AND The
  following custom expression is true". `[docs]` help _add-app-sign-on-policy-rule_
- "You can't use ChromeOS in custom expressions." `[docs]` help — although
  `CHROMEOS` is a listed `device.profile.platform` value. Both are Okta's text.

## 6. Okta account management policy

"A type of authentication policy" — read-only itself, rules managed through the
Policy API with `elCondition`. `[docs]` guide _okta-account-management-policy_

```
accessRequest.operation == 'enroll' || accessRequest.operation == 'unenroll'
accessRequest.operation == 'recover' || accessRequest.operation == 'unlockAccount'
accessRequest.authenticator.key == 'okta_password' && accessRequest.operation == 'recover'
accessRequest.operation == 'enroll' && (accessRequest.authenticator.key == 'okta_verify' || accessRequest.authenticator.key == 'webauthn' || accessRequest.authenticator.key == 'smart_card_idp' || accessRequest.authenticator.key == 'yubikey_token')
accessRequest.operation == 'recover' && accessRequest.metadata.type == 'expiry'    # "Preserve this expression, even if you add to it"
```

Precedence trap: one of Okta's own API examples writes
`A || B && (…)` where the help-center version of the same rule writes `A && (…)`.
Okta documents no precedence. **Parenthesise every mix of `&&` and `||`.**

## 7. IdP routing rules (dynamic IdP)

```yaml
type: IDP_DISCOVERY
actions:
  idp:
    idpSelectionType: DYNAMIC
    matchCriteria:
      - providerExpression: login.identifier.substringAfter('@')
        propertyName: name
    providers: []
```

- The expression returns a **String**, matched against the IdP property named by
  `propertyName` — so name each IdP after the value the expression produces
  ("name the IdP yourorg.com"). `[docs]` help _dynamic-routing-rules_
- `providers` must be empty with `DYNAMIC`; `providerExpression` must be absent with
  `SPECIFIC`. Up to 10 providers in one `idp` action. `[spec]`
- `login.identifier` is Early Access. `[docs]`
- Okta's published default is `login.identifier.substringAfter('@))` (unbalanced, as
  published in both the console help and the spec description); the spec's example
  block has the balanced `login.identifier.substringAfter('@')`. Use the balanced
  form.

## 8. Password policy blocked words

`settings.password.complexity.oelStatement` — "block a word from being used in a
password. You can only block one word per expression. Use the `OR` operator to
connect multiple expressions." Example:
`password.value.contains('Word1') OR password.value.contains('Word2')`. Lifecycle
`LIMITED_GA`. `[spec]`

## 9. Okta Identity Governance

- **Access certification** — user scope expressions return Boolean; reviewer
  expressions return a single user's id or username, falling back to the
  campaign's Fallback reviewer when the result isn't a user or the expression is
  invalid. `[docs]` help _iga-el-examples_. Examples:
  `user.profile.department.contains("Finance")`;
  `user.profile.department == "Human Resources" ? user.profile.managerId : "jsmith@example.com"`;
  `user.findGroupAndGetOwners({'group.id': 'groupId'}, 'USER')[0]` (this function
  appears only in OIG help, not in the OIE reference).
- **Entitlement management policy rules** — Boolean user scope.
  `user.profile.department != null && user.profile.department.contains("Finance")`;
  `user.isMemberOf({'group.profile.name': {"Interns", "Contractors", "Partners"}, 'operator': 'EXACT'})`.
  "Entitlement Management gives the highest priority to the last policy rule you
  created." `[docs]` help _policy-rule-el-examples_

## 10. Gotchas

- **Version strings:** `<` / `>` compare as text, so `'9.23.0' > '10.3.1'` reads
  true. Use `versionGreaterThan` / `versionLessThan`. `[docs]`
- **Case:** OIE string operations are case-sensitive;
  `'This is a test'.contains('Test')` → `False`. Lower-case both sides:
  `request.userAgent.toLowerCase().contains("winword")`. `[docs]`
- **Null guards:** OIE documents no null semantics; Okta's own OIG examples guard
  with `x != null && …`. Do the same before calling a method on an optional
  attribute.
- **Exceptions:** `toInteger()` / `toNumber()` throw on bad input. What a thrown
  exception does to rule matching is `[undocumented]`.
- **Malformed expression:** Okta's API reference and help center don't state what
  a badly formed `elCondition` does at runtime. Okta's Terraform provider docs say
  the rule "may not match any users" — provider docs, not the API contract.
- **`device.id`** is empty unless the user signed in with FastPass on an enrolled
  device.

## 11. Worked policy expressions

From Okta's docs unless marked composed.

| Intent                                            | Expression                                                                                                                                                                                                            |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Step up on high risk                              | `security.risk.level == 'HIGH'`                                                                                                                                                                                       |
| Anything but low risk                             | `security.risk.level != 'LOW'`                                                                                                                                                                                        |
| New device from a new IP                          | `security.behaviors.contains('New IP') && security.behaviors.contains('New Device')`                                                                                                                                  |
| Managed, registered, hardware-backed device       | `device.profile.registered == true && device.profile.managed == true && device.profile.secureHardwarePresent == true`                                                                                                 |
| Minimum Okta Verify                               | `device.provider.oktaVerify.version.versionGreaterThan('9.43') == true`                                                                                                                                               |
| Biometric screen lock                             | `device.assurance.screenLockType == 'BIOMETRIC'`                                                                                                                                                                      |
| CrowdStrike score                                 | `device.provider.zta.overall >= 60`                                                                                                                                                                                   |
| Contractors in a group (composed)                 | `user.profile.userType == 'Contractor' && user.isMemberOf({'group.id': {'00gFAKE…'}})`                                                                                                                                |
| Admins on a registered, managed device (composed) | `user.isMemberOf({'group.profile.name': 'Admins', 'operator': 'EXACT'}) && device.profile.registered == true && device.profile.managed == true` — allow on this rule; let a lower-priority rule catch everything else |
| Route by email domain                             | `login.identifier.substringAfter('@')` (IdP routing, returns String)                                                                                                                                                  |

## 12. Open questions

`[undocumented]` as of 2026-10-05:

- Runtime outcome of a null property or thrown exception inside `elCondition`
  (no match, deny, or error).
- Save-time error messages for invalid expressions.
- `?.`, `?:`, `.?[ ]`, `matches`, `[i]` in OIE policy expressions.
- Operator precedence; expression length limits.
- `request.userAgent` outside Office 365 rules.
- `PolicyRuleConditions.context.expression` and the platform condition's `os`
  `expression` — present in the spec, undescribed.

## Sources

- EL in Identity Engine — https://developer.okta.com/docs/reference/okta-expression-language-in-identity-engine/
- Add an app sign-in policy rule — https://help.okta.com/oie/en-us/content/topics/identity-engine/policies/add-app-sign-on-policy-rule.htm
- Device attributes in EL — https://help.okta.com/oie/en-us/content/topics/identity-engine/devices/el-device-attributes.htm
- EDR signals — https://help.okta.com/oie/en-us/content/topics/identity-engine/devices/edr-integration-available-signals.htm
- Behavior detection in policy rules — https://help.okta.com/oie/en-us/Content/Topics/security/behavior-detection/about-behavior-policy-rule.htm
- Okta account management policy — https://developer.okta.com/docs/guides/okta-account-management-policy/main/
- Dynamic IdP routing — https://help.okta.com/oie/en-us/content/topics/security/dynamic-routing-rules.htm
- Office 365 custom client filter — https://help.okta.com/oie/en-us/content/topics/apps/office365/custom-client-filter.htm
- OIG certification examples — https://help.okta.com/en-us/content/topics/identity-governance/access-certification/iga-el-examples.htm
- OIG entitlement policy examples — https://help.okta.com/oie/en-us/content/topics/identity-governance/em/policy-rule-el-examples.htm
- Policy API spec — https://raw.githubusercontent.com/okta/okta-sdk-golang/master/okta/api/openapi.yaml (`AccessPolicyRuleCustomCondition`, `IdpPolicyRuleAction`, `PasswordPolicyPasswordSettingsComplexity`)
