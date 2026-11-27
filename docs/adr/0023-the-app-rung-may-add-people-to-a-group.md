# 0023 — The app rung may add people to a group its scan found

Status: Accepted — 2026-11-04

## Context

`docs/product.md` rule 2: **an action lives on the ActionBar of the entity it
mutates, and nowhere else.** It keeps writes findable — a group's membership
changes from the group — and keeps a context-detected surface from growing verbs
nobody can find again.

The assignment-profile scan (the app rung's Profiles pane) breaks it on purpose.
Its answer is _these 112 people are assigned Acme CRM individually, and their app
profile is exactly what **Sales EMEA**'s assignment gives — if they were in it_.
The natural next step is to put them in it. That write mutates **group X**, not
the app on screen.

Sending the reader to the group to do it costs the one thing the scan produced:
the list. The group rung's _Add_ takes people one at a time or from the basket,
and getting 112 scan results into the basket would mean the reader ticking 112
rows, or the pane writing to `selectionStore` — the side effect ADR-0008 exists
to forbid. And the group rung has no way to know _why_ these 112, so it cannot
check the thing that makes this add safe: that the group is Okta-mastered, that
the people are still not members, and which other apps the group would hand them.

## Decision

**A rung may run a write on another entity when the write's object is a result
that rung computed, and only through the house verb contract.** Three conditions,
all required:

1. **The object is the rung's own result**, not a selection or a detected page —
   here, the users one completed scan found to fit one group. The verb is a
   **factory** built from that result (`selection/verbs/addFitUsersToGroup`), like
   `ruleTargets`; it is not registered and never appears in the Actions pane.
2. **It lives in the section that produced the result, not the strip.** The
   button names both ends — _Add 112 users to Sales EMEA_ — so the entity it
   mutates is on the control. `AppActionBar` stays empty.
3. **The preflight re-reads the entity it mutates.** The group's type
   (`OKTA_GROUP` or refused `not-allowed`, by code), its members now (those who
   joined since the scan are dropped and counted), and every app it assigns (named,
   because joining grants them). Danger confirm; one `BULK_ADD_USERS_TO_GROUP`
   audit entry; `NOT_UNDOABLE` already says removing them is a new run.

**Precedent: ADR-0008.** The group rung's _Set attribute on 47 members_ already
writes to entities other than the one on screen — users' profiles, from a group —
over an ad-hoc basket built from that rung's own filtered roster. This record
extends the same reasoning one step: an ad-hoc object the rung computed, a verb
that cannot tell it was not the Selection tab, and a preflight that re-measures
before anything is written.

## Consequences

- Rule 2 gains one stated exception, written beside it in `docs/product.md`.
  Everything else still mutates from its own rung.
- The convert step stays a hand-off. Okta documents no API that turns a direct
  assignment into a group one, so _Convert in Okta_ opens the Admin Console's
  Assignments tab and writes nothing. The add's confirm says the profile does not
  move until that step is done.
- A write makes the scan stale: the pane keeps the result on screen, says so, and
  withholds every add until a rescan.

## Alternatives rejected

- **Hand the users to the group rung through the basket.** Writes the reader's
  selection as a side effect (ADR-0008's bug), and loses the per-group checks the
  scan makes possible.
- **Reuse the registry's `add-users-to-groups`.** Its preflight reads every user
  (one request each), and checks neither the group's type nor its other apps.
- **Put the verb on `AppActionBar`.** Its object is one section's group, not the
  app; a strip verb would need a picker for which group, which the section already
  is.
