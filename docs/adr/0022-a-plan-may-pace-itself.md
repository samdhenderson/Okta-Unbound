# 0022 — A plan may pace itself: a per-operation cap, not a per-bucket ceiling

Status: Accepted — 2026-11-04 (proposed 2026-10-27)

## Context

Some Okta budgets are low and shared by the whole org. On one org `/api/v1/apps`
allows 100 requests a minute, with the org's rate-limit warning at 90. The
scheduler already cools down when a bucket reaches the org's warning threshold
less five points (`rateLimitSettings.ts`), so its own requests never trip the
warning. But they can still take **all** of the headroom below it. Everyone else
calling `/apps` then gets the warning or a 429: other admins in the console,
scripts, Terraform, and the extension's own interactive lookups on other tabs.

The Assignment profiles scan reads a single app's assignments: `ceil(users/200) +
ceil(groups/200)` apps requests, or 126 for a 25,000-user app. Run at the
scheduler's normal speed, it would hold the apps bucket at its cooldown line for
more than a minute.

Until now the plan ledger was advisory by contract (`docs/scheduler.md`,
`plan.ts`, `docs/security.md`): it gated nothing. This changes that.

## Decision

**A plan leg may declare `maxPerMinute`. The scheduler holds that plan's own
requests in that leg's bucket to that many dispatches per rolling 60 seconds.
Estimates still gate nothing.**

- The check sits in `gateFor`, after the per-bucket seat cap and ahead of the
  interactive bypass. A held request is `'gated'`, so the queue scan moves on to
  other plans and buckets. It never arms a cooldown: the plan is waiting on
  itself, not on Okta.
- Dispatches are recorded when sent, not when they settle, so requests already
  in flight count and the cap cannot be overshot. Coalesced joiners never
  dispatch and are not counted. Retries dispatch again and count again, which
  is how Okta counts them.
- The Activity Bar's operation row shows the cap, and says when the operation is
  holding at it.

## Alternatives rejected

- **A per-bucket ceiling** (e.g. "never use more than 40% of `/apps`"). It would
  throttle every apps caller, including a one-request interactive lookup, to
  protect against the one operation that is large. The cost belongs to that
  operation, which already declares its plan.
- **Pacing in `runOperation`.** `runBatch` sees items, not requests. A paged
  walk issues an unknown number of requests per item, a coalesced or cached call
  issues none, and `withPlan` walks never pass through `runBatch` at all. Only
  the scheduler sees each real dispatch.
- **Lowering the cooldown threshold for one bucket.** That would still let a
  single operation take everything above the new line, and other `/apps`
  callers would be held to the same line.

## Consequences

- The cap is a courtesy per operation, not a guarantee per bucket. Two paced
  operations add up, and unplanned requests are not capped. The bucket cooldown
  remains the backstop.
- A plan the scheduler does not track runs uncapped: the declare message lost
  or arriving late, `MAX_TRACKED_PLANS` reached, or `clearQueue`. That is
  acceptable for a courtesy, and the cooldown still applies.
- A cap only ever holds requests that name the declaring plan's id. That id
  comes from the `scheduleApiRequest` message, so any side-panel request that
  names plan X is held by X's cap; a request naming no plan, or another plan,
  is not. Plan ids are minted in the side panel and never exposed to tabs. The
  validator bounds the cap to an integer from 1 to `MAX_PACE_PER_MINUTE`.
