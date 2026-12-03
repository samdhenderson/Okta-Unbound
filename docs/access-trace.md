# Access Trace

Owning spec for the Access Trace: a read-only answer to _"why can, can't, or what is
asked of this user on this app?"_ **Status: specified, not built.** Phase 0 (this doc,
[ADR-0021](./adr/0021-access-trace-resolver.md), the routing row, the
[features-plan](./features-plan.md) entry) ships first. Every path below marked
_proposed_ does not exist yet. The implementation plan and its review decisions are in
[notes/access-trace-plan.md](./notes/access-trace-plan.md).

Read [claims.md](./claims.md) first: every verdict here is a worked-out fact on screen.

## Purpose and scope

- **Identity Engine only.** A Classic org gets the stated result "Access Trace is not
  supported on Classic orgs." It never gets a guess. The gate is the org's engine
  fact, not a string.
- **The layer it covers is the app's authentication policy** (`_links.accessPolicy`
  on the app). The **global session policy**, which Okta also applies to the sign-in
  itself, is **not traced**, and the result strip says so in one fixed line. The trace
  never implies it describes the whole sign-in.
- **Read-only.** No write, no undo, no audit entry. It issues reads and renders them.
- **Depends on items L and N.** L (shipped) makes a custom `elCondition` _readable_:
  the `oie` dialect projects it into sentences. _Evaluating_ it against a user is item N
  ([features-plan.md](./features-plan.md)), so a custom expression is evaluable from the
  first release. Device assurance and authentication context stay named-`unevaluable`
  until separately scoped.

## The four steps

1. **Assignment.** Direct, via which groups, or neither (the trace stops). App
   `INACTIVE` and user not `ACTIVE` are step-1 facts: a stop, not a footnote.
2. **Governing policy.** The app's authentication policy.
3. **Rules in priority order.** Each rule is tested against the user. The first match
   wins.
4. **The winning rule's demand.** Allow or deny, factors, re-prompt.

The admin may set **request context** (network zone, device management, platform,
risk) to resolve rules that depend on it. An unset context value is never guessed.

## The layer rule

Strict layers, each reusable alone. Nothing above a layer reaches around it.

```
facts loader  ->  resolver (pure)  ->  view-model  ->  presentational parts  ->  surface hosts
```

| Layer                | Location (proposed)                                          | Rule                                                                                        |
| -------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Types + reason codes | src/shared/accessTrace/types.ts                              | Evidence lives in the type; no gate reads a string                                          |
| Policy-rule schema   | `src/shared/schemas/okta.ts` (narrow `conditions`/`actions`) | zod at the boundary; an unrecognised condition key becomes `unevaluable`, never skipped     |
| Resolver             | src/shared/accessTrace/resolve.ts                            | `resolveTrace(facts, context) -> TraceResult`; pure, synchronous, no I/O, no React          |
| Facts loader         | `src/sidepanel/hooks/useAccessTrace/`                        | per-step `loading/ready/forbidden/failed`, per-step retry, `isActive`-gated                 |
| View-model           | src/sidepanel/components/accessTrace/traceViewModel.ts       | pure; the result label is a structural key (kind + rule id), so a pulse never compares copy |
| Parts                | `src/sidepanel/components/accessTrace/`                      | `TraceStepper`, `ResultStrip`, `RequestContextCard`, `PolicyRuleCard`, `ConditionChip`      |
| Hosts                | see Surfaces                                                 | compose parts plus `useAccessTrace`; contain no resolution logic                            |

Every cache key literal lives in `src/sidepanel/cache/keys.ts`. `PolicyRuleCard` is a
standalone shared component: outside a trace it renders neutrally ("Rule", "Priority
n"). Components stay under ~300 lines, so stepper steps and the rule card are separate
files from the start.

## Resolver contract

- `ClauseVerdict = met | unmet | depends{needs: ContextKey[]} | unevaluable{reasonCode}`.
- **Kleene AND.** A rule's verdict combines its clauses: any `unmet` makes the rule
  `no`, even beside an unevaluable clause (the unevaluable clause did not matter, and
  the card says so). Otherwise `depends` outranks `unevaluable`. Otherwise `won`.
- **Rule status union:** `won | no | depends | unevaluable | shadowed | behind | never`.
  `never` is **structural**: a prior catch-all rule (no people restriction, no
  conditions) makes every later rule unreachable for every user. It is computed from
  the rules alone, with no user.
- **Trace outcome union:** `notAssigned | policyUnreadable | incomplete | denied |
allowed | undecidedOnContext | undecidableExpression`. The result strip and any
  pulse on change key off this union and the rule id, never text.
- **Answerable from user facts:** group include/exclude, user include/exclude, user
  type, profile attributes, and `elCondition` (read through the `oie` dialect, item L;
  evaluated by item N).
  **Request-dependent, admin-set:** network zone, device management, platform, risk.
  **Everything else** Okta sends (device assurance, authentication context, any
  unrecognised condition key) is `unevaluable` with a reason code.
- **Complete lists or withhold.** The assignment step intersects the user's complete
  group list with the app's complete granting groups. If either list is incomplete,
  the step withholds, as `getUserApps` already does. A partial walk is never a
  verdict.
- **Reasons are codes.** `reasonCode` is a closed union in `types.ts`. Copy maps from
  the code. No gate, sort, or equality check reads the copy.

## Request budget

All reads go through `coreApi` and the scheduler. No manifest change.

| Read                                                | Reuses                                            | Cost when cold |
| --------------------------------------------------- | ------------------------------------------------- | -------------- |
| User and complete groups                            | `loadQualificationSubject` / `useUserMemberships` | cached or 1+   |
| App record (`_links.accessPolicy`, status)          | org snapshot row, else `getAppById`               | 0-1            |
| App granting groups, named                          | `readAppGrantingGroups`                           | 1+ (cached)    |
| Direct assignment                                   | `readAppUser`                                     | 1              |
| Policy and rules, 403-aware (new `readPolicyRules`) | returns `listed` / `forbidden` / `failed`         | 1-2            |
| Zone names and ids the policy's rules reference     | one cached org read (`/zones`)                    | 0-1            |

A cold trace costs at most about five requests and walks nothing sized by the
org, so under [ADR-0013](./adr/0013-an-ask-that-walks-nothing-org-sized-runs-itself.md)'s
rule it runs without a press. The trace quotes nothing it did not spend.
`readAppUser` and the path assessment (`accessPaths`) lived in Home's Ask card,
retired on 2026-12-02; they are recoverable from git history at that change.

## 403 handling

`getPolicyRules` flattens a 403 into an empty list today. The trace uses a new
`readPolicyRules` that keeps the three outcomes apart.

- A refusal is a **role fact**: it is **not cached**, so a role change takes effect on
  the next run.
- A refusal at step 2 or 3 is **not an error banner**. It is the outcome
  `policyUnreadable`: "Policy can't be read" with steps 3 and 4 idle.
- `failed` (network, 5xx) is a different fact with a per-step retry. A refusal offers
  no retry.
- Logging records ids, status, and reason codes only, per
  [development.md](./development.md).

## Surfaces

1. **Users rung.** A `kind: 'trace'` entry in the users view stack. The app slot is a
   `SearchDropdown`. Launched by a **Trace access** verb on `UserActionBar` (the
   reference shape; read-only, so it sits in the row) and by **Why?** on each
   `UserAppRow`, which prefills the app.
2. **Apps tab.** The tab has no detail rung. A row action **Trace for a user...**
   navigates through `NavigationIntent` to the Users trace rung with the app prefilled
   and the user slot open.

Later, free once the engine exists and not committed: Ask > Access hand-off, copying a
trace as a ticket note, "what would flip it?" over the finite context space, tracing
every app for a user.

**Parked proposal, not a commitment:** the Policies tab (rules as sentences through
`PolicyRuleCard`, "Used by N apps", an Unused filter, a policy detail rung with a trace
verb, structural lint markers from the `never` status, re-keyed 403-aware rule reads).
It is written up in [notes/access-trace-plan.md](./notes/access-trace-plan.md) section
5a. Nothing in this spec depends on it.

## No persistence of request context

The admin's request context (zone, device, platform, risk) and the traced user and app
pair live in component state for the run. They are never written to `chrome.storage`,
IndexedDB, a saved collection, or a log. The facts the trace reads keep their existing
cache rules. A refusal is never cached.

## Copy rules

- Follows [claims.md](./claims.md): assert or withhold, never hedge. No "likely",
  "probably", "may", or a `?` on a label.
- **No gendered pronouns.** The copy names the user, or says "the user".
- **No gate reads a string.** Outcome, status, and reason are typed; the pulse and
  every branch key off the union.
- An unevaluable rule says what the panel cannot read and why, in a sentence about the
  **panel**, never about the user. An unset context value reads "not set", never a
  default.
- Absent is not zero: an unloaded step renders as absent.
- Status vocabulary is `danger`, not `error`. Design hex values map to Odyssey tokens.

## Testing expectations

Per [testing.md](./testing.md).

- **Resolver:** exhaustive table tests over the ten states of the design, plus every
  Kleene combination, the structural `never`, and an unrecognised condition key
  yielding `unevaluable` (never a skip).
- **Facts loader:** tests with a fake `CoreApi` covering `listed`, `forbidden`,
  `failed`, an incomplete group list, and a request-count assertion against the budget.
- **View-model:** pure tests; the result label is asserted structural.
- **Parts:** co-located axe-clean stories, with no test for pure render.
- **Hosts:** one test per host that the verb or row action opens the rung with the
  right prefill.

## Phases

0. This spec, ADR-0021, the routing row, the features-plan entry. No `src/` change.
1. Prerequisites: feature L, the `oie` dialect and `elCondition` narrowing (shipped);
   item N, evaluating an Identity Engine expression against a user.
2. Schemas, types, resolver, and the table tests.
3. `readPolicyRules`, the zones read, the facts loader hook, and cache keys.
4. Parts, stories, and view-model tests.
5. Users rung, verb, and row **Why?** (first user-visible slice).
6. Apps-tab entry.
7. Guide chapter ([guide.md](./guide.md)). Reel and ad are out of scope.

## Risks

- Device assurance and authentication context stay unevaluable, so some traces stop at
  a rule with a named reason. Watch how often before widening.
- Item N, evaluating Identity Engine EL, gates everything.
- Okta applies layers the design draws as one. The trace states the layer it covers.
