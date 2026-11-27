# 0026 — Every write runs one flow: measure, confirm, running, outcome

Status: Accepted — 2026-11-25

## Context

Every write in the panel had a confirm, but what happened after the press was
scattered across surfaces. A design review (the "Write feedback" proposal,
approved by the owner) checked each against the code:

- The group page's bulk **Remove deprovisioned** closed its own confirm before
  running, so its spinner and its error rendered into a closed dialog. A 403 was
  never seen.
- The basket's run dialog discarded the outcome when closed mid-run, and its
  `confirm()` carried no run token, so a closed run settled into whichever verb
  was open next.
- Partial failures were a count; which items failed, and why, lived only in a CSV
  — and items a stop left unsent were counted as failed but had no CSV row. An
  all-failed run reported `refused` ("nothing was done, on purpose").
- The tone of a confirm and its "cannot be undone" sentence were chosen per
  surface; membership confirms said it twice, and the undoable bulk profile
  write confirmed in `danger` under a sentence that called it irreversible.
- Stopping was a native `window.confirm` asking "Cancel?" with OK/Cancel.

Three shapes were on the table: route every write through the activity bar and
drop the dialog; keep the CSV as the failure surface and add "Retry failed"; or
one dialog-centred flow every write runs through.

## Decision

**One write flow, owned by `useVerbRun` and rendered by `VerbRunner`, for every
write — the group page's removal included.**

1. **Measure.** A write's preflight measures what the confirm will quote. A
   failed measurement **blocks** the write and offers a retry of the read, never
   of the write.
2. **Confirm.** The control's tone and the one reversibility sentence are derived
   from two declared codes — what the write does (`effect`) and which History
   entry it records — through `shared/reversibility`, the table History reads
   too. `danger` is spent on the confirm press alone, and only for a removal, a
   stop, or a write with nothing to put back.
3. **Running.** The dialog stays; it can be sent to the activity bar and reopened.
   Every confirmed run is registered with a panel-wide run dock under its own id,
   and every async continuation checks the run token it started under. Stopping
   asks one shared question in a `Modal`.
4. **Outcome.** Every item not changed carries a typed `MissReason`; the dialog
   groups them; the CSV has one row per item. The only retry is **Retry N not
   sent** — items the reader's own stop left unsent — because a retry must never
   re-send a write Okta may have applied, nor repeat one Okta will refuse the
   same way. A run that settles out of sight stays in the bar until opened or
   dismissed.

## Consequences

- The activity bar is not the failure surface: at 38px of docked chrome it cannot
  hold a grouped miss list, and the confirm needs a dialog anyway. It carries
  **Open** and **Stop**, and a settled line.
- Retrying 403s and 404s is never offered. An admin re-sends a refused item by
  fixing the cause and running the verb again, through its own confirm.
- The outcome is kept with its History run — see below.
- The rule lives in `docs/selection-verbs.md` (the flow), `docs/action-bars.md`
  (tone) and `docs/ux-guidelines.md` (the guarded close).

## Keeping the outcome (amended 2026-11-26)

A run that writes membership entries records them under one `runId` (ADR-0025's
run), and when it settles the run machine hands its outcome to `keepOutcome`,
which stores it on the run's newest History entry as `UndoAction.outcome`:

- **Ids and typed reason codes only** — status, total, done, and each miss as
  `{ subject id, target id?, reason }`. No names, no emails, no Okta text, no
  bodies. The schema admits only id-shaped strings, so a name or an email is
  refused on write, and an outcome that fails it on read is dropped while its
  entry still reads.
- **Bounded** at 100 misses per run, the rest counted; **evicted with its run**
  by the run-counted cap. A run in which nothing succeeded still writes one
  History row per group it tried — marked failed, empty of users, never offered an
  Undo — so its outcome has a row to reopen it from. A run that recorded no
  History entry keeps nothing: it would be unreachable storage.
- **Reopened from the History row** (_Outcome_), with names taken from what the
  run's own entries already hold and ids where they hold none. No retry is
  offered there: History is the record, and a retry belongs to the dialog that
  ran the write, through its own confirm.

**What a retry may send** is reconciled with ADR-0028's `notSent`: an item is
offered again only if it was provably never sent — the reader's own stop left it
unstarted, or the scheduler held it because the session had ended
(`wasNotSent`, reason `signed-out`). A 401 Okta answered, a thrown request (a
cancellation included, which can follow a sent attempt) and anything started are
never offered. After a sign-in the outcome offers the same explicit **Retry N not
sent**; nothing re-sends by itself.

The alternative — a separate outcome store keyed by run — was rejected: it would
need its own cap and eviction, and the History run already has both.
