# 0028. Work interrupted by a 401 can be resumed, never re-sent on its own

Status: Accepted, 2026-11-25 (approved with the Recovery proposal)

## Context

`docs/scheduler.md` held the rule "interrupted work is reported, not resumed": on
the first 401 the scheduler suspends the tab's session, settles everything queued
for it unsent, lets in-flight requests land, and retries nothing. The panel said so
once, globally, with no Retry. The rule was right about writes and too strict about
everything else. After signing in, an admin had to find each pane that had failed,
reload it by hand, and rebuild a run's unsent rows from a CSV to send them again —
five steps to recover from a session timeout, with nothing to say which rows had
gone out.

Two facts make a narrower rule safe. A request the scheduler settled without
sending **did not reach Okta**; that is known, not guessed. And a read can be
repeated freely, where a write left in flight at the 401 cannot: its outcome is
unknown, and repeating it is a second write.

## Decision

1. **"Not sent" means never dispatched.** A request the scheduler settles because
   the session ended carries `notSent: true` on its `RequestFailure`, beside the
   401 status (`sessionExpiredFailure`), only if it was never handed to the content
   script: queued when the 401 landed, or arriving while the tab was suspended. A
   request that was dispatched at any point (`QueuedRequest.dispatched`, set at its
   first send) never carries it, even when a retry has put it back in the queue:
   its first attempt may have reached Okta, so it settles as an ordinary
   session-expired failure. `wasNotSent(result)` (`shared/scheduler/requestResult`)
   is the one predicate. A request that reached Okta and came back 401 does not
   carry it: its outcome is Okta's to report.
2. **A read that failed on the 401 reloads once when the session returns.**
   `useReloadAfterSignIn(failure, reload, enabled)` fires the pane's own reload
   when the scheduler stops listing an expired tab, once per failure, only after it
   has seen the suspension it came from, and only while the pane is on screen.
   Its traffic is the pane's ordinary reload: the scheduler path, the pane's own
   `runOperation` where it has one.
3. **A write is never re-sent automatically.** A run interrupted by the 401 may
   offer an explicit, confirmed "Run again for N not sent", counting exactly the
   rows whose result is `wasNotSent`, and only once the session is live. Rows left
   in flight at the 401 are "outcome unknown" and are never offered again. The run
   surface (the write-feedback change) owns that control; this record fixes what it
   may count.

## Consequences

- Recovering a pane after sign-in costs no click; recovering a run costs one.
- The shell banner still states the session once; no pane grows its own
  sign-in copy.
- A future caller that wants to resume must read `wasNotSent`, never the
  failure's message or the bare 401 status.
