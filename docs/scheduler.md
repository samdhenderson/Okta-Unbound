# The request pipeline

Every Okta call passes through one background `ApiScheduler`
(`src/shared/scheduler/apiScheduler.ts`). This doc owns its rules; the transport is in
[architecture.md](./architecture.md).

Unfamiliar word? See the [glossary](./README.md#glossary).

## One bar, one cancel

The panel renders scheduler activity in one place, `ActivityBar` (a pinned band). Never add a
second progress display for scheduler state.

Cancellation is one signal end to end. `OperationCancelledError` and `createCancellation()`
(`shared/scheduler/cancellation.ts`) are the only typed error and pollable token (a signal a running loop checks to see whether to
stop).
`ProgressContext` owns the current operation's token, and `clearQueue()` rejects every dropped
request and coalesced waiter (a duplicate request merged into an identical one) with it. The bar's single Cancel trips the token and drains the
queue.

- A loop polls `coreApi.checkCancelled()` between iterations and lets
  `OperationCancelledError` propagate.
- An operation outside the global progress bar calls `resetCancellation()` first.
- A per-operation stop (`cancelPlan`) never trips the shared token, which is global.
- A request rejected with `OperationCancelledError` crosses the message boundary (the hop between contexts) as a failure
  marked `cancelled: true`. Read it with `wasCancelled(result)`, never from the error string. A
  walk (a read that follows Okta's pages to the end of a list) that sees it ends as stopped,
  not failed.

## Multi-call work goes through `runOperation`

`runBatch` (`shared/scheduler/runBatch.ts`) is the pure worker-pool runner (a fixed number of calls in flight at once): bounded
concurrency (default 5), progress counts, a polled cancellation guard and `stopOnError`. It
never throws for control flow, so callers keep partial results.
`coreApi.runOperation(name, items, task, opts)` wraps it with the global progress lifecycle and
the shared token, and is the only sanctioned way to run a fan-out sized by data (one call per
user, group or app). A hand-rolled `Promise.all` or `for await` fan-out has no operation row,
no live counts and no cancel. ESLint refuses `Promise.all` over a `.map()` in the side panel,
and a fixed handful of reads may be awaited together. The jump bar's search (`useJumpResolver`)
is that case and carries the rule's one inline disable: it runs one search per entity kind, five
at most because `JumpKind` has five members, and each search reads the org snapshot or calls the
API client, which schedules it. A cursor chain (each page's link names the next) that cannot parallelise
(`getAllGroupMembers`) keeps its loop but still polls the token, and walk-shaped work uses
`coreApi.withPlan(name, legs, run)` (a plan is the request budget an operation declares
before spending it).

## Not every message is a scheduled request

`makeApiRequest` is the only emitter of `scheduleApiRequest`, and every Okta `/api/v1` call
goes through it. `coreApi.sendMessage` goes straight to the content script with no scheduler,
and its only caller is `extractSamlResponse`. That action mints a real sign-on in the org's
System Log (Okta's event record), so it is user-initiated, one at a time, and never looped or batched
([api-explorer.md](./api-explorer.md), [security.md](./security.md) §4). The page readers
(`getGroupInfo` and its siblings) use `chrome.tabs.sendMessage` from `useOktaTabContext`.

## Every request carries a `reason`

`MakeApiRequestOptions.reason` is required on `makeApiRequest`, and a call
inside a `runOperation(name, …)` task reuses that `name`. On the transport (`QueuedRequest`,
the `scheduleApiRequest` message) it is optional and capped at 80 characters.

The scheduler records each request once, when it settles (`recordRequest`,
`shared/requestLog.ts`). Requests sharing a `reason` fold into one
batch, and a coalesced GET is recorded once, for the leader. A batch flushes when the scheduler
goes idle, never on a timer that MV3 suspension (Chrome stopping the idle background script) would kill. Storage bounds and redaction are in
[security.md](./security.md) §7.

`MakeApiRequestOptions.logQuery: false` records the request by its path alone, the query
replaced with `?<withheld>`. Use it for a query built from admin-typed values. A paginated walk passes it from its per-page request callback, so
every `next`-link page carries it, and a coalesced GET is recorded under its leader's flag.

## Rate limits, gates and seats

`bucketOf(endpoint)` is `/api/v1/{first resource segment}`; a path of another shape keys under
itself.

- **An observed bucket answers for itself**, so an exhausted `/api/v1/apps` never stalls a
  `/api/v1/groups` lookup.
- **An unobserved bucket falls back to the global backstop**, the most-restrictive observation
  anywhere (`GLOBAL_GATE`, `'*'`).

`drainQueue` scans the priority-ordered queue (`interactive`, `high`, `normal`, `low`) for the
first request whose own gate (the hold on its bucket) is clear rather than stopping at the head.

**The cooldown (a pause on a bucket's requests) trigger is the org's own answer:** `minRemainingThreshold = 100 -
(warningThreshold - 5)`, five points of margin so the extension does not trip the admin's own
alarm. The probe (`background/rateLimitThreshold.ts`) runs once per org per
browser session at `low` priority through the scheduler path and is memoised (remembered) in
`chrome.storage.session`, failures included. A 403, 404 or 401, a body failing zod (the schema validator), a
transport failure, or a value outside 10 to 100 (refused, never clamped) leaves
`DEFAULT_CONFIG.minRemainingThreshold` (10) where it was. `syncSnapshot` awaits the probe and nothing else does: the background walk has no user
waiting, while `scheduleApiRequest` discards the promise so an interactive request is never
delayed or failed by it.

**Seats.** A seat is one concurrent request slot. `maxConcurrent: 10` and `maxConcurrentPerBucket: 4`, with
`0 < maxConcurrentPerBucket < maxConcurrent` enforced at construction. The snapshot fan-out and a ranged walk
(`shared/snapshot/rangedWalk.ts`) fill those seats through `runBatch` at `SHARD_CONCURRENCY`
(4, passed explicitly because the default is 5). The cap keys on `bucketOf(endpoint)`
unconditionally, unlike the gate. A bucket at its cap returns `'gated'`, so `drainQueue` tries
the next request. At the soft gate and on the settle path (`shouldEnterCooldown`), an observed
bucket is charged its own in-flight count, excluding the settling request, whose spend Okta had
already counted. Only the backstop and the unusable-quota fallback keep the whole-`activeRequests`
charge.

**`interactive` gets no exemption from the ceilings.** It jumps the soft gate and the queue's
priority order, but not either seat ceiling or a hard-exhausted bucket (`isLimitExceeded`).

**The relayed state is built lazily.** `createLazyThrottledRelay`
(`background/throttledRelay.ts`) builds `getState()` and `getMetrics()` only for the sends it
makes: the leading edge, a status change, and one trailing flush (the last change, sent when the window ends) per 150ms.

## A bucket stays; a memory is never a number

`buildBucketStates` unions five sources: header observations, the queue, in-flight requests,
active plans' legs and `rememberedBuckets`. A bucket is remembered for `BUCKET_MEMORY_MS` (10
minutes) after its last settle, bounded at `MAX_REMEMBERED_BUCKETS` (12) with
least-recently-active eviction, and one with live work or an armed gate is never evicted.
A remembered-idle bucket reports `queued`, `active` and `planned` as `0`, and `limit`,
`remaining` and `resetAt` as `null` once the detector expires the observation: the memory keeps
the row, never a reading. `lastActiveAt` is when a request last settled there, or `null`.

## The plan ledger is advisory, except for a declared pace

An operation may declare a request budget before spending it: an `OperationPlan` with one
`PlanLeg` per bucket, each carrying a `PlanEstimate` typed by confidence (`exact`, `atLeast`,
`unknown`). No estimator invents a number: those in `shared/scheduler/planEstimate.ts` only convert a
figure already paid for.
`PlanRegistry.refine` raises an `atLeast` as pages land and settles it to `exact` when a walk
ends. Spend is attributed from the single `recordSettledRequest` path, and a coalesced GET is
charged once, to the leader.

**Nothing gates on an estimate.** (Advisory means an estimate never holds a request back.) A request whose bucket no leg declared is charged to an
appended `unknown` leg, and an overrun floors `remaining` at zero.

**A declared pace does gate, and only its own plan.** A `PlanLegInput` may carry `maxPerMinute`
(an integer from 1 to `MAX_PACE_PER_MINUTE`, 1,000). `gateFor` holds that plan's requests in
the leg's bucket to the cap per rolling `PACE_WINDOW_MS` (60s, a window that slides), after the seat cap and before
the interactive bypass. Legs in one bucket share the lowest cap declared. A held request is
`'gated'`: the scan moves on and no cooldown is armed. `PlanRegistry.recordDispatch` counts at
dispatch, not settle, so in-flight requests count, and retries dispatch again. A held request
waits for the scheduler's 50ms fallback tick, which keeps running while anything is queued.
Use a pace for an operation that would otherwise spend most of a low org-wide budget (`/api/v1/apps`). It is a
courtesy per operation, not a per-bucket ceiling: two paced plans add up, unplanned requests
are uncapped, and the bucket cooldown stays the backstop
([ADR 0022](adr/0022-a-plan-may-pace-itself.md)).

The ledger is authoritative on one question only, whether an operation is still running.
`cancelPlan(planId)` closes the plan, drops only that plan's queued requests, and tombstones
the id (marks it closed) in a bounded FIFO (first in, first out; `MAX_CANCELLED_PLANS`, 64) so a later request carrying it is rejected
with `OperationCancelledError`. `clearQueue()`
resets the ledger and tombstones the plans it forgets.

Thread plans explicitly: `runOperation({ plan })` for a fan-out and `withPlan(name, legs, run)`
for a walk. `loadQualificationSubject` is the reference two-leg plan: an `exact` leg for the
user and an `atLeast` leg for the group walk. Declarations travel as one `updateOperationPlan` message with a discriminated `op`
(`declare | refine | complete | cancel`), validated like `scheduleApiRequest`
([security.md](./security.md) §4).

## A 401 suspends the session, not the request

401 only. `isSessionExpired` (`shared/scheduler/requestResult.ts`)
is the one definition. On the first result for which it holds, the scheduler suspends, keyed by
`tabId` (one tab is one org's session), and everything queued for that tab settles at once with
the same session-expired failure. A request never dispatched is marked `notSent: true` and read
with `wasNotSent`. One dispatched before and re-queued by a retry (`QueuedRequest.dispatched`)
is not marked, because its first attempt may have reached Okta. In-flight requests are left to
land, and their 401 carries no mark.

**Interrupted work is resumable, never re-sent on its own**
([ADR-0028](adr/0028-interrupted-work-can-be-resumed.md)). The scheduler retries nothing. Once
the session is back, a read that failed on the 401 reloads once on its own
(`useReloadAfterSignIn`, only while the pane, a labelled part of a detail screen, is on screen), and a
write run may offer a confirmed _Run again for N not sent_, counting exactly the rows whose
result is `wasNotSent`. A write left in flight at the 401 has an unknown outcome and is never
offered again.

The panel renders the expiry once, globally: `useSessionExpiry(targetTabId)` reads
`SchedulerState.expiredSessionTabIds` and the panel top's (the fixed area above the scroller) session segment reads **Sign in**. Do
not add per-screen error states; a pane whose read failed on the 401 shows only _Waits for sign-in._ (`ReadFailureAlert`, [ux-guidelines.md](./ux-guidelines.md)). The suspension clears
on evidence, never on a timer, and has no Retry control: while a tab is suspended the scheduler
lets one request per settled round through as a probe, and a success unpublishes the tab. A 403
or 404 does not clear it. Because a signed-out panel may send nothing, `useSessionRecheck`
schedules one `GET /api/v1/users/me` each time the page context's probe lands on the expired
tab. A closed tab's entry is dropped on `chrome.tabs.onRemoved`.

## What the activity bar may draw

**A bucket lane's (one bucket's bar) denominator is `remaining`**, not `limit`, so a lane answers whether the
queued work will fit. `budgetDenominator` returns `null` for anything non-positive or
unreadable, so an exhausted or unread bucket draws no scale. A lane has four mutually exclusive
forms: gated (cooldown hatch, diagonal stripes), known budget (fills), unknown budget (faint hatch) and at rest
(empty). No lane prints a `remaining/limit` pair as visible text; the figures live in the
track's accessible name (`role="img"` + `aria-label`), which says `budget not reported` when
there is no reading, never `0/0`. The rack (the stack of lanes) renders every bucket the scheduler publishes, with
no filter or row cap.

`PipelineMeter` shows where an operation's requests are (`spent / active / queued / planned`)
as shares of that operation's own total; its `label` is required. `budgetLabel` renders
`12 / 50`, or the spent count alone when nothing has been estimated; the denominator may grow
mid-walk. The `approximate` flag on `PlanSummary` and
`PlanLegSummary` (`shared/scheduler/plan.ts`) has no reader; clear it rather than revive it.
