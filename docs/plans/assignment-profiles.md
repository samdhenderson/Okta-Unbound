# Assignment profiles — single-app analysis of direct app assignments

## Context

Admins accumulate **individual (direct) app assignments** whose per-assignment
attributes (the app-user `profile`: role, license, region…) duplicate what a group
assignment already gives — or would give if the person joined that group. Okta's
console can't show this. Goal: on **one app**, cluster direct assignments by
configuration (exact and near), and match each to the group assignments of that
app, so an admin can move people onto group-managed access.

Agreed constraints (from the conversation):

- **Single app, on demand.** No org-wide sweep, no background job.
- **Apps budget is 100/min, warning at 90.** The scan paces itself at **≤40
  `/api/v1/apps` requests per rolling minute**, leaving ~45 for everyone else
  before the warning (scheduler already cools down at warningThreshold − 5 = 85).
- Apps-family cost per scan = `ceil(appUsers/200) + ceil(appGroups/200)`;
  everything else runs in other families (`/meta`, `/mappings`, `/groups`). The
  membership walks (one per assigned group that sets a compared attribute) are
  quoted separately, counted once the groups are read.
- Adding a user to group X does **not** change their app profile while the direct
  assignment exists; the fix completes only after the console's Convert step.

Facts established while planning (Okta docs):

- **No documented API converts USER→GROUP scope.** The Admin Console's _Convert
  Assignments_ uses an internal API; the API reference says not to use `scope` to
  convert. → Conversion is a **hand-off link** to the console, never a write here.
- Attribute group priority is **per attribute**; _Combine values across groups_
  applies only to string/number/integer arrays; _User personal_ attributes cannot
  be group-set.
- **There is no app detail rung today** (`AppsTab.tsx` is list-only;
  `selectedAppId` just filters). The feature needs one first.

## Delivery: four PRs, in order (one concern each)

### PR 1 — Scheduler: a plan leg may cap its own rate — **DONE** (branch `feat/plan-pace-cap`)

Landed as planned, plus: `MAX_PACE_PER_MINUTE` = 1,000 (lowered from 10,000 after
security review); the record is **ADR 0022** (not 0001 — 0001–0021 exist).
Open low note from review: a request naming another plan's id is held by that
plan's cap; plan ids are never exposed to tabs, so not fixed.

- `PlanLegInput`/`PlanLeg` gain optional `maxPerMinute`
  (`src/shared/scheduler/plan.ts`); `PlanRegistry` keeps a per-(plan,bucket) ring
  buffer of dispatch timestamps.
- `ApiScheduler.gateFor` (`src/shared/scheduler/apiScheduler.ts` ~489): after the
  seat cap, before the interactive bypass, return `'gated'` when the request's plan
  leg for `bucketOf(endpoint)` has ≥ cap dispatches in the last 60s. Record at
  dispatch (`drainQueue`/`executeRequest`), not settle — so in-flight can't
  overshoot; coalesced joiners never count; 429 retries do (matches Okta).
  Never arm a cooldown for pacing (status must not read `cooldown`).
- Validate the new field in `isValidPlanUpdate` (`src/background/index.ts` ~140)
  and thread it through `declarePlan`; `runOperation`'s `plan` option and
  `withPlan` legs accept it (`src/sidepanel/hooks/useOktaApi/core.ts`).
- `PlanLegSummary`/`PlanSummary` gain `pacedUntil: number | null`;
  `OperationRow` shows a paced indicator (per row — not the dead `'throttled'`
  status, which would move the brand mark).
- **Contract change:** docs say the ledger never gates (`docs/scheduler.md:181`,
  `plan.ts:19-21`, `docs/security.md:142`). Reword: _estimates_ never gate; a
  _declared cap_ does. Short **ADR 0022** (the reasoning — why a per-plan courtesy
  cap and not a per-bucket ceiling — is a fork worth not re-litigating).
- Known limits, stated in the doc: the cap is per operation (two paced ops can sum
  past it — bucket cooldown is the backstop); an unregistered plan (declare race,
  `MAX_TRACKED_PLANS`, `clearQueue`) runs uncapped.
- Tests: extend `apiScheduler.perBucket.test.ts` / `apiScheduler.plan.test.ts` /
  `plan.test.ts` / `background/index.test.ts`; check against
  `apiScheduler.drain.test.ts` (interval must stay alive while paced),
  `apiScheduler.interactive.test.ts`, `core.runOperation.test.ts`.

### PR 2 — App detail rung

- New `src/sidepanel/components/apps/detail/` modelled on
  `groups/detail/GroupDetailView.tsx`: `AppDetailView`, `appDetailTab.ts`,
  `AppActionBar` (wrapping shared `ActionBar`), `appIdentity` descriptor for
  `PageHeader`. `AppsTab` gains the rung; `AppListItem` navigates into it;
  `selectedAppId` opens the rung instead of filtering.
- Gate every fetch on `isActive` and the active pane. Stories + axe for new leaf
  components. Guide chapter `src/guide/chapters/apps.tsx` updated if it shows the
  list-only behaviour.
- **Design landed 2026-11-04** (mid-fidelity, a starting point, not a signed-off
  spec): the canvas artifact `https://claude.ai/artifact/Phb75kV9DWwDz944o2xirz`,
  with a local, gitignored snapshot under `designDocs/design_handoff_app_detail/`.
  Decisions taken on review, aimed at a rung an admin understands at a glance:
  - **PR 2 ships Access and Activity only.** The Profiles tab and the Access
    health check's link into it arrive together in PR 4, so nothing half-built
    ships.
  - **The header follows the Panel Top handoff**, not the older header the
    frames draw: title, badge and Open in Okta live in the address bar; sign-on
    mode, the assignment counts and the certificate line become facts-row
    entries, the certificate keeping its warning/danger states.
  - **Activity reads its first page when the tab is first opened** (one
    request), rather than offering a button for a single request. Later pages
    load from "Show N more".
  - **The withheld people total folds into the Access summary** as a quiet
    "Count people" action with its page cost, not a standalone disclosure.
- **Header facts** (`PageHeader`, via `appIdentity`): status, sign-on mode, the
  group-assignment count and the individual-assignment count, and the
  signing-certificate expiry. The expiry comes from
  `GET /api/v1/apps/{id}/credentials/keys`, which the okta-api skill has not
  confirmed: confirm it there first. With no date, the expiry is withheld.
- **Access** (default pane): how people get the app — app → assigned groups →
  what fills each group (rule sentences, by hand, or mastered by AD or another
  app), with each group's type, size and priority. 0 requests: built from the
  snapshot's apps, appGroups, groups and rules. Health checks sit inline at the
  top, each a reason code: an empty assigned group; a group fed only by an
  inactive or invalid rule; a group filled by another app; direct assignments
  alongside groups; one attribute set at different priorities. The distinct-user
  total is withheld, because memberships overlap.
- **Profiles**: not in PR 2 (see above).
- **Activity**: 90 days of System Log events targeting the app, grouped by kind,
  with the actor. Costs `ceil(events/1000)` requests; the first is spent on first
  open (see above). A refusal is stated, not shown as an error. Reuses the
  existing log query.
- **Fast-follow after PR 4:** "No Okta sign-in in 90 days", from
  `user.authentication.sso` events against the assigned users. Paced and
  confirm-gated. First confirm that the event's target carries the app
  instance id.
- **Later panes:** Sign-in rules, with Trace for a user (waits on features-plan
  **M**/**N**); Mappings (**K**).

### PR 3 — Data layer + pure analysis (no UI)

**Reads** (new module `appProfileOperations.ts` in `src/sidepanel/hooks/useOktaApi/`,
readers shared with features-plan **K** so it does not rebuild them):

1. App user schema `GET /api/v1/meta/schemas/apps/{appId}/default` (`/meta`) —
   per property: type, `scope` (`SELF` = user personal), union flag.
2. Okta→App mapping: `GET /api/v1/mappings?targetId={appId}` → `GET
/api/v1/mappings/{id}` (`/mappings`) — which app properties have an expression.
3. **Mappings are defaults, not exclusions** (design review, 2026-11-04). A
   mapped attribute can still hold a hand-set value on an assignment, so whether
   a value follows its mapping is a per-user question, not a schema one. Confirm
   first, via the okta-api skill: the mapping property's push setting (apply on
   create only, or on create and update) and whether a create-and-update mapping
   lets a per-assignment value survive at all. If it does not, only create-only
   mappings need the per-user check. Where the check is needed, compare the
   stored app-user value with the mapping's expected value; an expression this
   repo cannot evaluate withholds that attribute with a reason code
   (`expression-not-evaluated`), never a guess.
   **Short-circuit:** only user-personal attributes (`SELF` scope) are excluded
   without a read. If nothing else remains → state it, spend **zero** apps calls.
4. Preflight count: reuse cached `cacheKeys.appAssignmentCounts`, else the
   existing `limit=1` probe (`getAppAssignmentCounts`).
5. Paced walk under one `withPlan('Scan assignment profiles', …)` with an `exact`
   apps leg, `maxPerMinute: 40`, `priority: 'low'`:
   `/apps/{id}/users` (new zod `oktaAppUserProfileSchema` = app user +
   `profile: z.record(z.unknown())`) and `/apps/{id}/groups` (`oktaAppGroupSchema`
   already types `priority` + `profile`) via `fetchAllPages`.
6. Members of each assigned group via `getAllGroupMembers(groupId, { planId })`
   (`groupMembers.ts:172`, `/groups` family). Group types from the snapshot
   (`OKTA_GROUP` vs `APP_GROUP`).

- Cache: new keys in `src/sidepanel/cache/keys.ts`, `TTL_SHORT`, in-memory
  `entityCache` only (never snapshot/IndexedDB). Store only user id, scope, the
  comparable attribute values — no full profile.
- Okta facts to confirm **before** writing the reads, recorded in the okta-api
  skill's endpoint index with markers: app-schema path/shape and the property
  `scope`/union field names; mapping list by `targetId` alone; that
  `/apps/{id}/users` rows carry `profile` by default.

**Pure analysis**, new module `assignmentProfiles.ts` in `src/sidepanel/components/apps/profiles/`
(no React, no I/O):

- `comparableAttributes(schema, mapping)` → included + excluded-with-reason
  (`user-personal` | `unsupported-type` | `expression-not-evaluated`) — reason
  codes, not strings. A mapped attribute is included, with a per-user
  follows-mapping / overridden split once read.
- `signature(profile, attrs)` canonical (sorted keys; arrays as sorted sets);
  exact clusters by signature; near clusters = differ on ≤1 attribute, carrying
  the attribute and both values.
- `resolveGroupProfile(groupIds, appGroups, schema)` — per-attribute priority;
  union for arrays that combine.
- **Self-check (assert or withhold):** compare `resolveGroupProfile` against the
  observed profiles of GROUP-scoped users with the same group set. Any
  disagreement → group-alignment verdicts are **withheld** for this app with
  the count of disagreements as the stated reason; clusters still show.
- Per direct user, a typed outcome union: `redundant` (member of assigned
  groups whose resolution equals their config) | `one-group-away` (group X,
  Okta-managed, would yield it) | `near` (group X, diff list) | `no-fit`.
- Tests: exhaustive unit tests on the pure module (exact/near clustering, arrays,
  absent vs empty values, priority, union, self-check withhold); operation tests
  with a fake CoreApi (short-circuit spends no apps call; plan leg declares the cap).

### PR 4 — UI + verbs (Option C, chosen)

- **Add N users to group X** — a new **factory verb** (shape of the `ruleTargets`
  factory), not the registry's `add-users-to-groups`: that verb's preflight reads
  each user (one request per user) and checks neither group type nor the group's
  other apps. Runs through `VerbRunner` (`Modal`, `PreflightSections`,
  `RunSteps`) and `runOperation`. Preflight re-reads group X + its members:
  refuses `not-allowed` if not `OKTA_GROUP` (Add omitted, not disabled); drops
  users who joined since the scan (`changed-since`, stated as a measured count);
  lists other apps X assigns from the snapshot's `appGroups` — or says the
  inventory is incomplete. Danger confirm; `NOT_UNDOABLE` stated.
- **Convert** — `OpenInOktaLink` to the app's Assignments page, built from
  validated `oktaOrigin` + validated app id, `rel="noopener noreferrer"`. No write.
- **Product rule 2 tension** (an action mutates group X from the app rung): record
  the reasoning in the PR 1 ADR or a short ADR alongside, citing the cohort-basket
  precedent; reviewer will ask.

## UI — Option C: organised by the group that fits

Lives in a **Profiles** pane of the new app detail rung (shared `Tabs`).
`PageHeader` carries the identity (status, sign-on mode, user/group counts); the
body never repeats it. `AppActionBar` has no page verb yet → draws no row.

The tab keeps the name **Profiles** (Sam, 2026-11-04). It is reached from the
Access health check "1,412 users are assigned individually alongside groups",
which links into it; that link is the feature's main way in.

1. **Before scan — the offer first** (decided on design review): one sentence of
   what it finds, `PreviewOffer` [Scan assignments], and a one-line cost:
   "Reads 127 pages at 40 a minute, then the members of each candidate group.
   Nothing is written to Okta." (**Count + pace, never a duration** — chosen.)
   _What gets compared_ sits behind a disclosure underneath: compared
   attributes, mapped ones with their follows-mapping / overridden split once
   read, and excluded ones with reason codes rendered as prose.
   - Nothing comparable → only when every attribute is user-personal: "Every
     attribute on Acme CRM is personal to each user, so no group can hold it.
     Nothing to scan." The design's `ProfilesNothing` frame, which concluded this
     from mappings, is superseded.
2. **Scanning** — `DetailSection` + `RunSteps`/`StepLine` (schema & mappings →
   user assignments N of M pages → group assignments → memberships) +
   `.motion-exempt` bar + measured elapsed time. Cancel lives in the ActivityBar;
   a stopped scan shows **no** results (a partial read can't support a fit claim).
3. **Results — two actionable sections and the rest** (decided on design
   review; replaces the four-pill switch): "Scanned 4 min ago · [Rescan]", then
   - _Already covered by a group_ (`redundant`) — per group, the users and the
     Convert hand-off;
   - _One group away_ — `ListCountLine` ("9 groups fit 1,180 users exactly"),
     one `DetailSection` per fitting group with the users it fits and
     `actions` = [Add N users], or the AD-sourced refusal stated inline;
   - _Can't move as-is_ — one collapsed row counting `near` + `no-fit`
     together; expanding it shows the near-match groups and the no-fit
     clusters below.
4. **Near-match drill-down** (inside _Can't move as-is_) — expands in place: recessed diff well
   (`divide-y`, `ValueChip` per value), "Matched: …", and "No add offered: joining
   changes their Region." A user near two groups appears under both; the count line
   says counts are per group.
5. **No group fits** — falls back to a cluster list (`ListRow` + search/filter per
   `docs/list-controls.md`). Cluster rung deferred until "Create a group from this
   cluster" is a wired verb.

Copy that must hold under `docs/claims.md` (pinned by stories/tests):

- Counts only from a completed walk; before a scan nothing renders (no 0, no —).
- "Redundant" only with complete membership + resolved priority; otherwise the
  user lands in a withheld bucket naming the missing read.
- Confirm states: "Their <App> profile does not change yet: the direct assignment
  still holds it. Convert it in the Admin Console afterwards."
- "Rules that test membership of X are not evaluated — this check stops at one hop."
- AD/HR refusal is driven by the group's type code, never its name.

## Spec/doc updates (same PRs)

- `docs/features-plan.md`: new feature section (cost model, outcomes, withholds).
- `docs/product.md`: Apps gains its detail rung (PR 2).
- `docs/scheduler.md`, `docs/security.md`: plan cap (PR 1).
- okta-api skill endpoint index: app schema + mappings reads, conversion is
  console-only (PR 3).

## Verification

- Per PR: `npm run type-check`, `npm run lint`, `prettier --write` touched files,
  `npm run test:run` (with the hard-timeout wrapper per okta-verify skill),
  `npm run test:storybook` for new stories, `npm run knip`.
- PR 1: a scheduler test that queues 100 paced requests and asserts ≤40
  dispatches per 60s of fake time, others' unpaced requests unaffected.
- End-to-end on a dev org (`npm run dev`, load `dist/`): open an app with direct
  assignments, confirm the preflight states the exact page count, the activity
  rack shows the plan paced at 40/min, the bucket never crosses the warning, and
  cancelling stops the walk.
- `security-logging-reviewer` on PR 3 (new Okta responses, profile data in cache);
  `ui-reviewer` on PR 2 and PR 4.
