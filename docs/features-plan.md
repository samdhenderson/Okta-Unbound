# Features plan (living)

Start here to scope or pick up **new feature** work (as opposed to maintainability
work, whose 2026-07 overhaul is complete — see `CLAUDE.md`). This is
a living catalog: add ideas, check items off, record why something was parked so it
isn't re-litigated.

The single fact that reshapes everything: **the write surface is narrow and the session
is single-tenant**. Today the app can `suspend`/`unsuspend` users,
`resetPassword(sendEmail=true)`, add/remove group members, run bulk group ops,
`activate`/`deactivate` rules, **create / delete group rules** (Feature A4 — zod-validated,
via the safe create → activate → retire sequence), and a **single-user
profile write** (`POST /api/v1/users/{id}`, sparse patch, gated on schema mutability and
mastering, predicted, audited and undoable). A rule's **name and target groups** are
edited in place (`PUT /api/v1/groups/rules/{id}` through `useRuleTargetWrite`, re-read and
changed-since guarded, undoable). Its **condition** is written in the Rule Builder
([rule-builder.md](./rule-builder.md)), which creates rules and saves name and target edits;
saving a changed condition onto an existing rule waits on the `putAcceptsExpressionChange`
live-org check. It still has **no** bulk profile write, no
user `activate`/`reactivate`, no app-push writes, and no policy
ops. Every API call targets one browser tab's Okta session — two
tenants at once is impossible. See [architecture.md](./architecture.md).

**Ground rules for every feature below** (the code must satisfy these):

- All Okta traffic goes through the `ApiScheduler` path — never a direct
  side-panel→content call. Bulk jobs loop through it (5 concurrent, cooldown at 10%
  quota). ([architecture.md](./architecture.md))
- Odyssey tokens only (no raw hex); shared components only (no hand-rolled
  `button`/`input`/`select`/`textarea`); `Modal` for every overlay (role/trap/Esc).
  ([design-system.md](./design-system.md), [components.md](./components.md),
  [ux-guidelines.md](./ux-guidelines.md))
- Validate every new Okta response with zod at the boundary (no new `any`).
- No raw `console.*`; never log tokens/bodies/PII ([development.md](./development.md)).
- **Every mutation audits, and every destructive mutation confirms.** Capture prior
  state so undo can _restore_, not just log. Components < ~300 lines; logic in hooks.
- Document exports with TypeDoc.

Status legend: `[ ]` todo · `[~]` partially done · `[x]` done.

---

## Reuse map (build on these, don't reinvent)

| Need                                    | Reuse                                                              | Path                                                         |
| --------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------ |
| Bulk loop + per-item error capture      | a `BasketVerb` on the shared run flow; `membershipRuns`, `misses`  | `selection/verbs/`, `components/selection/run/`              |
| Progress UI (count / % / ETA / cancel)  | `ProgressContext` + `ActivityBar`                                  | `contexts/ProgressContext.tsx`, `components/ActivityBar.tsx` |
| Multi-select state (survives filtering) | `useGroupSelection`, `Checkbox`                                    | `hooks/useGroupSelection.ts`                                 |
| List entry (paste/search → chips)       | `Textarea`, `Input`, `SelectionChips`, `ComparisonSearchPhase`     | `components/shared/`, `users/comparison/`                    |
| Confirm / destructive gate              | shared `Modal`                                                     | `components/shared/Modal.tsx`                                |
| Audit + undo                            | `logAction`, `logBulkRemoveAction`, `AuditLogViewer`               | `shared/undoManager.ts`, `components/AuditLogViewer.tsx`     |
| Prior-state capture + restore           | `logProfileUpdateAction`, `useUndoAction` (drift-checked rewrite)  | `shared/undoManager.ts`, `hooks/useUndoAction.ts`            |
| Rule read + write                       | `getGroupRulesForGroup`; `ruleWrites` (create/delete/(de)activate) | `groupDiscovery.ts`, `hooks/useOktaApi/ruleWrites.ts`        |
| Population diff (who gains/loses)       | `classifyGroupImpact`, `summarizeRuleImpact`                       | `shared/membership/ruleImpact.ts`                            |

> The model for a bulk write is no longer a self-contained operation with its own
> confirm: it is a verb on the shared write flow (`docs/selection-verbs.md`,
> `docs/adr/0026-one-write-flow.md`). The group page's **Remove deprovisioned**
> (`selection/verbs/groupCleanupVerb.ts`) is the reference for a one-off one: it
> measures before it confirms, keeps one aggregate History entry and an
> `AuditLogEntry`, refuses an `APP_GROUP`, paces every DELETE through
> `runOperation`, and reports every member it did not remove by typed reason.

The two primitives worth building **once** and reusing across C/D:

- **`BulkTargetList`** — **built** (`components/shared/BulkTargetList`,
  `hooks/useBulkTargetList`, `hooks/bulkTargets`), first used by the group page's Add
  dialog (_Paste a list_). Paste → distinct entries and the exact cost stated before a
  request → one `search=profile.login eq` per entry through the scheduler (query withheld
  from the request log, since pasted identifiers are PII) → removable chips. Misses
  shaped like an email are offered a separately priced `search=profile.email eq` pass; an
  email two people share is flagged, never picked; every unresolved entry stays on screen
  with its reason (not found, cannot be looked up as typed, Okta did not answer, not
  looked up). Capped at 200 entries per paste, refused whole above it. CSV import and
  **saved named lists** are not built: a saved list would persist PII, and needs its own
  decision on retention before it is.
- **`PreflightSummary`** — "N will change · M skipped · why", shown before any write.
  Nothing mutates until the admin has seen it. This is the biggest trust win.

---

## Catalog (ranked by impact ÷ effort)

| Feature                                | Effort | Impact   | Verdict                          |
| -------------------------------------- | ------ | -------- | -------------------------------- |
| A. Orphan/Clutter + Rule Consolidation | M      | High     | `[~]` Partly withdrawn (A2, A4)  |
| B. Rule Impact Preview                 | L–M    | High     | `[x]` **Shipped**                |
| C. Bulk Attribute Editor               | M      | High     | `[ ]` Single-user editor shipped |
| D. Bulk Lifecycle Console              | M      | Med–High | Fast follow                      |
| E. Group Push deploy                   | H      | Med      | Parked                           |
| F. OEL Sandbox (full)                  | H      | Med      | Superseded by the Rule Builder   |
| G. Policy Migrator                     | XL     | Med      | Rejected (single-tenant block)   |
| H. Clause-level rule explainer         | S–M    | High     | `[x]` **Shipped**                |
| I. Qualification check                 | M      | High     | `[x]` **Shipped**                |
| J. Rule Builder                        | L      | High     | `[x]` **Shipped** (fact-gated)   |
| K. Apps › Profile mapping editor       | L      | High     | `[ ]` Surface declared           |
| L. Policies › App sign-in expression   | L      | Med      | `[x]` **Shipped** (fact-gated)   |
| M. Access Trace                        | L      | High     | `[ ]` Spec'd; waits on N         |
| N. Evaluate Identity Engine EL         | M      | High     | `[ ]` Needed by M                |
| O. Apps › Assignment profiles          | L      | High     | `[x]` Profiles pane + add verb   |
| P. Find users by attribute             | M      | Med–High | `[ ]` Home row withdrawn         |
| Q. Assign ticked apps to ticked people | M      | Med      | `[ ]` Basket verb, not built     |

---

## Shipped (A + B + H + I + J)

**A. Orphan / Clutter Remediation + Rule Consolidation — flagship** `[~]`
All four sub-features landed. Two have since been **withdrawn** — A1 and A3 were
deleted in the 2026-09-12 Groups-tab cull — and the two that remain, A2 and A4, are
still shipped. The _why_ for those two is captured in the code's doc comments.

- **A1 — Cleanup triage** — **withdrawn 2026-09-12.** The **Cleanup** panel and its
  `analyzeClutter` scoring were deleted with the rest of the Groups tab's inline
  panels: a 0–100 review score fused from four unrelated signals was a number no
  admin could act on, and the rung it lived in was being reduced to browsing and
  export. Nothing replaced it; the classifier is gone, not parked.
- **A2 — Membership-source insight** (`useGroupSource` +
  `shared/membership/groupSource.ts`): per-group "why does this exist / who feeds it" —
  feeding rules, app-push targets, and a gated manual-vs-rule split. Read-only, and it
  lives in the Group Detail view pushed from the groups list.
- **A3 — Group merge** — **withdrawn 2026-09-12.** The merge wizard, its hook and its
  planner were deleted: it was the only verb on the groups rung that changed entity
  state with no symmetric undo, and the partial-failure hole `D-100` recorded made
  "reversible" a claim the code could not keep. Consolidating memberships is not an
  operation this extension offers.
- **A4 — Merge duplicate rules** (`rules/DuplicatesRung` + `rules/DuplicateSetCard` +
  `hooks/useRuleMerge` + `hooks/ruleMergeRun` + `shared/rules/duplicateSets` +
  `shared/rules/ruleMerge` + `shared/rules/consolidation`). **View duplicates** on the
  rules strip pushes the Duplicates rung: one card per set of rules sharing a
  condition. A set is **mergeable** only when its rules share the parsed expression
  _and_ their exclusions; a set that shares the condition but not the exclusions is
  shown with the exact difference and offers no merge. On a mergeable set the reader
  picks the **kept** rule (default: the active one, then the oldest, with the reason
  on the row) and may **rename** it; the name is checked as it is typed (blank, over
  50 characters, or another loaded rule's name) by the same `renameBlock` the planner
  runs. The merge re-reads every rule, refuses on any change, then saves the union of
  target groups (and the new name) onto the kept rule **in place** — pause → `PUT` →
  resume — and retires each other rule (deactivate → `DELETE` without `removeUsers`),
  every write through `runOperation`. The confirm is `danger`, because retiring is not
  undoable. A retirement Okta refuses or does not confirm is named in the results with
  a **Retry retiring** follow-up that touches only those rules. Recorded as a
  non-undoable `CONSOLIDATE_RULE` history entry carrying the kept rule's old and new
  names, and a `merge_rules` audit entry. The earlier create-a-replacement-and-retire
  flow (`RuleConsolidationModal`, `useRuleConsolidation`) is deleted; its legacy
  history records stay readable.

**B. Rule Impact Preview** `[x]` — _"which members does only this rule account for?"_
Answered before the admin commits, read-only, no EL interpreter. Pure population-diff
engine `shared/membership/ruleImpact.ts` (one rules listing + one member fetch per target
group, all on the scheduler path — no per-member fan-out). Each `RuleCard` gains a
**Preview Impact** action, and rule deactivation is now **gated** behind an impact-aware
confirmation (`RuleImpactModal`) that lists the members only this rule accounts for.
Deactivating removes nobody: those members stay in the group, no longer explained by any
rule. Only deleting with `removeUsers=true` removes members (the app's delete omits it).
See "Three verbs, three outcomes" in `.claude/skills/okta-api/references/groups-and-rules.md`.

**H. Clause-level rule explainer** `[x]` — _"why isn't this person in that group?"_
`shared/rules/explainExpression.ts::explainRuleExpression` walks the same AST
`ruleEvaluator` evaluates and returns a **tree** (`ConnectiveNode`/`LeafClauseNode`),
not a flat clause list — an `&&`/`||` group is a node with its own Kleene verdict and
`decidedByChildIndices`, not a leaf carrying "alternatives". The shared `ClauseLedger`
family (`docs/components.md`) renders it; `MembershipRuleEvidence` and the comparison
surfaces are the adopters, and so is `rules/RuleDetailView.tsx` once a subject is in
scope (item I). Group-membership functions, including
`isMemberOfGroupNameRegex`, resolve once a caller supplies the user's complete group
list (ADR-0001, ADR-0002); a clause the evaluator still cannot resolve renders
`not-evaluated` with a reason code, never a fail.

**I. Qualification check** `[x]` — _"would this user qualify?"_ One engine
(`shared/membership/qualification.ts` over the lifted `ruleAssessment.ts`), one
subject path (`loadQualificationSubject`: the validated user plus their complete
group list as one two-leg plan), two reports (`qualification/RuleUserReport`,
`GroupUserReport`), four entry points: the rule rung's _Check user_ (2 requests),
the user rung's _Check rule_ (0) and _Check group_ (0 beyond the group
search), the group rung's _Check user_ (2). The verdict is a full
qualification — condition, exclusion list, rule status, already-member per target —
never the condition alone (ADR-0010, `docs/claims.md`).

**J. Rule Builder** `[x]` — _"write the rule, and know who it catches before it saves."_
Supersedes F. The spec is [rule-builder.md](./rule-builder.md) (ADR-0014, ADR-0015); what
stays withheld until a live-org check is the facts list there. Spin-offs are parked below.

---

## C. `[ ]` Bulk Attribute Editor — safeguarded profile write (single-user editor shipped)

Mass-edit one profile field (department rename, title change) across many users, without
fighting externally-mastered (AD/HR) profiles.

The schema facts were banked first:
`getUserProfileSchema` → `cacheKeys.userSchema`, with `oktaUserSchemaPropertySchema`
capturing `mutability`, `required`, `type`, `enum`/`oneOf` and the `master` block — the
mastering signal this feature's differentiator turns on.

**The single-user inline editor has since landed**, which is most of this item's
machinery. What exists today:

- The write itself — `updateUserProfile` (`POST /api/v1/users/{id}`, sparse patch,
  zod-validated response) plus `getUserRaw`, in `useOktaApi/profileOperations.ts`. Its
  result is **three-state**: `saved` / `failed` / `unknown`, where `unknown` means the
  write may have applied and must never be shown as a failure.
- The per-attribute gate — `components/users/profileEditability.ts`: schema
  `mutability`, per-attribute `master.type`, account-level
  `credentials.provider.type`, and a value-type gate, each lock naming its reason.
- The prediction — `shared/membership/blastRadius.ts`, a pure zero-API engine
  answering "what does this edit do to their group access?": `added`, `removed`, or
  `not-predicted` carrying a `WithheldReason`. It asserts or withholds, never hedges
  ([claims.md](./claims.md)).
- The capture and the restore — `logProfileUpdateAction` with PII caps, and
  `useUndoAction`, the repo's **first undo executor**: re-read, refuse on drift, write
  the prior values, record a linked entry of its own.
- One hook, both surfaces — `useProfileEdit` drives the Profile pane and each column
  of the two-user Compare view.

**The gate is per-attribute, never a curated allow-list.** `login` is editable when
Okta masters the account; the mastering signal locks exactly the accounts where a write
would be overwritten or is not ours to make, which is a narrower and more accurate lock
than a blanket deny.

**The cohort source exists.** The Group Detail Members tab is the
shared member explorer with search, source pills and attribute/MFA filters, and the
Insights tab reports the attribute spread over _every_ browseable attribute with
outlier values marked. That gives the bulk editor a better cohort than paste-and-resolve
ever would: **the filtered set on screen**, entered from Insights → attribute spread →
pick an outlier value → "Normalize N users". Paste/search cohort resolution stays a
fallback for users who are not in one group, not the primary entry point.

What remains for the bulk build:

- **Cohort resolution** — the Members tab's active filter as the primary source;
  paste/search → resolved chips (reusing `BulkTargetList`) as the fallback.
- **Preflight over many users** — one `PreflightSummary` running the existing
  per-attribute gate across the cohort (N updatable / M skipped-locked + reasons,
  capturing old values), then a confirm modal restating the counts.
- **The run** — bulk loop + `ProgressContext` on the scheduler path, with live progress.
- **Results** — updated / skipped / failed summary plus **CSV export** (every cell
  through `csvUtils.escapeCSV`) and the audit entry.
- _Enhancement:_ value **templating** (find-replace / derive-from-existing) with a
  per-user before→after table.
- Done when: an admin can change one field across a resolved cohort, locked profiles are
  auto-skipped with reasons, the change is previewed/confirmed/audited/undoable, green.

**Two hard blockers, both of which must be closed inside the bulk commit:**

1. **Sparse-patch merge behaviour is unverified.** `POST /api/v1/users/{id}` has not
   been checked against a real org, and it is marked `U` in the `okta-api` index.
   Confirm it _before_ fanning the write out across a cohort; the fallback (send the
   full profile, strip everything not `READ_WRITE`) is one function body in
   `profileOperations.ts`. **This one needs a live org — it cannot be closed from the
   repo.**
2. **The undo history cap breaks naive bulk logging.** `undoManager.ts` sets
   `MAX_UNDO_SIZE = 50`, so one entry per user means an 80-user run evicts its own
   early entries and most of the run stops being revertable. Bulk needs **one
   run-scoped entry** holding per-user before-values, which means a new `ActionType` —
   and the forcing function is deliberate: `NOT_UNDOABLE` is an exhaustive `Record`,
   not a `switch` with a `default:`, so adding the member **is a compile error until
   someone writes down what undoing it means**. The existing caps (25 attributes ×
   1024 chars) are per _entry_, so a run-scoped entry needs its own cohort cap —
   over-cap users recorded but marked unrestorable, never silently truncated.

**The bulk write needs its own plan, agreed before any code.** The single-user write
covers one user, from a field the admin is looking at. This is the first **many**-user
write, driven by a client-side filter the admin cannot audit row by row. That plan has
to answer: what the confirm shows (exact `from → to` per user, capped and paginated);
cancellation semantics mid-run; what lands in the undo log; and the hard refusal —
**never write an attribute a feeding rule reads without naming the rule and the
membership change it would cause.**

---

## K. `[ ]` Apps › Profile mapping editor — the sentence editor on a mapping's value

_"What does this attribute get, from where, and what changes if I edit it?"_ Edit one
property's mapping expression with the sentence editor, on the `profileMapping` surface
(`cond ? use : else`). The lens already projects a value surface
([rule-expression.md](./rule-expression.md), ADR-0016). The save is a named verb that
emits text patches (ADR-0014).

- **Reads.**
  - `GET /api/v1/mappings?sourceId=&targetId=` lists the mapping between the app and a user
    type. There is one mapping per direction.
  - `GET /api/v1/mappings/{id}` returns one mapping's `properties`, each with an
    `expression` and a `pushStatus`.
  - The app user schema, `GET /api/v1/meta/schemas/apps/{appId}/default`, types the app
    side. Read by `appProfileOperations.getAppUserSchema` (feature O), cached under
    `cacheKeys.appUserSchema`; its shape is recorded in the okta-api skill. The Okta→App
    direction is already read by `getOktaToAppMappings` — reuse it, and add the App→Okta
    list beside it.
  - The Okta user schema (`getUserProfileSchema`, cached under `cacheKeys.userSchema`)
    types the Okta side.
- **Cost per open, both directions:** six requests, or five when the user schema is
  cached:
  - two list calls, one per direction;
  - two mapping reads;
  - one app-schema read;
  - one user-schema read, unless it is cached.

  `sourceId` and `targetId` take an app instance id or a user type id. Naming the default
  user type costs one more request, `GET /api/v1/meta/types/user`, unless the app id alone
  narrows the list. That is the `mappingListByAppId` fact below.

- **Write.** `POST /api/v1/mappings/{id}` with
  `{ "properties": { "<attr>": { "expression", "pushStatus" } } }`. Okta's spec
  describes this as a partial update (okta-expression-language skill, `profile-mappings.md`
  §10). Okta's spec removes a mapping by sending `null` for both fields. No code here
  calls this endpoint, and the okta-api skill's endpoint index marks `/api/v1/mappings`
  `U`.

  The verb:
  - re-reads the mapping, and refuses `changed-since` if the property's `expression` or
    `pushStatus` changed;
  - posts that one property;
  - records the prior pair, so undo can restore it.

  The confirm states three things:
  - Okta applies a mapping when the Okta profile next updates, not when the mapping is
    saved;
  - **Create only** (`DONT_PUSH`) does not re-evaluate the expression for existing users;
  - which group rules read the Okta attribute an App → Okta mapping writes
    ([product.md](./product.md), Unbind bar rule 4).

- **Surface constraints** (okta-expression-language skill, `profile-mappings.md`).
  - **Bindings depend on direction.** `user` is bound only Okta → App, and `appuser` only
    App → Okta. `source` works in either direction, and so does another app's profile,
    which is read by that app's name (`google.nameGivenName`). Today
    `SURFACES.profileMapping` declares `user`, `appuser`, `app` and `source` together, and
    Okta has no `app` binding in a mapping. Before the surface is offered, it is split by
    direction, and `app` is replaced by the app-name binding.
  - **`Groups.contains`, `startsWith` and `endsWith` are refused.** Okta says they "can't
    [be used] with property mappings", and the surface already refuses them as
    `group-claims-only`. The `String.*` functions stay offered: "All functions work in UD
    mappings."
  - **Undocumented functions are not offered here.** `String.endsWith` and
    `isMemberOfAnyGroupName` are never offered off `groupRule`, because
    `sentence/availability` holds their facts for group rules only. Okta's matrix makes no
    statement about `isMemberOf*` in a mapping, so the surface refuses it or gates it on
    `membershipInMapping`.
  - **The result is the target attribute's type.** For an enum target, every branch must
    produce a legal value, or the app assignment fails.
  - **The Okta side reads the default user type's schema.** A mapping onto a custom user
    type reads its types as `unknown`, never as the default type's.
- **Open facts.** All pending. They take the shape of `ruleConditionFacts` (question,
  gates, `howToVerify`, state) and live in a module of their own.
  - [ ] `mappingPostIsPartial`: does a `POST` that names one property leave every other
        property as it was, and store the `expression` byte for byte? Gates Save.
  - [ ] `mappingNullClearsTarget`: does an expression that evaluates to `null` clear the
        target? From a SAML IdP, Okta keeps the old value instead. Gates the confirm's line
        on a `null` branch.
  - [ ] `mappingExpressionLengthLimit`: what is the maximum expression length, and is it
        counted in characters or bytes? Gates the length lint as a blocker.
  - [ ] `appuserSpellings`: does Okta accept `appUser.` and `appuser.` alike? Gates
        reading `appUser.` as the `appuser` source.
  - [ ] `membershipInMapping`: does Okta accept `isMemberOf*` in a mapping? Gates
        membership rows.
  - [ ] `mappingListByAppId`: does `sourceId={appId}` or `targetId={appId}` alone
        return that app's mapping? Gates the cost quote that leaves out the user-type
        read.
- Done when: an app's detail rung opens one property's mapping as sentences in either
  direction. Save is offered only once `mappingPostIsPartial` is verified, and Copy is
  always offered. The save is preflighted, confirmed, audited and undoable.

---

## L. `[x]` Policies › App sign-in rule custom expression — read and draft

**Shipped.** The `oie` dialect, and the `appSignIn` and `accountManagement` surfaces chosen by
the policy's `_embedded.resourceType` ([rule-expression.md](./rule-expression.md#surfaces-and-dialects)).
A rule's custom expression reads as sentences on the Policies tab, with a draft to copy. There
is no write affordance. Grammar Okta leaves open is settled by SpEL. An independent review
against Okta's and SpEL's docs found 14 gaps before merge, and all are closed:

- the full `isMemberOf`/`getGroups` criteria grammar;
- SpEL's case-insensitive keywords, `''` escape and collection operations;
- the `within*` tests and custom device properties;
- the account management policy's `accessRequest`;
- two readings that had stated a wrong meaning: a list containing a list, and text ordering.

The four facts below, plus `oieListReceiverAccepted` (gating **is one of**), stay pending in
`ruleConditionFacts`. The user schema is read once, cached, only when a custom expression is
on screen, so that `contains` reads by its attribute's type.

**Kept as written, by design** (each a named island, never a guess):

- the conversion functions `toInteger`, `toNumber` and `parseCountryCode`;
- `getLinkedObject`;
- the time functions other than `within*` (`DateTime.now()`, `parseUnixTime` and the like);
- SpEL's number suffixes and hex (`60L`, `0x3C`);
- typed EDR signals (`device.provider.<vendor>.*` reads untyped).

The other expression surfaces are separate items: IdP routing, Office 365's
`request.userAgent`, password blocked words, and token claims. So are showing a rule's action
and its structured conditions on the tab. Evaluating an expression against a user is item N.

The original scope follows.

_"What does this rule's custom expression require, in words?"_ Show an `ACCESS_POLICY`
rule's `conditions.elCondition.condition` as sentences, and draft a changed one to copy.
**Read-and-draft first.** Any write onto a policy rule needs its own ADR and the
`security-logging-reviewer` review before code, because a sign-in rule decides who
reaches an app.

- **Reads.** This extension's `AuthPoliciesTab` already reads policies on `main`, through
  the scheduler:
  - `GET /api/v1/policies?type=ACCESS_POLICY` (`listPolicies`, Link-paginated at 200);
  - `GET /api/v1/policies/{id}/rules` (`getPolicyRules`), the first time a `PolicyCard`
    is expanded.

  `oktaPolicyRuleSchema` keeps `conditions` as `unknown`. This feature narrows
  `elCondition.condition` with zod to a string, or absent.

- **Cost.** Zero new requests: the tab already spends `ceil(policies / 200)` list calls and
  one rules read per policy opened.
- **Needs an `oie` dialect** (ADR-0016, Consequences):
  - the projection reads method calls (`s.toLowerCase()`) and `user.profile.` paths;
  - the parser reads the `user.isMemberOf({...})` criteria map;
  - `SOURCE_IDS` gains the context objects `security`, `device` and `session`, and `user`
    gains its top-level properties (`user.id`, `user.status`, …);
  - `oie` writers are filled;
  - a surface is declared `oie`, with a `boolean` result.
- **Surface constraints** (okta-expression-language skill, `identity-engine-policies.md`):
  - **Connectives.** The writers emit `&&` and `||`, and parenthesise every mix of the two:
    Okta documents no precedence.
  - **What Identity Engine EL does not document.** `?:`, `matches` and `[i]` are read as
    written and never offered. `startsWith`, `stringSwitch`, `append` and `join`
    are not offered either.
  - **Case.** String operations are case-sensitive.
  - **Group names.** In an `isMemberOf` criterion, `group.profile.name` with no `operator`
    is starts-with, and the `oie` projection reads it that way, never as an exact match.
  - **Versions.** A version string compares with `versionGreaterThan` or
    `versionLessThan`. `<` and `>` compare it as text.
  - **The rest of the rule.** The rule's other conditions (people, network, device,
    platform) still apply. The sentence states the custom expression, never the rule's
    whole verdict.
- **Open facts.** All pending, in the same shape as `ruleConditionFacts`.
  - [ ] `signInDeviceProfileAccepted`: does Okta accept `device.profile.*` in an app
        sign-in rule? The Identity Engine reference allows it in federated claims only,
        while Okta's help uses it in sign-in rules. Gates offering device rows.
  - [ ] `signInNullOutcome`: what does a `null` property or a thrown exception do to the
        rule: no match, deny, or an error? Gates the line that states what a missing
        attribute does.
  - [ ] `signInExpressionLengthLimit`: what is the maximum length, and in what unit? Gates
        the length lint.
- Done when: an expanded policy rule shows its custom expression as sentences, or as
  written with each island's reason. Drafting returns text to copy. No write affordance
  renders.

---

## M. `[ ]` Access Trace — why can, can't, or what is asked of this user on this app

_"Why does this user get this app, and what does it ask of them?"_ A read-only trace in
four steps: assignment, the app's authentication policy, its rules in priority order,
and the winning rule's demand. Owning spec: [access-trace.md](./access-trace.md).
Decision: [ADR-0021](./adr/0021-access-trace-resolver.md) (Proposed).

- **Depends on items L (shipped) and N.** L reads a custom expression, and N evaluates
  it against a user, so a custom expression is evaluable from day one. L's open facts
  (`signInDeviceProfileAccepted`, `signInNullOutcome`) gate which conditions the trace
  reads. Device assurance and authentication context stay named-`unevaluable`.
- **Scope.** Identity Engine only: a Classic org gets a stated "not supported on
  Classic". It covers the app's authentication policy; the global session policy is
  not traced, and the result says so.
- **Reads.** At most about five cold requests, all through `coreApi`: the user and
  complete groups, the app, its granting groups, the direct assignment, the policy and
  rules (a new 403-aware `readPolicyRules`), and one cached `/zones` read. A refusal is
  not cached and is not an error banner.
- **Surfaces.** A **Trace access** verb on the user rung plus **Why?** on each app row,
  and **Trace for a user...** on an Apps-tab row. The Policies-tab proposal is parked,
  not committed.
- **Home's row.** Home's Check app access task (every path in, or the clause that
  blocks) left with the Ask card on 2026-12-02. When the trace ships, it returns as a
  Users task row with a user chooser, and a "With <user>" row on Apps, landing on the
  trace as a `check` on the user `NavigationIntent` (`check: { kind: 'app', id }`),
  the way Check group and Check rule land. The Ask card's path assessment
  (`ask/accessPaths.ts`) and `readAppUser` are recoverable from git at that change.
- Done when: for a user and an app on an Identity Engine org, the trace states the
  assignment, the policy, each rule's status, and the winning rule's demand, or names
  the step that withholds and why. No copy hedges, and no gate reads a string.

---

## N. `[ ]` Evaluate an Identity Engine custom expression against a user

_"Does this sign-in rule's custom expression hold for this user?"_ L reads an
`elCondition` into the dialect-neutral tree. The evaluator (`shared/ruleEvaluator.ts`) still
answers only Classic group-rule text. N evaluates the `appSignIn` tree, or the same AST with
Identity Engine spellings, with the evaluator's three-valued result. Access Trace (M) needs it.

- **User facts** resolve: `user.profile.*` (absent is `null`, as for Classic), the
  top-level properties, the methods L maps to catalog meanings, and `isMemberOf` criteria
  against the complete group list.
- **Request facts** (`security.*`, `device.*`, `session.*`) are never guessed. Each is
  either supplied as admin-set context (Access Trace's pills) or is `unevaluable` with a
  reason code.
- **`signInNullOutcome` gates** any verdict reached through a `null` read or a throw. Until
  it is verified, such a clause is `unevaluable`, never `no-match`.
- **Grammar** follows SpEL where Okta is silent, as L does. Runtime behaviour stays an Okta
  fact.
- Done when: every expression in `sentence.oie.corpus.test` gets a verdict or a named
  reason for a fake user, and the Classic suites are unchanged.

---

## O. `[x]` Apps › Assignment profiles — direct assignments a group could hold

_"Which of this app's individually assigned users already get, or would get, their
app profile from a group?"_ One app, on demand. The plan and its four PRs:
`docs/plans/assignment-profiles.md`. Built: the data layer and the analysis
(PR 3), and the app rung's **Profiles** pane with the **Add N users to group X**
verb (PR 4).

- **Code.** Reads: `hooks/useOktaApi/appProfileOperations.ts`
  (`getAppUserSchema`, `getOktaToAppMappings`, `prepareAssignmentScan`,
  `scanAssignmentProfiles`). Pure: `shared/appProfiles/` (schema and mapping
  normalisers, `comparableAttributes`, `checkMappedValue`, the scan reducers,
  `assignmentScanCost`) and `components/apps/profiles/` (`profileClusters`,
  `assignmentProfiles`, `profilesModel`). UI: `ProfilesPane` and its sections,
  state in `useAssignmentProfiles` (held by `AppDetailView`, so a scan survives a
  pane switch). Verb: `selection/verbs/addFitUsersToGroup` (a factory, ADR-0023).
- **Way in.** The Access health check _N users are assigned individually
  alongside groups_ links to the Profiles tab. Opening the tab reads the schema
  and mappings (no `/api/v1/apps` request) and shows the offer; the scan waits
  for _Scan assignments_.
- **What the admin sees.** Before: one sentence, _Scan assignments_ with its
  cost line, _What gets compared_ folded underneath. Scanning: four `RunSteps`
  lines, a `.motion-exempt` progress bar, the measured elapsed time; Cancel is the
  activity bar's. Stopped or failed: the reason, no result, the offer again.
  Results: _Scanned N min ago · Rescan_, one sentence counting every outcome, then
  _Already covered by a group_ (per group, with **Convert in Okta** — a link to
  the app's Assignments tab, built from the validated origin, `0oa` id and type
  key; nothing written), _One group away_ (per group, **Add N users to {group}**,
  or the refusal by type code inline), and _Can't move as-is_ collapsed (near
  groups with the diff and "No add offered: joining changes their …", the no-fit
  clusters, anyone not compared). A withheld alignment shows its reason and the
  clusters only.
- **Add N users to {group}.** Preflight: the group read fresh (`not-allowed`
  unless `OKTA_GROUP`, a missing type included), then its members and the apps it
  assigns (`GET /api/v1/groups/{id}/apps`, a `group-app` walk). Users who joined
  since the scan are dropped and counted (`nothing-to-do` when all did); every
  other app the group assigns is named, or the list is said to be unreadable.
  Danger confirm: _Their {App} profile does not change yet: the direct assignment
  still holds it. Convert it in the Admin Console afterwards. This can't be undone
  from here._ One PUT per user through `runOperation`, one
  `BULK_ADD_USERS_TO_GROUP` audit entry naming the confirmed users. A write marks
  the scan stale: the result stays, every add is withheld until a rescan.
- **What gets compared.** Every app attribute except:
  - `user-personal` — `scope: SELF`; no group can set it. The only attribute
    excluded for what it is.
  - `unknown-scope` — a scope that is neither `SELF` nor `NONE`.
  - `unsupported-type` — an object, a reference array, or no type.
  - `expression-not-evaluated` — mapped by an expression the rule evaluator cannot
    walk (any user type's). A real parser and an allow-list, never `eval`.

  A **mapped** attribute is compared: a mapping is a default an assignment can
  override. Per user, the stored value is checked against what the user's type's
  mapping yields from their Okta profile (`expand=user` on the assignment walk —
  no extra request): `follows-mapping`, `differs-from-mapping` (with the push
  status), `unmapped`, or unchecked with a cause (`okta-profile-not-read`,
  `expression-not-evaluated`, `mapping-yields-null`). This applies to `PUSH`
  mappings as much as `DONT_PUSH`: Okta marks a hand-set value `manual` and
  neither imports nor mapping updates overwrite it until it is reset (okta-api
  skill, `apps-and-policies.md` § App user profiles).

- **Cost.** The preflight reads the schema (one `/meta` request) and the mappings
  (one `/mappings` list page, one read per Okta→App mapping) and spends **no**
  `/api/v1/apps` request. If nothing is comparable it stops there. Otherwise it
  reads the assignment counts (cached `cacheKeys.appAssignmentCounts`, else two
  `limit=1` probes). The scan is one plan, `Scan assignment profiles`:
  - an `exact` `/api/v1/apps` leg of `ceil(users/200) + ceil(groups/200)` pages,
    held to **40 a minute** (`maxPerMinute`, ADR 0022) at `low` priority;
  - a `/api/v1/groups` leg, one member walk per assigned group, raised to
    `atLeast <groups>` once the groups are read. Every assigned group is walked,
    not only those that set a compared attribute: `redundant` needs a user's
    complete assigned-group set.

  The before-scan sentence states pages and pace (`assignmentScanCost`), never a
  duration.

- **Outcomes**, per direct (`scope: USER`) user: `redundant` (the groups they are
  already in resolve to exactly their profile), `one-group-away` (joining one
  named group would, with the group's type so an `APP_GROUP` is refused, not
  offered), `near` (each match differs on one attribute, both values carried),
  `no-fit`, or `withheld` naming the attribute and cause. Exact clusters and near
  clusters (one attribute apart) are always shown.
- **Withholds.**
  - **The self-check.** Group resolution is a model: per attribute, the value of
    the lowest-`priority` group that sets it; the union for an array set to
    _Combine values across groups_; the mapping default when no group sets it.
    It is checked against every group-assigned user's observed profile. Any
    disagreement withholds every alignment verdict for the app, with the count;
    no group-assigned user to check against withholds them too
    (`no-group-evidence`). Clusters still stand.
  - `priority-unknown` — two groups set different values and Okta sent no
    ordering.
  - A cancelled or failed scan returns no data at all.
- **Cache.** In-memory `entityCache` at `TTL_SHORT` only: `appUserSchema`,
  `appProfileMappings`, `assignmentProfileScan` (user id, scope, comparable values,
  mapping checks, assigned-group member ids, and for a direct assignment only its
  login, first and last name and email — never a full profile).
- **Open facts (live org).** That `expand=user` embeds the user on every page;
  that a blank in a higher-priority group falls through to a lower one (the
  self-check withholds if not); whether a create-and-update mapping applies over a
  group assignment's value.
- **Conversion stays in the Admin Console.** No documented API converts a `USER`
  assignment to `GROUP`; the scan hands off, it never writes one.

---

## P. `[ ]` Find users by attribute — an org-wide attribute filter on the Users tab

_"Who in the org has department = Sales?"_ Home's Find users by attribute task (and,
with a user in use, Find users who share a value with them) left with the Ask card on
2026-12-02, because no page outside the card answered it: the Users tab searches names
and emails only (`q=`), and the Members pane's filter is scoped to one group.

- **Surface.** An attribute filter on the Users tab's list (attribute, exact value),
  run as Okta's `search=profile.<attr> eq "<value>"` through `coreApi.runOperation`,
  the same query the rule builder's preview already builds
  (`shared/rules/builder/preview/candidateSearch.ts`).
- **Entry point.** A `NavigationIntent` for the Users tab list carrying the filter,
  so a Home row lands on the answer in one press, as the Members pane's `memberFilter`
  does. The row returns under Users, and as "Find users who share a value with
  <user>" with a user in use (the subject's value prefilled, the attribute chosen by
  the reader).
- **Cost.** A user search is sized by the org, so it waits for a press
  ([ADR-0013](./adr/0013-an-ask-that-walks-nothing-org-sized-runs-itself.md)'s rule).
- Done when: a Home row opens the Users tab filtered to an exact attribute value, the
  result carries into the selection, and the walk is cancellable from the activity bar.

---

## Q. `[ ]` Assign ticked apps to ticked people — a basket verb

_"Give the new hire the apps the leaver had directly."_ A leaver's About picture
lists the apps they held as rows that tick into the basket, as the Applications list's
rows do, and the new-hire job (`docs/activity.md`) carries their groups to a new hire
through **Add to groups**. No basket verb carries apps: the basket can hold apps and
people together and nothing acts on the pair, so an app a leaver held directly (not
through a group) is copied by hand in the Admin Console.

- **Surface.** A `write` verb, `needs: ['user', 'app']`, on the shared run flow
  (`docs/selection-verbs.md`): _Assign these apps to these users_.
- **Preflight.** Reads each ticked user and each ticked app's sign-on mode, and states
  what it leaves out: an app whose assignment needs a profile the panel cannot fill
  (required app-user attributes), and a person already assigned. The run's cost is
  quoted from the preflight, never from the basket alone (ADR-0007).
- **Write.** `POST /api/v1/apps/{appId}/users` per pair through `coreApi.runOperation`;
  recorded in History, undoable as an unassign of the pairs it created.
- **Not in scope.** Group-sourced apps: a group the new hire joins grants its apps by
  itself, so copying those as direct assignments would duplicate the source.
- Done when: the verb appears once both partitions hold something, the confirm states
  the assignments it will make and those it leaves out with the reason, the run is
  recorded and undoable, and the new-hire job's docs name it beside Add to groups.

---

## Export and org-surface gaps

Three items that outlived the reporting push. Each is small, independent, and
blocked on a decision rather than on code.

- **Administrators export.** Every other entity has a clean paginated list
  endpoint; admin role assignments do not. The two routes are per-user role
  assignments (linear in user count — a real cost worth stating before it runs)
  and the newer IAM `assignees` API, whose response envelope has not been
  confirmed against a live tenant. Blocked on that confirmation, not on the
  descriptor: shipping a guessed envelope would put a wrong report in front of an
  admin, which is worse than not shipping one. Done when: `/api/v1/iam/assignees`
  is verified against a tenant, a zod schema pins the envelope, and the descriptor
  states its call cost up front like every other.
- **SAML IdP certificate expiry.** The IdP reader already returns the signing
  certificate's validity window, so "days until this IdP's certificate expires"
  falls out of a call the Export tab already makes. Worth surfacing because an
  expired IdP certificate takes an entire federation down with no warning. Assert
  or withhold applies: render the date and the days remaining from the response,
  never an inferred "probably fine". Done when: the IdP descriptor carries an
  expiry column and the value is absent — not zero, not a guess — when the
  response omits it.
- **`X-Okta-User-Agent-Extended` on content fetches.** Okta's convention for
  naming the client making a call, which shows up in the System Log and in
  support conversations. One header at the single fetch choke point
  (`content/apiRequest.ts`), so an admin reading their own log can tell this
  extension's traffic from the console's. Done when: the header is set once at
  that choke point, a test pins it, and `docs/security.md` records that it is the
  only request header the extension adds beyond XSRF.

---

## Known tech debt / follow-ups

Carried forward from the A/B build (surfaced while working, none blocking):

- **A4 live check (highest risk).** The merge's write order and refusals are pinned
  by `useRuleMerge.test.ts` (save before any retire, no delete after an unconfirmed
  pause, retry touching only the unretired rules, the rename in the `PUT` body), but
  the in-place `PUT` and the rename have not been exercised against a live tenant.
  The facts it rests on are typed, pending verification, in
  `shared/rules/ruleTargetFacts.ts`.
- ~~**A4 audit attribution.**~~ Resolved (`D-013b`): the current admin is resolved
  through `useOktaApi`'s `getCurrentUser()` facade. An unresolvable actor records
  `performedBy: null` with `actorResolution: 'unavailable'` rather than a fabricated
  placeholder.
- ~~**`RulesCache` stores `rawRules: []`.**~~ Resolved: `RulesCache` is gone. The org's
  rules come from one source (`loadOrgRules`) whose answer carries `rawRules`, and the
  impact engine reads the snapshot (`D-029a`).
- **`useGroupsLoader` mount-rehydrate races `loadAllGroups`** (characterized in its
  docstring) — relevant if A2 starts triggering loads.
- **Finish the eyebrow migration.** `Eyebrow` is the single uppercase section label,
  but nine files still hand-roll `uppercase tracking-*` — enumerate them with
  `grep -rl "uppercase tracking" src/sidepanel/components`. Mechanical and exempt from
  the plan-and-approval gate, but do it as its own PR: it is what stops the recipe drift
  returning, and each swap is a visual diff worth seeing on its own.
- **Dead-code pass over `src/shared/tabState/`.** `TabStateManager` writes
  `chrome.storage.local` directly, so the background's `saveTabState` / `loadTabState` /
  `clearTabState` message actions (`src/background/index.ts:244`–`300`) have no sender
  anywhere in the codebase — three validated message actions maintained for nobody.
  `RulesTab` is the module's only consumer while its `TabName` union spans every tab.
  While there: the lone `chrome.storage.sync.set` at `src/background/index.ts:326` has no
  reader either. Run `npm run knip` and remove what it confirms; removing a
  message action is a security-surface reduction, so review it as one.

---

## Detail-page layout contract adoption — pending migration

Users and Groups adopt the contract first. Both have:

- [x] **Groups** — the group detail view pushed from the list, with the header owning
      identity.
- [x] **Users** — the detail rung is now `UserActionBar` above three tabbed panes of one
      card (`UserDetailPanel`), the header describes the user (`userIdentity`), and
      `UserProfileCard` / `userProfileSections.ts` are deleted rather than restyled.

Four detail-page surfaces still need the `DetailSection` / `ActionBar` /
`EntityLink` / `Badge` contract (see [components.md](./components.md)):

- [ ] **Rules** (`src/sidepanel/components/RuleCard.tsx`) — hand-rolls an `<a>` with
      an inline `<svg>` instead of `OpenInOktaLink`; "THEN ADD TO GROUPS" chips are
      inert text that should be `EntityLink`s; uses `px-2.5 py-1` padding, which
      `docs/design-system.md` does not sanction; eyebrow uses `tracking-wider` where
      the contract settles on `tracking-wide`.
- [ ] **Apps** (`src/sidepanel/components/apps/AppListItem.tsx`) — expanded body is
      a bespoke 2-column grid of grey field tiles rather than `DetailSection`.
- [ ] **Policies** (`src/sidepanel/components/policies/PolicyCard.tsx`) — eyebrow
      uses `tracking-wider` where the contract settles on `tracking-wide`; bespoke body
      rather than `DetailSection`.
- [ ] **History** (`src/sidepanel/components/AuditLogViewer.tsx`) — **accessibility
      bug, highest priority**: row is a bare `<div onClick>` with no `role`, `tabIndex`,
      or `aria-expanded`, cannot be reached or operated by keyboard.

---

## Parked / rejected (rationale recorded so we don't re-litigate)

- **D. Bulk Lifecycle Console** _(fast follow)_ — paste users → suspend/unsuspend/
  reactivate + trigger reset/activation emails. Extends existing lifecycle ops; the
  "comms engine" is just Okta's built-in `sendEmail` flag. Only new bits:
  `lifecycle/activate` + `reactivate`. Reuses `BulkTargetList` + preflight from C.
- **E. Group Push deploy** — the extension only **reads** push mappings, and not
  even through a call of its own: `useGroupsLoader`'s `mappingsByGroup` derives
  them from the org snapshot's app-assignment records, at no request cost.
  Writing app group-push config is deep provisioning. High effort, parked.
- **F. OEL Sandbox (full)** — **superseded by the Rule Builder**
  ([rule-builder.md](./rule-builder.md)), which authors a condition against the
  evaluator's own parser and previews it against the org. The spin-offs below are
  what the builder deliberately leaves out.
- **Mover simulator** — "if this user's department changed to X, which groups would
  they gain and lose?" Needs the evaluator run against an edited copy of one user's
  profile across every rule, plus the same withheld-loss rule the builder follows. The
  builder's preview it would build on has shipped; parked, not yet scoped.
- **Rule from this group** — infer a builder draft's condition from a group's current
  members (the attribute values they share). Not the shipped **Create feeding rule**,
  which seeds only the group as the target. Inferring a condition from a population is a
  guess unless every member is checked against it; parked until it can state
  "matches all N members, and these M others".
- **Home row for the new-hire job** — _View a leaver's groups for a new hire_ (the chooser picks the leaver and lands on About's run of group removals) was built and withdrawn; About's _Latest group removals_ jump reaches the same selection. Revive the row from commit `61d48e61`.
- **Value picker** — suggest attribute values in the builder from the org's actual
  data. Needs a values source that is not a user cache at rest (PRIVACY.md); parked.
- **Rule health** — an org-wide report of rules that are `INVALID`, reference
  deleted groups, match nobody, or duplicate another. The builder's lint engine
  (`src/shared/rules/builder/lint/`) now exists to build it from; parked.
- **Name-based group clause preview** — built, withheld behind the pending
  `groupSearchCoversEveryType` fact: a group search finds the named groups and the
  preview reads their rosters, at most 50 per name ([rule-preview.md](./rule-preview.md)).
  Until the fact is verified those clauses get no candidates and stay `unevaluable`.
- **Exclusion editing** — add or remove `conditions.people.users.exclude` entries in
  the builder. The builder preserves exclusions and shows their count; editing them
  is a separate verb, parked.
- **Fragment recovery for unparseable text** — today text that does not parse is one
  island and never saves. Recovering the parseable fragments around the error would
  let visual mode keep working; parked behind the span parser.
- **appPolicy dialect** — superseded by L. Identity Engine EL is a `Dialect` on the
  catalog's surfaces, not a second dialect table (ADR-0016), and the Policies tab reads
  `ACCESS_POLICY` rules today.
- **G. Policy Migrator** — **rejected.** The single-tab session model cannot address two
  tenants at once, and policy ops are entirely absent. Would require a different
  transport plus persisted cross-tenant credentials, violating the never-persist-tokens
  principle ([architecture.md](./architecture.md)). This rejection covers _cross-tenant
  migration_ only. The single-tenant, read-only Policies tab (`AuthPoliciesTab`) and L
  are out of its scope.
