# 0031 — Activity reads less, folds what it reads into facts, and joins them with the org

Status: Proposed — 2026-12-03

## Context

An Activity pane that prints System Log events one per row is a worse SIEM. Two
things made it so:

- **The log is mostly noise for these questions.** A managed device's background
  agent writes five events in under a tenth of a second every five minutes (token
  grant, MFA check, policy allow, SSO, access grant), all to the token endpoint,
  none of them a sign-in a person made. A week of one Mac is thousands of events;
  the one page a pane opens on was filled by it.
- **The log cannot answer the admin's question alone.** "What could this person
  reach last Tuesday?", "who has this app and doesn't use it?", "how far did this
  admin's change reach?" each need what the org looks like now — memberships, app
  assignments, group grants, member counts — which the log never carries and the
  panel already holds.

## Decision

1. **Leave noise out at the source, per view.** Each view sends a refined filter
   (`ne` on single-valued fields only, so an event missing the field is kept). What
   an org's filter accepts is learned per origin, in memory, from evidence: a
   refusal the plain read answers, or what a 200 actually returned. The fallback
   is always to fetch and fold, never to guess.
2. **Fold what is read into facts.** Pure modules under `activity/digest/` turn
   events into sign-ins, background-client stretches, changes folded by what they
   share, reach, flow by cause, use, and trouble. A fact states only what the
   events show; a fold's count is the events read; nothing says one event caused
   another.
3. **Join facts with the org as it is now, and say so.** A picture may replay
   today's groups and apps backwards through the changes read, set assignees
   against sign-ins, or count a group's members from the snapshot — each labelled
   with when the org-side fact was read, and withheld when the two disagree or
   the read does not reach.
4. ~~**Everything past the opening page is a press with its cost stated.**~~
   Superseded for a pane's main read by
   [0032](0032-activity-reads-what-the-range-and-kind-name.md): the opening read
   walks the range up to 3 pages. Secondary picture reads stay presses.

## Consequences

- A view's picture can be wrong in one known way: an org-side fact read earlier
  than the log. Every such fact carries its read time, and the rewind withholds
  rather than reconcile a disagreement.
- In an org whose filter refuses or ignores the `requestUri` clause, Sign-ins
  reads background checks in its opening page, which fills that page sooner;
  the device lanes then draw from that page instead of per-day reads.
- The capability store, assignee lists and trouble reads are memory only
  (`docs/security.md` §7). Nothing new is persisted.
- Rejected: a generated narrative paragraph per entity. It would state a cause
  the log does not prove.
