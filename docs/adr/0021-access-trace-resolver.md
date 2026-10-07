# 0021 — Access Trace resolves over a loaded facts snapshot, and ships behind the `oie` dialect

Status: Proposed — 2026-10-06

## Context

The Access Trace ([docs/access-trace.md](../access-trace.md)) answers "why can, can't,
or what is asked of this user on this app" across four steps: assignment, the app's
authentication policy, its rules in priority order, and the winning rule's demand. It
appears in at least two surfaces at launch (the Users rung with a per-app **Why?**, and
the Apps tab's **Trace for a user...**), and more later.

Two shapes can produce the answer:

1. Each surface fetches what it needs and evaluates rules inline as it renders.
2. One loader assembles a **facts snapshot**, and a **pure resolver** turns the
   snapshot and an admin-set request context into a typed result.

Rule evaluation is also not total. Okta sends conditions the panel cannot evaluate
(device assurance, authentication context, unknown keys), and a custom `elCondition`
needs an expression dialect the evaluator does not yet have.

## Decision

**A pure resolver over a loaded facts snapshot, with typed unevaluable conditions.**

- `resolveTrace(facts, context)` is synchronous, performs no I/O, and imports no
  React. The facts loader owns every read, including the 403-aware policy read.
  The view-model and parts consume the result; hosts compose them.
- A clause that cannot be decided is a value of the type, `unevaluable{reasonCode}`,
  never a skipped clause and never `false`. An unrecognised condition key takes the
  same path. Rules combine clauses with Kleene AND, so an `unmet` clause still
  decides the rule. The trace outcome is a closed union. No gate reads copy
  (`docs/claims.md`).
- Lists the trace intersects (the user's groups, the app's granting groups) must be
  complete, or the step withholds.
- **The `oie` dialect (feature L) and its evaluation (item N) ship first**, as their own
  PRs, so a custom expression is evaluable in the first release. L reads the expression;
  N evaluates it against a user. Access Trace does not start
  building the resolver against an expression language it cannot read, and does not
  ship a custom-expression rule as `unevaluable` only to reverse that later.

## Consequences

- One engine answers every surface. A new surface is a host that composes parts, with
  no resolution logic. The resolver is table-testable with no mocks.
- The cost is a loader that reads the full snapshot per trace (at most about five
  requests cold) even where a surface needs one step. The budget stays inside the
  Ask posture of ADR-0013.
- The first release waits on feature L, sized L. That is the schedule risk, accepted
  to avoid shipping a resolver that stops at every custom expression.
- Device assurance and authentication context remain named-`unevaluable`. Some traces
  still end at a rule with a stated reason.
- A refusal (403) is a role fact: not cached, and an outcome of its own, not an
  error banner.
- The trace covers the app's authentication policy only. The global session policy is
  not traced, and the result says so.

## Alternatives considered

- **Fetch and evaluate inline per surface.** Fastest to the first screen. Each host
  then owns resolution logic, and the Users rung and the Apps tab would drift apart on
  the same user and app. Unevaluable conditions would be handled by whichever
  author met them. Rejected.
- **Ship before the `oie` dialect, with custom expressions `unevaluable`.** Earlier
  to users, but the commonest hard rules would stop the trace, and the feature would
  be judged on its worst state. Rejected.
- **Guess an unset request context.** It would turn an unanswered question into a
  verdict. `docs/claims.md` forbids it. Rejected.
