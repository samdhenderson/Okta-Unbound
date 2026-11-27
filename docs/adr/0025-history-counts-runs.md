# 0025. History counts runs, not entries

Status: Accepted, 2026-11-25 (approved with the Recovery proposal)

## Context

The action history (`chrome.storage.local['undoHistory']`, written only by
`shared/undoManager`) kept the 50 newest **entries**. A verb pressed once over six
groups writes one entry per group, so one press took six of the fifty slots and
evicted five older single edits that still offered an Undo. History also showed it
as six look-alike rows. The admin thinks in presses; the store counted writes.

Two constraints shaped the fix. The store is plaintext and long-lived, and its
profile entries hold prior attribute values (`docs/security-risks.md` #10), whose
worst case was bounded by the 50-entry cap. And entries written before this change
carry no notion of a run, and must keep reading.

## Decision

1. **An entry may carry an optional `runId`.** One verb press mints one
   (`newRunId`) and passes it to every logger it calls. The id is opaque, validated
   on read (`z.string().min(1).max(64).optional()` in `parseUndoAction`), and
   compared, never parsed.
2. **An entry without a `runId` is a run of its own.** `runKeyOf(entry)` is
   `runId ?? id`. There is no migration: every stored entry is already a run of
   one, so an old history reads, renders and trims exactly as before.
3. **The cap counts runs.** `trimToRuns` keeps the 50 newest runs (a run's
   recency is its newest entry) and drops whole runs, never part of one. A
   backstop, `MAX_UNDO_ENTRIES` (200), drops older whole runs if the entry count
   would cross it; the newest run is always kept. A run holds at most
   `MAX_RUN_ENTRIES` (100): `logAction` stores a writer's further entries without
   the `runId`, each a run of its own, so trimming never cuts a run the panel wrote
   (a store edited outside the panel keeps a too-long run's newest entries). The
   stored `maxSize` is clamped to 50 on read, so it can narrow the cap, never widen it.
4. **Only membership entries share a run.** `RUN_GROUPABLE_TYPES` is the four
   membership types; `logAction` drops a `runId` offered for any other type. So
   every profile, password and rule entry stays a run of one, and the history holds
   at most 50 of them — the profile-value bound, and `MAX_CAPTURED_COHORT`'s quota
   derivation, are unchanged. Entries beyond 50 can only be membership entries
   (ids and names).
5. **History shows a run as one row** with its entries inside
   (`AuditLogRunRow`); a run of one is the ordinary `AuditLogRow`.

## Consequences

- A six-group run costs one slot, and its groups are one press away.
- The worst-case entry count rises from 50 to 200, all of the growth membership
  entries. Bulk membership entries still carry an uncapped `users` list, which is
  `D-196`'s open item, not this one's.
- A writer that wants grouping must pass a `runId`. `groupBulkOps` mints one per
  `executeBulkOperation`; the selection verbs (`selection/verbs/definitions/*`) do
  not yet, and are owned by the write-feedback change, which can attach a per-run
  outcome summary keyed by the same `runId` (an additive field on `UndoHistory`,
  read as absent for every history written before it).
- The stored `maxSize` keeps its number and changes its unit, from entries to
  runs; an old store's `50` means 50 runs from now on.
