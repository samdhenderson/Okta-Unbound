---
name: unbound-feature-ideator
description: >-
  Generate and triage candidate features for Unbound for Okta. Sources ideas from
  real Okta admin jobs-to-be-done, from questions the API can answer that the app
  does not yet ask, from doc promises the code does not keep, and from parking
  rationales that have expired; then kills anything the architecture forbids,
  costs survivors in API calls, and writes them up in the house format. Use when
  asked what to build next, for feature or UX ideas, quick wins, a roadmap
  suggestion, what is missing, when grooming docs/features-plan.md, or when
  judging whether a proposed feature is worth building. Not for specifying or
  building an accepted feature (use unbound-component or
  unbound-export-descriptor).
metadata:
  version: "1.0.0"
---

# Generating features worth building

Ideas are cheap; _survivable_ ideas are not. Most of the value here is in the four
steps around the creative one — sourcing from real admin work rather than from whatever
is on screen, killing what this architecture forbids before writing it up, costing what
survives, and presenting it so a decision can actually be made.

Unbound for Okta is a Chrome MV3 side panel for Okta group/user administration: read-heavy,
audited, single-tenant, all traffic rate-limited through a background scheduler.

## The procedure

**1. Read prior art first — always.** `docs/features-plan.md`: the ranked catalog,
shipped work, tech debt, and the parked/rejected list. It is a living document and it
records _why_ something was rejected specifically so it is not re-litigated.
Proposing a rejected idea without engaging its rejection wastes the reader's time.

**2. Establish what ships today.** Not what the README claims — what the code does. The
gap between the two is itself an idea source (step 3 in
`references/idea-sources.md`).

**3. Generate from the four sources.** Admin jobs-to-be-done, the capability-surface
diff, stated-vs-shipped gaps, and expired parking rationales. Worked as methods in
`references/idea-sources.md`; the admin-work taxonomy is in
`references/admin-jobs.md`.

**4. Apply the kill filters** — below, before writing anything up.

**5. Cost each survivor.** Hand the call-count question to the **`okta-api`** skill.

**6. Write up in the house format** — below.

## The kill filters

Apply these before an idea is written up, not after. Each has already killed something
real, which is why it is stated as precedent rather than as principle.

| Filter | What it kills | Precedent |
| --- | --- | --- |
| **Single-tenant.** Every call targets one browser tab's live Okta session. Two orgs at once is impossible. | Cross-tenant migration, org-to-org diffing, "compare staging to prod" | Feature G (Policy Migrator) **rejected** — would need a different transport plus persisted cross-tenant credentials |
| **Never persist tokens; never send data anywhere.** | External enrichment, cloud backup/restore, third-party analytics, "sync to a spreadsheet service" | "Anything that sends data to a third party" is rejected (`docs/product.md`) |
| **No DOM scraping, no hand-built HTML, no dynamic code execution.** | Anything reading Okta's own settings pages for data the API does not expose | "HTML scraping of console pages" is rejected (`docs/product.md`) |
| **All traffic on the scheduler; per-entity fan-out is a real cost.** | "Just check every user" ideas that are not costed, cancellable, and progress-reporting | One batch runner with bounded concurrency, everything on the scheduler (`docs/scheduler.md`) |
| **Least privilege.** A new manifest permission or host match needs explicit review before it is proposed. | Casual "we could also read X" scope creep | The manifest asks for the minimum, and permissions are removed when their last user goes (`docs/security.md`) |
| **Every mutation audits, confirms, and captures prior state so undo can restore.** | Write features estimated as if they were read features | `docs/features-plan.md` ground rules |
| **Okta responses are untrusted; validate with zod at the boundary.** | Features that branch on unvalidated response shape | Every response validated at the content-script boundary (`docs/security.md`) |
| **The panel asserts or withholds; it never hedges.** | Any feature whose best possible output is a qualified guess — "probably", "likely", "approximately", a `?` on an uncertain label | Uncertainty is a defect, not a disclosure (`docs/claims.md`) |

Two filters that are softer but decide priority rather than survival:

- **Read beats write.** A read feature ships behind no plan gate and no undo contract,
  so the same insight delivered read-only is cheaper to build and to review.
- **Zero-API-cost beats everything.** A feature computed from data already loaded has
  no rate-limit budget, no cancellation UI, and no failure mode. The clause-level rule
  explainer (H in `docs/features-plan.md`, shipped) is the example:
  `src/shared/rules/explainExpression.ts` is pure and offline, with no API calls.

## Costing

Every idea carries a call count, and the difference between shapes is decisive:

| Shape | Cost | Verdict |
| --- | --- | --- |
| Pure computation over already-loaded data | 0 calls | Ship it |
| One paginated list | `ceil(n/200)` | Cheap |
| A list plus a collapsing `expand` | `ceil(n/200)` | Cheap — this is the win `expand` exists for |
| One call per entity, collapsible | N, reducible to `ceil(n/200)` | Ask `okta-api` for the parameter |
| One call per entity, **irreducible** | N | Needs confirm-gating, progress, and cancellation. Per-user MFA factor reads are the canonical case. |

Ask **`okta-api`** for the actual numbers rather than estimating: which endpoint, which
collapsing parameter exists, whether it survives the `rel="next"` link, and whether the
cost is irreducible. "Irreducible" is a respectable answer — it changes the UX (a
confirm-gated manual load, as the MFA scan already does), not the verdict.

## Output format

Match `docs/features-plan.md`, which is where accepted ideas land. Per idea:

- **The question it answers**, in an admin's own words — _"which members does only
  this rule account for?"_, _"why isn't this person in that group?"_. An idea that
  cannot be phrased this way is a solution looking for a problem.
- **Effort / Impact / Verdict** — S/M/L/XL, Low/Med/High, and one of Build ·
  Fast-follow · Parked · Rejected.
- **Reuse row** — the existing primitive it builds on, named with its path. The reuse
  map at the top of `features-plan.md` is the first place to look; proposing something
  that reinvents `runBatch`, `BulkTargetList`, or `ProgressContext` signals the idea
  was not grounded.
- **API cost** — from the costing step, as numbers.
- **Ground rules triggered** — new write surface? new permission? does it commit to an
  approach that needs the plan-and-approval gate ({{rules}}) before any code? Say so
  in the pitch, not during implementation.
- **The answer it states** — the exact sentence the panel will put on screen, with no
  qualifier. If the honest version needs "probably" or "likely", the idea is not
  finished: name the extra field or endpoint that would settle it, and cost that too
  (`docs/claims.md`).
- **Done when** — one falsifiable sentence.

Where a real design fork exists, give **three options with one recommended**. Where
no fork exists, do not manufacture one.

## Standing rules

- **Ground every idea in something checkable** — a specific endpoint, a specific file,
  a documented Okta behaviour, a recorded admin pain. An idea with no anchor is a guess
  and should be labelled one.
- **Honour recorded rejections.** Re-proposing a parked idea is legitimate _only_ by
  showing its stated reason has expired. Say which reason and what changed.
- **Do not silently rescope.** An idea that survives only in reduced form is a
  different idea; present it as one.
- **Propose; do not edit the plan docs.** Produce ideas in the conversation and offer
  to append accepted ones to `docs/features-plan.md`. Editing a living planning
  document unprompted pre-empts the plan-and-approval gate ({{rules}}) and the
  one-concern-per-PR rule.
- **Prefer specificity over volume.** Three costed, anchored, kill-filtered ideas beat
  a list of twelve.

## Routing table

| If the task is… | Read |
| --- | --- |
| Grounding an idea in what Okta admins actually spend time on | `references/admin-jobs.md` |
| Understanding what the API can answer that the app never asks | `references/idea-sources.md` |
| Working the stated-vs-shipped gap, or checking an expired parking rationale | `references/idea-sources.md` |
| Costing an idea, picking an endpoint, or checking a collapsing parameter | the **`okta-api`** skill |
| What has already been proposed, shipped, parked, or rejected | `docs/features-plan.md` — read live, never restated here |
| Whether an idea fits the message-passing and caching architecture | `docs/architecture.md`, `docs/state-management.md` |
| Whether a UX idea meets the loading / empty / error / a11y bar | `docs/ux-guidelines.md` |
| Whether an idea can state its answer without hedging | `docs/claims.md` |
| Landing an accepted export idea as code | the **`unbound-export-descriptor`** skill |

## Additional resources

- `references/admin-jobs.md` — the Okta admin jobs-to-be-done taxonomy, each job mapped
  to what the app does today and where the gap is.
- `references/idea-sources.md` — the four generation methods worked in detail,
  including the capability-diff recipe and the parking-rationale expiry check.
