# Home's feature list

Home's feature list is made of task rows that point at features. Each row names
something an admin wants done and leads to the feature that does it.

## Two words

- **Feature**: something the app can do; recorded with its status in
  [features.md](./features.md) (the register).
- **Task**: something an admin wants done; a row on Home. A task row names the
  outcome and leads to the feature that does it. One task can be done through more
  than one feature, and one feature can serve several tasks; a row leads to the
  most direct one, and may say what else is involved only where that is short and
  true.

The rule keeps its name, "Home's feature list", because what it guards is the
features: every feature change is checked against the task rows that lead to it.

## The list

Home is the panel's front door. Its task rows, grouped by entity kind (Users,
Groups, Apps, Rules, Policies) in the Spine component, are how a new admin learns
where things are and what is possible. The list is maintained, not written once:
a list that has drifted from the panel teaches the wrong thing, and a stale row is
a defect.

The registry module, `src/sidepanel/components/home/spine/taskRegistry.ts`, is
typed and drives the list. One entry is one task row under one kind: its id, the
kind, the label, the second line, the destination (the feature it leads to), and
the rank. Status is not stored there; it lives in [features.md](./features.md).

## The rule

Every change that adds, removes, renames, moves, or changes the behaviour of a
user-facing feature updates the task rows that lead to it in the same PR: add,
remove, reword, re-rank, or re-target a row, adding one where none leads to it
yet. Or the PR description says why no row
changes, using one of the reasons in the table below. A feature PR that leaves the
list stale is incomplete.

## What the author does

| The change                                                                     | The list change                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A feature is added                                                             | Add a task row for each outcome it serves that no row reaches yet, under every kind involved; or retarget an existing row to it where it is the more direct way to that row's outcome; or record in the PR why it changes no row (it fails a test in "What earns a row") |
| A feature is removed, flagged off, or withheld                                 | Remove or retarget every row that led to it, in the same PR. A row never points at something that is not offered                                                                                                                                                         |
| A feature's label or location changes                                          | Update the row's label, second line, and target                                                                                                                                                                                                                          |
| A new one-tap entry point appears (a pane intent, a picker, an Export route)   | Retarget every row that can now go further and rewrite its second line; rows waiting on that entry point are added                                                                                                                                                       |
| A feature becomes Half-finished, Withheld, or Disabled in `docs/features.md`   | Its row goes, unless the row's promise is still fully true (Half-finished only)                                                                                                                                                                                          |
| A change alters what a row promises (a pane's content, a verb's reach, a cost) | Reword the second line so it states what the destination now delivers                                                                                                                                                                                                    |
| A change affects rank (a pane becomes the default, a verb becomes primary)     | Re-rank within the kind, with a one-line reason in the PR                                                                                                                                                                                                                |

"No row changes" is a valid answer when the change is internal, or the feature
involves no kind and has no destination, or it earns no row under the next
section. Say which.

## What earns a row

- **Status.** A row leads only to a feature whose register Status is Shipped or
  Needs refinement. A row may lead to a Half-finished feature only where the row's
  promise is fully true of what is built. Withheld and Disabled never appear.
- **One tap does something true today.** A row with no working destination is
  omitted, never shown disabled. When the entry point arrives, the row arrives.
- **All the way to the feature.** A row lands where the feature is used, not on
  the page one press short of it. A task between two entities asks for both in
  the row's chooser, one after the other in place; a feature that is a page's
  verb opens with that verb already under way. Where the panel has no entry
  point that goes all the way, the entry point is built, or the row waits.
  The only stop short is the feature's own guard: a write's confirm, or a scan
  whose confirm states what it reads. The row lands at that confirm, never past
  it.
- **Two kinds, two rows.** A task involving two kinds appears under each,
  worded with that kind first: "Check a user against a rule" under Users, "Check a
  rule against a user" under Rules, because each lands on that kind's page.
- **Rows navigate.** Home performs no write. A write feature's row lands on the
  entity's own page, where the write runs after a confirm.
- **No org data in a row.** The registry holds no counts and no names from the
  org. A roster cost is stated as a rate ("1 request per 200 members"). An exact
  figure appears only where the design reads the group's member count when the
  admin pulls a group in, never from the registry.

## How a row is written

A row is a short formal label and a one-clause second line. The label is
verb-led and about five words; the second line carries the rest. One verb per
meaning, from this lexicon. "See" is never used.

| Verb              | Means                                                         | Never for                             |
| ----------------- | ------------------------------------------------------------- | ------------------------------------- |
| View              | Show stored facts, read-only                                  | Anything computed across a population |
| Gain insight into | A computed reading across many items, read-only               | One item's facts (use View)           |
| Preview           | Show the effect of a change before it is made; writes nothing | A change that has already happened    |
| Check             | One subject against one other: a yes or no, with the reason   | Lists                                 |
| Compare           | Two or more side by side                                      | A single item                         |
| Find              | Search a population by a condition; returns a list            | One named item (use View)             |
| Build             | Create something through a guided editor; saved after confirm | Text you copy out (use Draft)         |
| Draft             | Produce text or a draft that is not saved here                | Anything written to Okta              |
| Set, Add, Change  | Writes after a confirm, on the entity's own page              | Home itself: rows only navigate       |
| Export            | Download a CSV                                                | On-screen lists                       |
| Undo              | Reverse a recorded change from History                        | Changes History marks not undoable    |

Exact truth ([claims.md](./claims.md)):

- A second line never promises what the destination does not deliver.
- A row that asks for two entities says so ("You pick both."); one that asks for
  the other entity of a subject's task says which ("You pick the group.").
- A row that opens a page's verb names it with the button's own label ("Opens
  Edit groups", "Runs Preview impact"). When the page offers that verb only in
  some cases, the row names the case instead of promising it ("on a rule with
  target groups"); otherwise the page opens without it.
- A press that reads more than the page's own arrival states that read in the
  chooser's note, before anything is chosen, as a rate where the size is not
  known yet.
- A row never says "Then press …": a row that would need it is not finished
  (see "All the way to the feature").
- A row landing on a group's Members pane states the roster cost, because Members
  walks the whole roster.
- No row implies that turning a rule off removes anyone: it removes nobody
  (`.claude/skills/okta-api/references/groups-and-rules.md`). The rule page's
  button reads "Preview impact"; the Home row says View.
- No pronoun for a person: the panel reads none.

## Ranking

Within each kind the task most useful to an admin comes first. The panel has
no usage data, so the stand-ins, in order, are: the job the feature serves in
[product.md](./product.md) (J1 why, J2 what breaks, J3 compare, J4 population
health, J6 fix, J5 evidence); whether it is the page's default pane or primary
verb; and how buried it is today. A re-rank needs a one-line reason in the PR.

## The two lists stay in step

[features.md](./features.md) records every feature and its status; the Home list
is the tasks those features serve, each row leading to one feature. Not every
feature is the target of a row. Status lives in the register; wording and rank
live in the registry. A PR that changes one checks the other.

## Review

`ui-reviewer` checks the wording and the truth of each changed row against its
destination. `docs-maintainer` checks the register against the list. The PR
description carries one line:

```
Home feature list: updated (<rows>) / no change because <reason>
```

## Not yet enforced by a check

Today the rule is held by review. An automated check would compare the registry's
row targets against the panel's entry points, and the registry's feature ids
against the register's entries, as
`scripts/check-features-register.mjs` does for the register itself. No such check
exists.
