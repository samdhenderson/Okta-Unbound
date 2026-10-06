# 0018 — The request log counts the requests it did not send, in an additive `notSentCount`

Status: Proposed — 2026-10-06

## Context

When Okta answers 401, the scheduler suspends that tab's session. Everything
queued for the tab settles at once with a synthetic failure, and while a probe is
outstanding every new request for the tab settles the same way. None of these
requests reaches Okta (`suspendSession` and the short-circuit in `scheduleRequest`,
`src/shared/scheduler/apiScheduler.ts`).

`recordRequest` (`src/shared/requestLog.ts`) is called from one place,
`recordSettledRequest`, which is reached only by a request that was sent. So a
request settled without being sent writes no audit row at all. The History tab
shows the requests that went out and is silent about the ones the extension chose
not to send. Someone reconstructing an incident reads a log in which a wave of
refused work does not exist. `CONVENTIONS.md`'s session-expiry section asks for
`interrupted` and `not attempted` outcomes and records that they are missing
(`D-105`).

The stored shape is the constraint. `RequestLogEntry`
(`src/shared/requestLogTypes.ts`) is persisted in `chrome.storage.local` under
`apiRequestLog`, and `getRequestLog` returns it with a cast, not a validation. An
`outcome` of `'all' | 'partial' | 'none'` describes how many **sent** requests
succeeded. Adding a fourth value to that union would make every existing reader's
exhaustive branch wrong for a stored entry, and `'none'` already means "every
request Okta saw failed".

Sam chose the direction on 2026-10-05: an additive `notSent` count. This record
works out what it counts, where it is written, and how it renders.

## Decision

**`RequestLogEntry` gains an optional `notSentCount`. `outcome` keeps its three
values and keeps describing sent requests only.**

1. **What counts as not sent.** A request the scheduler settled against a known
   expired session without dispatching it: each request stranded in the queue by
   `suspendSession`, and each request short-circuited in `scheduleRequest` while a
   probe is out. A request refused for a cancelled plan is **not** counted: that
   throws `OperationCancelledError`, the admin pressed Cancel, and the operation
   reports its own `cancelled` count. A coalesced GET's joined waiters are not
   counted separately, as they are not counted as sent: the leader is the one
   request.
2. **`requestCount` is requests sent.** Its docstring changes from "total
   requests folded into this batch" to "requests that went to Okta", the meaning
   it has in every stored entry today. `notSentCount` is the requests of the same
   reason that did not. A batch's total demand is the sum, and the History row says
   both.
3. **A new `recordNotSent` beside `recordRequest`.** It takes the same reason,
   method, endpoint and `logQuery` and folds into the same open batch keyed by
   reason, incrementing `notSentCount`. It adds nothing to `endpoints`: the log
   records where Okta was asked, and a refused request asked nothing. The redaction
   and the `logQuery: false` rules need no change because no endpoint is stored.
4. **Written on every new entry; absent means older.** An entry created by this
   version always carries `notSentCount`, `0` included. An entry without the field
   predates it and states nothing about refusals. The renderer never prints "0 not
   sent" for either: a count above zero is a fact to state, and zero or absent is
   nothing to say.
5. **A batch with no sent request.** When every request of a reason was refused,
   `requestCount` is `0`, `endpoints` is empty, and `outcome` is `'none'` (no sent
   request succeeded, which is true). The row does not render the "Failed" badge
   for `requestCount === 0`. It renders the reason and a "N not sent" badge, in the
   neutral variant, with the text "Okta session expired" in its disclosure. The
   disclosure is the one place the cause is named, because the cause is a fixed
   fact of the code path, not a string read from a response.
6. **A refusal flushes on its own.** `flushAllPending` runs when the scheduler
   goes idle, and a request short-circuited in `scheduleRequest` never enters the
   queue, so no idle transition follows it. After `recordNotSent` the scheduler
   flushes when nothing is queued or active, so a refusal is never left in memory
   for the MV3 worker to lose.
7. **Read-back is validated.** `getRequestLog` parses stored entries with a zod
   schema in which `notSentCount` is `z.number().int().nonnegative().optional()`
   and an entry that fails is dropped, as `auditStore` drops a failing row
   (`D-043`). The log has had no read validation until now, and an additive field
   is the moment a reader starts to branch on a new value.
8. **No migration.** Existing entries stay as stored. A downgrade to a version
   without the field ignores it.

## Consequences

- The History tab states how many requests the extension refused during a session
  expiry, per reason, and the incident reader no longer infers them from gaps.
- `RequestLogOutcome` does not change, so `RequestLogRow`'s badge map and every
  stored entry stay valid. Two stories are added: a mixed batch, and an all-refused
  batch.
- `docs/security.md`'s request-log bullet gains one clause: the log also holds a
  count of requests refused without being sent. `PRIVACY.md` needs no new
  statement, because a count is neither an endpoint nor a body.
- `CONVENTIONS.md`'s session-expiry section drops the sentence that names `D-105`
  as outstanding, in the implementation PR.
- Per-endpoint detail of refused requests is not recoverable. The count and the
  reason are the whole record, which is what Sam's direction asks for.

## Alternatives considered

- **A fourth `outcome` value (`'not-sent'`, plus `'interrupted'`).** It is what the
  session-expiry design first asked for. It cannot describe a batch that is part
  sent and part refused, which is the common case when a session expires
  mid-operation, and it breaks every exhaustive reader of the union. Rejected.
- **A second entry per refused request.** One entry per request defeats the
  one-slot-per-batch cap, and a 500-request operation would evict 500 slots of real
  history in one refusal. Rejected.
- **Store the refused endpoints too.** It would answer "which ones" at the price
  of a larger redaction surface and a second truncation rule. The count answers the
  question the incident reader asks, and the operation's own plan ledger holds the
  rest while the panel is open. Rejected.
- **Count a cancelled plan's refusals.** It would make an admin's own Cancel look
  like a fault in the log. Rejected.

## Verification

Tests in `src/shared/requestLog.test.ts`: `recordNotSent` folds into the open batch
for its reason and leaves `requestCount` and `endpoints` unchanged; a batch of only
refusals flushes with `requestCount: 0`, `outcome: 'none'` and the count; an entry
read back without the field is returned as stored and renders no refusal text; an
entry with a negative or non-integer count is dropped. Tests in
`src/shared/scheduler/apiScheduler.requestLog.test.ts`: a 401 followed by N queued
requests records N not sent and the 401 as sent; a request short-circuited behind a
probe is recorded and flushed with the scheduler otherwise idle; a cancelled-plan
request is not recorded. Each is proved non-vacuous by removing the
`recordNotSent` call and watching it go red. `RequestLogRow` gets stories for the
mixed and all-refused entries, axe-clean.
