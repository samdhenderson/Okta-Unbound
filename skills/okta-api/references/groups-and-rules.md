# Groups and rules

Group membership is the backbone of Okta access. Nearly every "who has what"
question resolves to a group question, and nearly every wrong answer comes from
conflating _being in a group_ with _why you are in it_.

Marker legend lives in `../SKILL.md`.

## Group types

| `type`       | Source of membership                                    | Rules can target it |
| ------------ | ------------------------------------------------------- | ------------------- |
| `OKTA_GROUP` | Managed in Okta: manual adds and group rules            | Yes                 |
| `APP_GROUP`  | Pushed from an upstream app or directory (AD, Workday…) | No                  |
| `BUILT_IN`   | Okta-maintained, e.g. Everyone                          | No                  |

`[verified: shared/schemas/okta → groupTypeSchema]`

Read `type` before attributing membership. Attributing an `APP_GROUP` member to a
group rule is always wrong — its membership comes from the upstream source, and no
Okta rule feeds it. `BUILT_IN` groups are likewise not rule-fed.

Core endpoints:

```
GET /api/v1/groups?limit=200&expand=stats        # inventory + exact counts
GET /api/v1/groups?limit=200&expand=app          # + source app for APP_GROUPs
GET /api/v1/groups/{groupId}                     # one group
GET /api/v1/groups?q={query}&limit=20            # type-ahead
GET /api/v1/groups/{groupId}/users?limit=200     # members (default limit is 1000)
GET /api/v1/groups/{groupId}/users/{userId}/group-rules   # why this member is here
PUT    /api/v1/groups/{groupId}/users/{userId}   # add member
DELETE /api/v1/groups/{groupId}/users/{userId}   # remove member
```

Adding and removing members are idempotent `PUT`/`DELETE` with empty bodies.
Removing a user from a group that a rule feeds is futile — the rule re-adds them on
its next evaluation. To remove them for real, change the rule or the user's
attributes.

## Attribution: why a user is in a group

Three sources of membership, and the API surfaces them unevenly:

| Source      | How it happens                            | How to detect                           |
| ----------- | ----------------------------------------- | --------------------------------------- |
| Rule        | A group rule's condition matched the user | `expand=group-rules`, or evaluate rules |
| Manual      | An admin or API call added them directly  | Embed present and empty                 |
| App-sourced | Upstream push into an `APP_GROUP`         | `group.type === 'APP_GROUP'`            |

### The fast path

```
GET /api/v1/groups/{groupId}/users?limit=200&expand=group-rules
```

Documented and GA since 3 June 2026 (previously an undocumented admin-console
parameter — older guidance still says private). Contract in
`request-optimization.md`. It embeds `_embedded['group-rules']` per member, giving
Okta's own attribution at zero extra cost.

**Three states, never two:** populated → rule-fed; present-and-empty →
authoritative manual add; **key absent** → unknown, fall back. An absent key is not
evidence of a manual add.
`[verified: shared/membership/memberRuleAttribution]`

Remember Okta drops this parameter from the `rel="next"` link — re-append it per
page or everyone past member 200 degrades to `unknown`.

### The fallback paths

When the embed is absent, the documented per-user endpoint is authoritative:

```
GET /api/v1/groups/{groupId}/users/{userId}/group-rules
```

It returns the rules managing that user's membership in that group. GA 3 June 2026.
`[docs]` One call per member, so use it to resolve stragglers rather than a whole
membership — it is the loop the embed exists to remove.

When even that is unavailable, or the member count makes it too expensive, derive
attribution heuristically:

1. `GET /api/v1/groups/rules?limit=200` — all rules in the org.
2. Keep rules whose `actions.assignUserToGroups.groupIds` contains the group.
3. Evaluate each candidate rule's condition against the member's profile.
4. A rule that matches explains the membership. No rule matches → probably manual,
   but say "probably" — a rule may reference attributes or functions the evaluator
   cannot resolve.

This is best-effort and must be labelled as such. It answers the same question at
lower confidence, which is the whole point of having it.
`[verified: shared/utils/membershipAnalysis, shared/ruleEvaluator]`

### What the API cannot tell you

**There is no per-member membership timestamp.** `GET /api/v1/users/{userId}/groups`
returns no "added on" date, and neither does the group member listing. "When was
_this_ user added to _this_ group" is unanswerable from the Management API. Do not
synthesise it from `lastUpdated` or `created` — those describe the user and the
group, not the membership. `[verified: sidepanel/hooks/getUserGroupsRequest]`

The System Log is the only route to that per-member answer, within its retention
window, via `group.user_membership.add` events. See `system-log.md`.

That said, Okta does return a **group-level** timestamp: `lastMembershipUpdated`
on the group object, default-returned by both `GET /api/v1/groups` and
`GET /api/v1/groups/{groupId}`. It records the last time _any_ member changed on
that group, not which member or which direction — useful for "which groups have
had membership churn since X", not for attributing a change to a person. It is
one of only four `filter`-able group properties (`id`, `type`, `lastUpdated`,
`lastMembershipUpdated`); `created` is searchable but not filterable.
`sortBy`/`sortOrder` work only alongside `search`.

**Which operators `search` on groups takes is contradictory in Okta's own
reference, not in this skill's reading of it.** The `listGroups` `search`
description says "Searches for groups can be filtered by the following operators:
`sw`, `eq`, and `co`" (`co` only on `profile.name` and `profile.description`), yet
the same parameter's worked examples include
`lastMembershipUpdated gt "2024-01-01T00:00:00.000Z"` and
`created lt "2014-01-01T00:00:00.000Z"`. Read it as: `sw`/`eq` on any searchable
property, `co` on the two named attributes, and a date comparison **only for the
exact attribute/operator pair an example shows** (`lastMembershipUpdated gt`,
`created lt`). Nothing wider is established — not `created gt`, not `ge`/`le`, not
`pr`. A range check and a `sortBy` on the same request both require `search`, not
`filter`. The Export tab's filter builder offers exactly this set
(`src/sidepanel/export/descriptors/groups.ts`).
`[docs: okta-management-openapi-spec dist/current/management-minimal.yaml, listGroups
search — description and examples, read 2026-11-25]`

**The user-side listing carries no attribution embed.** `GET /api/v1/users/{userId}/
groups` has no equivalent of `expand=group-rules`, so a user-centric view sees
`unknown` for every membership. A group-centric and a user-centric view of the same
membership may therefore legitimately disagree — but only where the group side said
`unknown`. `[verified: sidepanel/hooks/getUserGroupsRequest]` — every membership it returns
is UNKNOWN for exactly this reason, and `shared/membership/attributionParity.test` pins
the divergence as expected.

Since June 2026 the user-side view has a documented way out, one call per
membership: `GET /api/v1/groups/{groupId}/users/{userId}/group-rules` for each group
the user is in. Authoritative but linear in group count — worth it for a single
user's detail view, not for a bulk report. `[docs]`

### Counting members

- Whole-org inventory with counts: `expand=stats` on the group listing.
- One entity: `limit=1` and read `x-total-count`.
- Never paginate purely to count.

When members can be fed by more than one rule, decide whether the report counts
**attributions** (sums above the member total) or **people** (exclusive, safe to
stack in a chart), and label it. `[verified: shared/membership/groupSource]`

## Group rules

### Object shape

```json
{
  "id": "0pr…",
  "type": "group_rule",
  "name": "Engineering by department",
  "status": "ACTIVE",
  "conditions": {
    "expression": {
      "value": "user.department == \"Engineering\"",
      "type": "urn:okta:expression:1.0"
    },
    "people": { "users": { "exclude": [] }, "groups": { "exclude": [] } }
  },
  "actions": {
    "assignUserToGroups": { "groupIds": ["00g…"] }
  }
}
```

`[docs]` `[verified: shared/schemas/okta → oktaGroupRuleSchema]`

`status` is `ACTIVE`, `INACTIVE`, or `INVALID` — three values, not two. An
`INACTIVE` rule feeds nobody, but its former members **remain in the group** —
deactivation does not retract membership. `INVALID` is Okta's own signal that a
rule has stopped being evaluable — e.g. its expression references a group that
has since been deleted. An `INVALID` rule can no longer be updated, activated,
or deactivated; deleting it is the only lifecycle move left. Treat `INVALID`
as its own state in any code that switches on `status`, not as a variant of
`INACTIVE` — collapsing it there silently hides a broken rule as a
merely-paused one.
`[docs: GroupRuleStatus enum, github.com/okta/okta-management-openapi-spec —
type: string, enum: ACTIVE | INACTIVE | INVALID]`

### Endpoints

```
GET    /api/v1/groups/rules?limit=200                    # list (paginated)
GET    /api/v1/groups/rules/{ruleId}                     # one rule
POST   /api/v1/groups/rules                              # create
PUT    /api/v1/groups/rules/{ruleId}                     # update
DELETE /api/v1/groups/rules/{ruleId}?removeUsers={bool}  # delete (see below)
POST   /api/v1/groups/rules/{ruleId}/lifecycle/activate
POST   /api/v1/groups/rules/{ruleId}/lifecycle/deactivate
```

`[verified: useOktaApi/ruleWrites]`

There is no "rules for group X" endpoint. To find the rules feeding a group, list
all rules and filter client-side on `actions.assignUserToGroups.groupIds`. Cache
the listing — it is one walk that answers the question for every group.
`[verified: useOktaApi/groupDiscovery → fetchAndCacheAllGroupRules]`

**Only inactive rules can be edited.** Deactivate, modify, reactivate. `[docs]`
Target groups can be added or removed on an existing rule without deleting it, as
of Okta release 2026.07.0. `[docs]`

### Documented limits `[docs]`

| Limit                   | Value         |
| ----------------------- | ------------- |
| Rules per org           | 2,000         |
| Rule name length        | 50 characters |
| Target groups per rule  | 100           |
| Excluded users per rule | 100           |

The 50-character cap is easy to breach when generating names programmatically —
truncate deliberately rather than letting the API reject the create.
`[verified: shared/rules/consolidation → MAX_RULE_NAME]`

### Restrictions that change what is possible `[docs]`

- **Rules cannot assign users to admin groups**, and a group that is already a rule
  target cannot subsequently be granted admin privileges.
- **Rules validate only against the default Okta user type.** Custom user type
  attributes are not supported in rule conditions. A rule referencing one will not
  behave as written — this is a frequent cause of "the rule matches nobody".
- **Basic (non-expression) conditions accept string attributes only.**
- **Rules apply org-wide** and cannot be scoped to a realm or a subset of users.
- **Rules skip Deactivated and Deleted users.** They do evaluate against Locked Out,
  Staged, Suspended, Password Reset, and Pending User Action.

### Evaluation timing

Rules run on user create and profile update, not on a schedule you control, and not
synchronously with your API call. After changing a rule or an attribute, expect a
delay before membership reflects it. Do not write a tight poll loop against group
membership to confirm a rule fired — read the System Log, or accept the lag.
`[unverified]` — the precise trigger set and latency are not published.

## Okta Expression Language in rule conditions

The condition language — what a rule may contain (and the documented
`Arrays.*` contradiction), the `isMemberOf*` family and its cross-source name
matching, null / status / date handling, design rules, and how this repo's
evaluator computes a condition safely — lives in the **`okta-expression-language`**
skill: `references/group-rules.md` for writing and debugging a condition,
`references/unbound-evaluator.md` for client-side evaluation.

Two facts this file's attribution model depends on, stated here so it stands alone:

- Evaluating `isMemberOf*` client-side needs the user's **complete** group list
  across all sources; a group missing from the list reads as a confident "not a
  member". `[verified: shared/membership/groupContext → groupContextOf]`
- Tenant-authored regexes never reach `RegExp`; `isMemberOfGroupNameRegex` runs
  through the linear-time engine in `shared/rules/safeRegex` (ADR-0002).

## Rule impact: blast radius before a change

Before deactivating, deleting, or editing a rule, establish who it currently feeds.

1. `GET /api/v1/groups/rules/{ruleId}` — the current condition and targets.
2. For each target group id, `GET /api/v1/groups/{groupId}?expand=stats` — identity
   and exact size.
3. For each target, walk members with `expand=group-rules` and keep those whose
   embed names this rule.

Members attributed to **this rule only** are the ones the rule holds up on its own.
Members also attributed to another rule, or added manually, are unaffected by
anything done to it.

That population is **not** "who loses access" — the verb decides what happens to
them, and only deleting the rule can take anybody out of a group. Deactivating
leaves every one of them a member, merely no longer explained by any rule.
`[verified: shared/membership/ruleImpact → classifyGroupImpact returns
heldSolelyByRule / unaffected, and never a set named for access loss]`

Two facts that change the answer, and are easy to get backwards:

- **Deactivating a rule does not remove existing members.** Access persists until
  something else removes them. A "what breaks" report that assumes retraction
  overstates the impact.
- Consolidating rules requires the **union** of target groups, and the union must
  still respect the 100-target and 50-character-name limits.
  `[verified: shared/rules/consolidation]`

### Three verbs, three outcomes — deactivate, delete-keep, delete-remove

Deactivate and delete are not two shades of the same action; delete itself
branches on a query parameter, and only one of the three outcomes below is
reversible:

| Verb                                                             | What happens to existing members                                                                                                                           | Reversible?      |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `POST .../lifecycle/deactivate`                                  | Kept — they remain group members, now unexplained by any rule                                                                                              | Yes — reactivate |
| `DELETE .../{ruleId}` (no `removeUsers`, or `removeUsers=false`) | Kept — they remain group members, **and the rule is gone**, so the "unmanaged member" state is permanent unless something else re-adds or re-explains them | No               |
| `DELETE .../{ruleId}?removeUsers=true`                           | Removed — every member the rule was managing is taken out of the target group(s) as part of the delete                                                     | No               |

`removeUsers` is an optional Boolean query parameter on the delete operation;
it defaults to `false` when omitted. `[docs: DELETE /api/v1/groups/rules/{ruleId},
github.com/okta/okta-management-openapi-spec — parameter removeUsers, type
boolean, default false, "If set to true, removes users from groups assigned
by this rule"]`

Both delete branches are **irreversible** — unlike deactivate, there is no
lifecycle call that undoes a delete. The distinction that matters before
running one: deactivate and delete-keep both leave the same people in the
group (the only difference is whether the rule still exists to potentially be
reactivated or edited); delete-remove is the only one of the three that
actually changes who is in the group. A "blast radius" report that treats
delete as symmetric with deactivate — or that treats the two delete branches
as the same call — understates what is about to happen.

## Sources

- Groups API — https://developer.okta.com/docs/reference/api/groups/
- Group Rules API —
  https://developer.okta.com/docs/api/openapi/okta-management/management/tags/grouprule
- Group rules concepts —
  https://help.okta.com/en-us/content/topics/users-groups-profiles/usgp-about-group-rules.htm
- Group rule limitations and restrictions —
  https://support.okta.com/help/s/article/okta-group-rule-limitations-and-restrictions
- Okta Expression Language —
  https://developer.okta.com/docs/reference/okta-expression-language/

See `request-optimization.md` for the attribution embed's contract,
`system-log.md` for membership change history, and `recipes.md` for these composed
into reports.
