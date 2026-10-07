# Access Trace — implementation plan (draft for approval)

Status: **proposed, awaiting go-ahead** — decisions from review folded in (§0) (CLAUDE.md plan gate: new data path, cross-surface
contract, touches Okta-response handling). Source: the "Access trace" design handoff
(stepper layout 1a recommended; funnel/decision-list not built).

## 0. Decisions (from review)

- **Identity Engine only.** A Classic org gets a stated "not supported on Classic" result, never a guess.
- **`oie` dialect first.** Feature L's expression work (`oie` dialect, `elCondition` narrowing) ships
  _before_ Access Trace, as its own PRs, so custom expressions are evaluable from day one.
  Device assurance / auth context remain named-`unevaluable` until separately scoped.
- **Zone input = the real zones the policy references**, named, from one cached read.
- **First release surfaces:** user-page verb + per-app "Why?", and Apps-tab "Trace for a user…".
  Policies-tab changes are a proposal (§5a), not yet scoped in.
- Ask › Access handoff stays a later follow-up.

## 1. What it is

A read-only answer to _"why can / can't / what is asked of **this user** on **this app**?"_

1. **Assignment** — direct and/or via which groups (or neither → stop).
2. **Governing policy** — the app's authentication (access) policy.
3. **Rules in priority order** — each tested against the user; first match wins.
4. **Winning rule's demand** — allow/deny, factors, re-prompt.

The admin may set _request context_ (zone, device, platform, risk) to resolve rules that
depend on it. Unset context is never guessed (`docs/claims.md`).

## 2. Design principle: one engine, many thin surfaces

The feature must show up in several places, so the layers are strict and each is reusable
alone. Nothing above a layer may reach around it.

```
 facts loader  ─►  resolver (pure)  ─►  view-model  ─►  presentational parts  ─►  surface hosts
 (reads, 403-aware)  (no I/O, no React)  (labels, tones)   (stories, no fetching)    (rungs, rows, Ask)
```

| Layer                | Location (proposed)                                          | Rule                                                                                                            |
| -------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Types + reason codes | src/shared/accessTrace/types.ts                              | Evidence lives in the type; no gate reads a string                                                              |
| Policy-rule schema   | `src/shared/schemas/okta.ts` (narrow `conditions`/`actions`) | zod at the boundary; **an unrecognised condition key becomes `unevaluable`, never skipped**                     |
| Resolver             | src/shared/accessTrace/resolve.ts                            | `resolveTrace(facts, context) → TraceResult`; pure, synchronous, table-tested                                   |
| Facts loader         | `src/sidepanel/hooks/useAccessTrace/`                        | per-step `loading/ready/forbidden/failed`, per-step retry, `isActive`-gated; cache keys only in `cache/keys.ts` |
| View-model           | src/sidepanel/components/accessTrace/traceViewModel.ts       | pure; result label as a **structural key** (kind + rule id), so the pulse never compares copy                   |
| Parts                | `src/sidepanel/components/accessTrace/`                      | `TraceStepper`, `ResultStrip`, `RequestContextCard`, `PolicyRuleCard`, `ConditionChip`; each with a story       |
| Hosts                | see §5                                                       | compose the parts + `useAccessTrace`; contain no resolution logic                                               |

`PolicyRuleCard` is a standalone shared component (the design's RuleCard): outside a trace
it renders neutrally ("Rule", "Priority n") so the Policies tab can adopt it.

## 3. Resolver contract (the part that must be right)

- `ClauseVerdict = met | unmet | depends{needs: ContextKey[]} | unevaluable{reasonCode}`.
- A rule's verdict combines clauses with Kleene AND: any `unmet` ⇒ rule is `no` even if
  another clause is unevaluable (that is the design's "it didn't matter" note); else `depends`
  before `unevaluable`; else `won`.
- Rule status union: `won | no | depends | unevaluable | shadowed | behind | never`.
  `never` = a prior catch-all (structural: no people restriction, no conditions) — user-independent.
- Trace outcome union: `notAssigned | policyUnreadable | incomplete | denied | allowed |
undecidedOnContext | undecidableExpression`. The result strip and "pulse on change"
  key off this union, not text.
- Conditions answerable from user facts: group include/exclude (from the **complete** group
  list — a partial walk withholds, as `getUserApps` already does), user include/exclude,
  user type, profile attributes. Request-dependent (admin-set): network zone, device
  management, platform, risk. `elCondition` is evaluated by the `oie` dialect (prerequisite, Phase 1). Everything else
  Okta can send (device assurance, auth context, any unrecognised key) → `unevaluable` with a code.
- Assignment step intersects the user's complete group list with the app's complete granting
  groups; if either list is incomplete the step withholds. App `INACTIVE` / user not
  `ACTIVE` are stated as step-1 facts (a stop, not a footnote).
- Copy must not gender the user (the mock says "she"); use the name.

## 4. Data & request budget (all through `coreApi` → scheduler; no manifest change)

| Read                                                                | Reuses                                                    | Cost when cold |
| ------------------------------------------------------------------- | --------------------------------------------------------- | -------------- |
| User + complete groups                                              | `loadQualificationSubject` / `useUserMemberships`         | cached or 1+   |
| App record (`_links.accessPolicy`, status)                          | org snapshot row, else `getAppById`                       | 0–1            |
| App granting groups (named)                                         | `readAppGrantingGroups`                                   | 1+ (cached)    |
| Direct assignment                                                   | `readAppUser`                                             | 1              |
| Policy + rules (403-aware — **new**; `getPolicyRules` flattens 403) | new `readPolicyRules` returning `listed/forbidden/failed` | 1–2            |
| Zone names + ids referenced by the policy's rules                   | one cached org read (`/zones`)                            | 0–1            |

Typically ≤ 5 requests ⇒ auto-runs (ADR-0013). A refusal is **not cached** (role fact);
rules get a real key in `cache/keys.ts` (today it is inline in `PolicyCard`). Step 2/3 403 →
"Policy can't be read" with steps 3–4 idle, exactly as designed. Logging: ids, status, reason
codes only.

## 5. Surfaces

1. **Users rung** — new `kind: 'trace'` in the users view stack; the App slot is a
   `SearchDropdown`. Launched by a **"Trace access"** verb on `UserActionBar` (reference shape)
   and by **"Why?"** on each `UserAppRow` (app prefilled; assigned apps need no picker).
2. **Apps tab** — no detail rung exists, so a row action "Trace for a user…" navigates (via
   `NavigationIntent`) to the Users trace rung with the app prefilled and the User slot open.
3. **Later, free once the engine exists:** Ask › Access "Continue into the policy →"; copy trace
   as ticket note; "what would flip it?" (re-run the resolver over the finite context space);
   trace every app for a user.

### 5a. Proposal — Policies tab (not in the first release; for your decision)

Today: flat expandable `PolicyCard`s; `PolicyRulesList` shows only priority, name, status, System
badge; docs mark the tab "unresolved — deepen or dissolve". Once the engine exists, it can become
the place policies are _understood_:

- **Rules as sentences:** swap `PolicyRulesList` for the shared `PolicyRuleCard` (Who / When / Then),
  zero new requests, no user needed.
- **"Used by N apps"** on each policy, and an **Unused** filter — from app `_links.accessPolicy`
  already in the org snapshot (0 requests).
- **A policy detail rung** (header = policy identity; body = rule cards), with **"Trace for a
  user…"** as its verb — the third entry point to the same rung.
- **Lint markers** that are structural facts: "Never fires — rule N catches everyone", "All rules
  deny". Already produced by the resolver's `never` status.
- Re-key rules reads into `cache/keys.ts` and use the 403-aware reader, so a non-super-admin sees
  "can't read" rather than an empty list (fixes the current `[]` flattening).

Recommendation: do the first two bullets with Phase 3 (they're free), defer the rung until the
Apps detail question is settled.

## 6. Phases (one concern per PR, tests first)

0. Spec `docs/access-trace.md`, one ADR (resolver-over-facts, layer rule, policy-layer scope),
   routing-table row, `features-plan.md` entry. _No `src/` changes._
1. **Prerequisite — feature L:** `oie` dialect + `elCondition` narrowing in `ruleEvaluator`
   surfaces (own PRs; possibly needs its own ADR/plan — `features-plan.md` item L).
2. Schemas + types + resolver + exhaustive table tests covering the design's ten states.
3. `readPolicyRules` + zones read + facts loader hook + keys; tests with a fake `CoreApi`.
4. Parts + stories (axe-clean) + view-model tests.
5. Users rung + verb + row "Why?" (first user-visible slice).
6. Apps-tab entry.
7. Guide chapter (`docs/guide.md`). Reel/ad out of scope.

## 7. Risks to name now

- **Device assurance / auth context stay unevaluable**, so some traces still stop at a rule with a
  named reason. Honest, but watch how often it happens in real orgs before widening.
- **Feature L is sized L** and gates everything; Phase 1 is the schedule risk.
- **Layers Okta applies that the design models as one.** The design has "policy → org
  fallback". In Identity Engine each app has its own authentication policy and a separate
  global session policy also applies to Okta sign-in. The trace states which layer it covers
  (the app's authentication policy) rather than implying the whole sign-in.
- Design hex values → Odyssey tokens; design's inline styles are not copied.
- Component size cap (~300 lines): stepper steps and rule card are separate files from day one.
