# System Log data shapes for the Activity redesign

_This brief describes the code before the redesign. The two files it cites as treating only FAILURE as failed (activityFilters and activityBuckets) no longer exist, and outcomes are now classed in one place, `src/sidepanel/activity/outcome.ts`, where Refused is FAILURE or DENY. [activity.md](../activity.md) describes the code now._

This brief fixes the data model the Activity panes are redesigned on: which System Log fields carry the story, which event in a burst is the headline, and what the panel withholds when the data cannot say. It obeys [activity.md](../activity.md) and [claims.md](../claims.md).

## 1. What is fetched

- One endpoint: `GET /api/v1/logs` with `since`, `until`, `filter`, `sortOrder=DESCENDING`, `limit=1000` (`src/sidepanel/hooks/useOktaApi/activityOperations.ts`). No `q`, no polling mode.
- Bounds: 3 pages per walk (`src/sidepanel/hooks/useOktaApi/activityOperations.ts:63`), then _Read 3 more pages_ follows the Link `next` cursor. Retention is 90 days; `since` past 180 days is a 400.
- Validation: `systemLogEventSchema` (`src/shared/schemas/okta.ts:1253`). Only a missing `uuid`, `published` or `eventType` drops a row; other fields fall to `undefined`, and unread keys pass through to the raw JSON view.
- Dropped at source (`src/sidepanel/activity/activityReadPlan.ts`): token-endpoint traffic and allowing policy checks on sign-ins, rule evaluation on groups, successful provisioning pushes on apps, a person's own sign-ins on Done by.
- Droppable: `version`, `legacyEventType`, `request.ipChain`, and `debugData` keys not in section 2.

## 2. Fields that matter for scanning

| Field path                                                                  | Tells the reader                                        | Reliability                     | Source of the reliability claim                                                    | Read today                                   |
| --------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------- |
| `published`                                                                 | When                                                    | always                          | Okta docs                                                                          | yes                                          |
| `eventType`                                                                 | What happened, as a stable code                         | always                          | Okta docs                                                                          | yes                                          |
| `outcome.result`                                                            | Whether it landed                                       | always                          | not verified against Okta's docs                                                   | yes                                          |
| `outcome.reason`                                                            | Why it did not land, free text                          | often absent                    | not verified against Okta's docs                                                   | yes                                          |
| `actor.id`, `actor.type`                                                    | Who or what acted                                       | always                          | Okta docs (every event has an actor); type values not verified against Okta's docs | yes                                          |
| `actor.displayName`, `.alternateId`                                         | Actor's name and login                                  | usually                         | not verified against Okta's docs                                                   | yes                                          |
| `target[].type`, `.id`                                                      | What was acted on                                       | usually; empty on threat events | Okta docs (search by type, not position)                                           | yes                                          |
| `target[].alternateId` on `AppInstance`                                     | The app's label                                         | usually                         | not verified against Okta's docs                                                   | yes                                          |
| `transaction.id`                                                            | Which request or job                                    | always                          | Okta docs                                                                          | yes                                          |
| `transaction.type`                                                          | `WEB` request or `JOB` background work                  | always                          | Okta docs                                                                          | yes                                          |
| `transaction.detail.requestApiTokenId`                                      | An API token made the call                              | often absent                    | Okta docs (field named)                                                            | yes                                          |
| `authenticationContext.externalSessionId`                                   | Which Okta session                                      | usually on sign-ins             | not verified against Okta's docs                                                   | yes                                          |
| `authenticationContext.rootSessionId`                                       | Parent of a derived session                             | often absent                    | not verified against Okta's docs                                                   | yes (sign-in join)                           |
| `client.ipAddress`                                                          | From where                                              | absent without an HTTP request  | Okta docs                                                                          | yes                                          |
| `client.geographicalContext.city`, `.country`, `.state`                     | Place                                                   | often absent                    | not verified against Okta's docs                                                   | yes (`state` in the expanded row only)       |
| `client.userAgent.os`, `.browser`, `.rawUserAgent`                          | Device, browser, client product (`Azuqua` is Workflows) | absent without an HTTP request  | not verified against Okta's docs                                                   | yes                                          |
| `debugData.triggeredByGroupRuleId`                                          | The group rule that made the change                     | often absent                    | not verified against Okta's docs                                                   | yes                                          |
| `debugData.behaviors`, `.risk`, `.threatSuspected`                          | Okta's new-device, risk and threat verdicts             | often absent                    | not verified against Okta's docs                                                   | yes (sign-in digests only)                   |
| `debugData.changedAttributes`                                               | Profile attribute names, no values                      | often absent                    | not verified against Okta's docs                                                   | yes                                          |
| `debugData.factor`                                                          | Factor used                                             | often absent                    | not verified against Okta's docs                                                   | yes                                          |
| `debugData.requestUri`                                                      | Token endpoint or interactive                           | usually on HTTP events          | not verified against Okta's docs                                                   | yes                                          |
| `debugData.privilegeGranted`                                                | Which admin role was granted                            | often absent                    | not verified against Okta's docs                                                   | typed but unread                             |
| `debugData.requestId`                                                       | One HTTP request                                        | usually on HTTP events          | not verified against Okta's docs                                                   | typed but unread                             |
| `severity`                                                                  | DEBUG, INFO, WARN, ERROR                                | always                          | Okta docs                                                                          | typed but unread                             |
| `securityContext.asOrg`, `.isp`, `.isProxy`; `client.zone`, `client.device` | Network owner, proxy, zone, device class                | often absent                    | not verified against Okta's docs                                                   | typed but unread                             |
| `target[].changeDetails`, `.detailEntry`                                    | Before and after on some updates                        | often absent                    | not verified against Okta's docs                                                   | passthrough                                  |
| `displayMessage`                                                            | Okta's copy                                             | always                          | Okta docs                                                                          | yes, as the sentence for unmapped types only |

`debugData` is `debugContext.debugData`; Okta's docs say its keys can change between releases. In sections 3 and 5, ¹ marks a fact not verified against Okta's docs.

## 3. Null or inconsistent fields

| Field                                           | Cause                                                 | UI rule                                                                               |
| ----------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `client.*`                                      | JOB and system events                                 | Withhold IP, place and device. Never "Unknown location".                              |
| `client.geographicalContext`                    | Private IPs, agents ¹                                 | Show the IP alone.                                                                    |
| `client.zone`, any string `"null"` or `unknown` | Placeholder strings ¹                                 | Absent, as `entityLabel` treats them (`src/sidepanel/activity/digest/eventFacts.ts`). |
| `actor.alternateId`                             | System and API actors carry a client id or token name | Name by `displayName`, then `alternateId`, then the actor class label.                |
| `AppInstance` `displayName`                     | Holds the catalog type ("OpenID Connect Client")      | Name by `alternateId`, then `displayName`.                                            |
| `target[]`                                      | Mixed types; one may be missing                       | Find by type; a missing one reads "a group the event does not name", unlinked.        |
| `outcome.reason`                                | Free text, absent on success                          | Display and repeat-fold equality only; never branch on it.                            |
| `published`                                     | Unchecked string                                      | An unparseable time leaves time-based views; the list shows the raw value.            |
| `externalSessionId`                             | Placeholder values off sign-ins ¹                     | Join only when it passes the session id pattern and is not `unknown`.                 |
| `changedAttributes`                             | Names only                                            | Say "values not logged".                                                              |
| any `debugData` verdict                         | Key missing                                           | Withhold the verdict; absence never reads as "no risk".                               |
| `displayMessage`                                | Copy                                                  | Never a decision input.                                                               |

## 4. Outcome values and the FAILURE vs DENY split

The code compares against `SUCCESS`, `FAILURE`, `DENY`, `ALLOW`. Okta's full enum (`SKIPPED`, `CHALLENGE`, `UNKNOWN` as well) is not verified against Okta's docs.

| Treats only `FAILURE` as failed                                                                       | Treats `FAILURE` or `DENY` as refused                                              |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| activityFilters (_Failed only_, since deleted)                                                        | `src/sidepanel/activity/digest/trouble.ts:67`                                      |
| activityBuckets (timeline, since deleted)                                                             | `src/sidepanel/activity/digest/appUse.ts:50`                                       |
| `src/sidepanel/activity/digest/changes.ts:130` (`change-failed`)                                      | `src/sidepanel/activity/digest/reach.ts:121`                                       |
| `src/sidepanel/components/entityActivity/ActivityEntryRow.tsx:135` (fold badge), `:97` (danger badge) | `src/sidepanel/components/entityActivity/doneBy/doneByLanes.ts:32`                 |
| `src/sidepanel/activity/digest/signIns.ts:80`                                                         | `src/sidepanel/activity/digest/signIns.ts:107` (DENY on `policy.evaluate_sign_on`) |

**The predicate for the redesign** is one typed union on `ActivityItem`, read by every filter, badge, count and headline:

- `refused`: `FAILURE` or `DENY`.
- `landed`: `SUCCESS` or `ALLOW`.
- `other`: any other value, shown raw with a neutral badge, counted as neither.
- `absent`: no result, no badge, not counted.

## 5. Correlation

| Key                   | Ties together                                                                                   | Grouping key                                                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `transaction.id`      | Every event from one request (`WEB`) or job (`JOB`); Okta docs say it correlates related events | Yes. Already the request and import fold.                                                                                      |
| `externalSessionId`   | One Okta session: sign-in, SSO, MFA, sign-out ¹                                                 | For sign-in facts and the session pivot, after the placeholder guard. Not for change folds: a session spans unrelated changes. |
| `rootSessionId`       | A derived session and its parent ¹                                                              | Only as a join inside sign-in facts (`src/sidepanel/activity/digest/signIns.ts`).                                              |
| `debugData.requestId` | One HTTP request ¹                                                                              | No. `transaction.id` covers it unless the two are shown to differ.                                                             |

¹ Not verified against Okta's docs. A shared key means "in one request" or "in one session", and the copy says only that.

## 6. Events people care about

"Template" says whether the type is in the `EXACT` table (`src/sidepanel/activity/activitySentences.ts:119`), which holds **36 templates**. Any `refused` event is tier 1 whatever its type.

### Tier 1: always the headline

| eventType                                                                       | Admin would say                         | Template |
| ------------------------------------------------------------------------------- | --------------------------------------- | -------- |
| `user.account.lock`                                                             | Priya's account locked                  | yes      |
| `user.account.lock.limit`                                                       | Priya hit the lockout limit             | no       |
| `user.mfa.factor.reset_all`                                                     | Every factor of Priya's reset           | yes      |
| `user.mfa.factor.deactivate`                                                    | A factor removed from Priya             | yes      |
| `user.mfa.attempt_bypass`                                                       | Someone tried to bypass MFA             | no       |
| `user.mfa.okta_verify.deny_push`                                                | Priya denied a push                     | no       |
| `user.account.privilege.grant`, `.revoke`                                       | Priya given or lost an admin role       | no       |
| `group.privilege.grant`, `.revoke`                                              | A group given or lost an admin role     | no       |
| `iam.role.create`, `.update`, `.delete`, `iam.role.permissions.add`, `.delete`  | A custom admin role changed             | no       |
| `user.account.reset_password` (actor is not the target)                         | An admin reset Priya's password         | yes      |
| `user.account.expire_password`, `user.lifecycle.password_mass_expiry`           | An admin expired passwords              | no       |
| `policy.lifecycle.create`, `.update`, `.delete`, `.activate`, `.deactivate`     | A policy changed                        | no       |
| `policy.rule.add`, `.update`, `.delete`, `.activate`, `.deactivate`             | A policy rule changed                   | no       |
| `zone.update`, `zone.make_blacklist`                                            | A network zone changed or was blocked   | no       |
| `system.api_token.create`                                                       | An API token created                    | no       |
| `system.api_token.request_outside_allowed_range`                                | A token used from a disallowed network  | no       |
| `app.oauth2.client.read_client_secret`                                          | Someone read a client secret            | no       |
| `security.threat.detected`, `security.attack.start`, `security.request.blocked` | Okta detected or blocked an attack      | no       |
| `security.breached_credential.detected`                                         | Priya's password found in a breach      | no       |
| `user.account.report_suspicious_activity_by_enduser`                            | Priya reported "this wasn't me"         | no       |
| `user.lifecycle.deactivate`, `.suspend`, `.delete.initiated`                    | Priya deactivated, suspended or deleted | yes      |
| `group.user_membership.rule.error`, `.rule.invalidate`                          | A group rule broke                      | no       |
| `application.policy.sign_on.deny_access`                                        | App policy refused Priya                | no       |
| `app.app_instance.provision_sync_job.failed`                                    | A sync job failed                       | no       |

### Tier 2: the routine story

| eventType                                                                           | Admin would say                     | Template |
| ----------------------------------------------------------------------------------- | ----------------------------------- | -------- |
| `group.user_membership.add`, `.remove`                                              | Priya added to Finance – AP         | yes      |
| `application.user_membership.add`, `.remove`, `.update`                             | Slack assigned to Priya             | yes      |
| `group.application_assignment.add`, `.remove`, `.update`                            | Slack assigned to a group           | yes      |
| `user.lifecycle.create`, `.activate`, `.reactivate`, `.unsuspend`                   | Priya created or activated          | yes      |
| `group.lifecycle.create`, `.delete`; `group.profile.update`                         | A group created, deleted or renamed | yes      |
| `application.lifecycle.create`, `.activate`, `.deactivate`, `.delete`, `.update`    | An app created or changed           | yes      |
| `user.session.start`, `user.authentication.sso` (landed)                            | Priya signed in, opened Slack       | yes      |
| `user.account.update_password`; `user.account.reset_password` (actor is the target) | Priya changed her password          | yes      |
| `user.account.unlock`, `user.account.unlock_by_admin`                               | Priya's account unlocked            | yes      |
| `user.mfa.factor.activate`                                                          | Priya enrolled a factor             | yes      |
| `user.account.update_profile` (actor not Okta)                                      | Priya's profile updated             | yes      |
| `application.user_membership.provision`, `.deprovision`                             | Priya provisioned to Slack          | no       |

### Tier 3: folded or hidden by default

| eventType                                                                                       | Admin would say            | Template           |
| ----------------------------------------------------------------------------------------------- | -------------------------- | ------------------ |
| `app.oauth2.as.token.grant`                                                                     | A token was issued         | no                 |
| `user.account.update_profile` (actor Okta)                                                      | Okta refreshed the profile | yes                |
| `group.user_membership.rule.evaluation`, `.rule.trigger`                                        | A rule checked Priya       | no                 |
| `policy.evaluate_sign_on` (not refused)                                                         | Sign-on policy allowed it  | no                 |
| `user.authentication.auth_via_mfa` (landed), `user.authentication.verify`                       | Priya verified             | `auth_via_mfa` yes |
| `system.push.send_factor_verify_push`, `system.email.send_factor_verify_message`                | Okta sent a push or code   | no                 |
| `application.provision.user.push`, `.push_profile`, `.sync` (landed)                            | Okta synced Priya to Slack | no                 |
| `app.app_instance.provision_sync_job.started`, `.completed`; `system.import.start`, `.complete` | A sync or import ran       | no                 |

Tier lives in a typed table keyed by `eventType` beside `EXACT`. Its two conditions (actor is the target, actor class `okta-system`) read typed fields.

## 7. Grouping model

**Keep the four bases** (request/import, rule, sync, repeat; `src/sidepanel/activity/digest/changes.ts:91`). Each is keyed by typed fields, never copy. Change two things:

1. The repeat key uses the outcome union, so a DENY burst and a FAILURE burst of one type fold together as refused.
2. The headline reads outcome and tier. Today `storyHeadline` (`src/sidepanel/activity/activityItems.ts:209`) writes "3 people added" over three failed adds.

**Headline selection**, first match wins:

1. The newest `refused` tier-1 event.
2. The newest tier-1 event.
3. The `refused` events of the most-refused type, as a count sentence: "Adding 3 people refused".
4. The type with the most events read (ties to the newest), as today's count sentence over its `landed` events only: "Added 12 people to Finance – AP".
5. Mixed types with no type holding most events: "14 changes in one request" (or "import job").

One event of several ends ", and N more" (every other event read).

**Subtitle**, what the events share, in plain words: "In one request · 14 events read", "In one import job", "By one group rule, one day", "By Okta, one day", "Same actor, type and outcome, one day". With refusals it adds "· 2 refused", and "· Reason: Insufficient permissions" when they share one reason.

**A fold that holds a failure** shows a danger badge "2 refused" before the headline, keeps the headline count to landed events, and lists refused events first when opened. A fold never says "because", "triggered", "caused" or "led to". A count is events read, never a job's or group's size. No step reads `displayMessage`.

## 8. Facets

Client-side facets count events read; while a `next` page exists, pills show no counts.

| Facet            | Client-side field                     | Filter clause for a new read                                | Caveat                                                                                                      |
| ---------------- | ------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Actor            | `actor.id`, actor class               | `actor.id eq "00uFAKEpriya"`                                | Id must match `^[A-Za-z0-9]+$` (`src/sidepanel/activity/activityScope.ts`). Actor class has no server form. |
| Person acted on  | `target[]` of type `User`             | `target.id eq "00uFAKEpriya"`                               | `target` is multi-valued: `eq` only, never `ne`.                                                            |
| Group            | `target[]` of type `UserGroup`        | `target.id eq "00gFAKEfinap"`                               | As above.                                                                                                   |
| App              | `target[]` of type `AppInstance`      | `target.id eq "0oaFAKEslack"`                               | As above.                                                                                                   |
| Event type       | `eventType`                           | `eventType eq "user.account.lock"`                          | Single-valued, so `ne` is allowed.                                                                          |
| Kind             | `activityKindOf`                      | `eventType sw` clauses from `kindEventTypes`                | Already sent. `other` has no server form.                                                                   |
| Outcome          | outcome union                         | `(outcome.result eq "FAILURE" or outcome.result eq "DENY")` | `outcome.result` appears in Okta's filter examples.                                                         |
| Source IP        | `client.ipAddress`                    | `client.ipAddress eq "192.0.2.77"`                          | Must pass `isSafeIp`. Already a scope.                                                                      |
| Country          | `client.geographicalContext.country`  | `client.geographicalContext.country eq "Portugal"`          | Not verified that the filter accepts this path.                                                             |
| Client           | `client.userAgent.browser`, `.os`     | none                                                        | Client-side only.                                                                                           |
| Request, session | `transaction.id`, `externalSessionId` | existing scopes                                             | Must match `^[A-Za-z0-9._@:-]+$`.                                                                           |

Filter names and values are case-sensitive; `published` is set by `since` and `until` only; a 400 falls down the existing ladder. `q` matches whole tokens (10 keywords of 40 characters at most), so no facet uses it.

## 9. Synthetic example events

Conventions follow `src/sidepanel/components/entityActivity/entityActivity.fixtures.ts`.

Failed sign-in with place:

```json
{
  "uuid": "uuid-FAKE-1",
  "published": "2026-12-03T08:14:02Z",
  "eventType": "user.session.start",
  "actor": { "id": "00uFAKEpriya", "type": "User", "alternateId": "priya.natarajan@example.com" },
  "outcome": { "result": "FAILURE", "reason": "INVALID_CREDENTIALS" },
  "client": {
    "ipAddress": "192.0.2.77",
    "userAgent": { "os": "Windows 11", "browser": "EDGE" },
    "geographicalContext": { "city": "Lisbon", "country": "Portugal" }
  },
  "transaction": { "id": "YFAKEsignin1", "type": "WEB" },
  "target": []
}
```

An admin adds a person to a group:

```json
{
  "uuid": "uuid-FAKE-2",
  "published": "2026-12-03T09:02:10Z",
  "eventType": "group.user_membership.add",
  "actor": { "id": "00uFAKEmarcus", "type": "User", "alternateId": "marcus.lee@example.com" },
  "outcome": { "result": "SUCCESS" },
  "client": { "ipAddress": "203.0.113.24" },
  "transaction": { "id": "YFAKEmarcus1", "type": "WEB" },
  "target": [
    { "id": "00uFAKEpriya", "type": "User", "alternateId": "priya.natarajan@example.com" },
    { "id": "00gFAKEfinap", "type": "UserGroup", "displayName": "Finance – AP" }
  ]
}
```

One add from a rule-driven burst:

```json
{
  "uuid": "uuid-FAKE-3",
  "published": "2026-12-03T02:00:41Z",
  "eventType": "group.user_membership.add",
  "actor": { "id": "0oaFAKEsystem", "type": "SystemPrincipal", "displayName": "Okta System" },
  "outcome": { "result": "SUCCESS" },
  "client": {},
  "transaction": { "id": "YFAKEjob01", "type": "JOB" },
  "debugContext": { "debugData": { "triggeredByGroupRuleId": "0prFAKEdeptfin" } },
  "target": [
    { "id": "00uFAKEu7", "type": "User", "alternateId": "user7@example.com" },
    { "id": "00gFAKEfinap", "type": "UserGroup", "displayName": "Finance – AP" }
  ]
}
```

An admin role granted:

```json
{
  "uuid": "uuid-FAKE-4",
  "published": "2026-12-03T10:30:00Z",
  "eventType": "user.account.privilege.grant",
  "actor": { "id": "00uFAKEmarcus", "type": "User", "alternateId": "marcus.lee@example.com" },
  "outcome": { "result": "SUCCESS" },
  "client": { "ipAddress": "203.0.113.24" },
  "transaction": { "id": "YFAKEmarcus2", "type": "WEB" },
  "debugContext": { "debugData": { "privilegeGranted": "Group administrator" } },
  "target": [{ "id": "00uFAKEpriya", "type": "User", "alternateId": "priya.natarajan@example.com" }]
}
```

Every factor reset by an admin:

```json
{
  "uuid": "uuid-FAKE-5",
  "published": "2026-12-03T10:41:17Z",
  "eventType": "user.mfa.factor.reset_all",
  "actor": { "id": "00uFAKEmarcus", "type": "User", "alternateId": "marcus.lee@example.com" },
  "outcome": { "result": "SUCCESS" },
  "client": { "ipAddress": "198.51.100.7" },
  "transaction": { "id": "YFAKEmarcus3", "type": "WEB" },
  "target": [{ "id": "00uFAKEpriya", "type": "User", "alternateId": "priya.natarajan@example.com" }]
}
```

## 10. Open data questions

| Question                                                                                              | How to verify                                                                                                                  |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Okta's full `outcome.result` enum and which types emit `DENY`, `CHALLENGE`, `SKIPPED`                 | Expand LogOutcome on Okta's List all System Log events page; read a week of a test org by type and result in the API Explorer. |
| Placeholder values in `externalSessionId`                                                             | Read JOB events in a test org and inspect the field.                                                                           |
| What `rootSessionId` ties together                                                                    | Sign in, open a second app by SSO, compare the sessions.                                                                       |
| Whether `debugData.requestId` ever differs from `transaction.id`                                      | Compare the two over 1,000 WEB events.                                                                                         |
| `privilegeGranted` format; whether the role is a target                                               | Grant a role in a test org and read the event.                                                                                 |
| Whether an admin's `user.account.reset_password` puts the admin in `actor` and the person in `target` | Reset a password as an admin in a test org.                                                                                    |
| Whether `filter` accepts `client.geographicalContext.country`                                         | Send it once; a 400 keeps the facet client-side.                                                                               |
| The `group.rule.*` lifecycle types                                                                    | Not found in the event-type catalog read; search it for `group.rule`.                                                          |
