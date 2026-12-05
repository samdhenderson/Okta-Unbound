# Product

The **why** doc. Every other doc in `docs/` describes how to build something; this
one says what to build and what to refuse. Read it before scoping a feature,
before adding a tab, and before arguing that something belongs in the roadmap.

## Purpose

Okta's admin console shows you a **curated subset** of what your admin role can
actually do, and it never explains **why** access is the way it is. Unbound for Okta
removes both limits — with the explanation, preflight, audit, and undo the
console would not have given you either.

Two differentiators, one table-stakes tier:

| Tier             | What it means                                                    |
| ---------------- | ---------------------------------------------------------------- |
| **Explain**      | Why this access exists, what would change it, what would break   |
| **Unbind**       | The actions your role entitles you to that the console withholds |
| **Table stakes** | Browsing, search, CSV export — necessary, not differentiating    |

A feature that is not in a differentiating tier is capped, not championed.

## Who it is for

Okta administrators at orgs large enough that "why does this person have that"
is a recurring ticket rather than a curiosity — and the security teams who
review extensions before approving them. Distributed publicly, so a feature must
survive orgs we have never seen: no assumptions about org size, naming
conventions, or which profile attributes exist.

## The jobs

| #   | Job                                          | Tier         |
| --- | -------------------------------------------- | ------------ |
| J1  | "Why does this person have (or not have) X?" | Explain      |
| J2  | "If I change this, who breaks?"              | Explain      |
| J3  | "Why are these two people different?"        | Explain      |
| J4  | "Is this population healthy?"                | Explain      |
| J5  | "Prove it to an auditor"                     | Table stakes |
| J6  | "Now fix it"                                 | Unbind       |

J6 is where the product is weakest and where the console is most restrictive.

## Outcomes

There is no backend and no telemetry, so these are task-shaped, not dashboards.

- **O1 — Time-to-answer.** A "why does X have Y" ticket goes from several console
  tabs and a hand-read rule expression to one panel and under a minute.
- **O2 — No blind writes.** Every mutating verb shows a preflight or predicted
  impact before it commits. This is an invariant, not a per-feature choice.
- **O3 — Every answer is defensible.** No claim on screen without evidence behind
  it. Where the evidence is missing or was deduced, the panel names the absence
  and its reason rather than qualifying the claim: it **asserts or withholds, and
  never hedges**. Enforced in code, and the evidence is carried in the type rather
  than in the wording, so copy can be edited without moving a correctness gate.
  See `claims.md`.
- **O4 — Zero trust cost.** Passes an enterprise extension review cold. See
  `security.md`. Already true; protect it.
- **O5 — Sprawl reduction.** The only outcome measurable in-product: clutter
  score before and after.

## Two rules for information architecture

> **Rule 1 — A tab is a question you arrive with, not an object type you own.**
> Object types live at the detail rung. If a tab cannot state its question in one
> sentence that no other tab answers, it is not a tab.

> **Rule 2 — An action lives on the ActionBar of the entity it mutates, and
> nowhere else.** A verb reachable only from a context-detected surface is a
> bug, not a shortcut.

One stated exception ([ADR-0023](adr/0023-the-app-rung-may-add-people-to-a-group.md)):
a rung may run a write on another entity when its object is a result **that rung
computed**, from the section that computed it, through the house verb contract with
a preflight that re-reads the entity it mutates. The app rung's Profiles pane adds
the people its scan found to the one group that fits them; the button names the
group. A selection or a detected page is never such an object.

### The tab map

| Tab       | Its one question                               | State                                                                   |
| --------- | ---------------------------------------------- | ----------------------------------------------------------------------- |
| Home      | What can the panel do in my org?               | Shipped — replaced Overview                                             |
| Users     | Why does this person have what they have?      | Has a detail rung                                                       |
| Groups    | Who is in this and why?                        | Has a detail rung                                                       |
| Apps      | Who can reach this, through what?              | Has a detail rung                                                       |
| Rules     | What does this do, and what breaks?            | Has a detail rung                                                       |
| Export    | Give me the evidence                           | Done; capped                                                            |
| History   | What changed, and can I undo it?               | Needs widening                                                          |
| Policies  | How do people sign in to these apps?           | Has a detail rung                                                       |
| Selection | What have I ticked, and what can I do with it? | Shipped; in Go to even with nothing ticked                              |
| Explorer  | (developer tool)                               | Disabled: `FEATURE_FLAGS.explorer` is `false`, so it has no Go to entry |

**Policies deepened rather than dissolved.** One policy serves many apps, so its
rules belong on its own rung, not repeated under every app it governs. The rung
is read-only: header facts, then the policy's rules (ADR-0024).

**The five entity tabs share one grammar** — one list rung, one detail rung, one
word per concept, one export path (ADR-0024). The list's half is
[list-controls.md](./list-controls.md), the rung's half is
[page-shell.md](./page-shell.md) and [action-bars.md](./action-bars.md), and the
words are in [claims.md](./claims.md).

**Overview is dissolved, not restyled.** A second, weaker rendering of entities that
already have detail rungs is not a tab. Home holds what a detail rung structurally
cannot: what the panel can do across the org, by kind, and the way into each of it
from wherever the reader is. Home lists **tasks**, not features: a task is something
an admin wants done, a row on Home that names the outcome and leads to the feature
that does it; a feature is something the app can do, recorded with its status in
[features.md](./features.md). One task can be done through more than one feature and
one feature can serve several tasks; a row leads to the most direct one. The rows'
rule and wording are [home-feature-list.md](./home-feature-list.md) ("Home's feature
list").

- **Search.** The jump bar over the org snapshot, first on the page because it takes
  focus when Home opens. Its placeholder names both halves of Home: "Search by name,
  email or id, or choose a task below". It is drawn only while Home is live: with no
  Okta tab, the session signed out or the tab not answering, there is no search, a
  query typed before the session ended goes with it, and focus Home would have put in
  the search goes to the selected kind.
- **Spine — tasks by kind.** One container: Users, Groups, Apps, Rules and Policies
  down its left edge as a vertical tablist, the chosen kind's tasks in the body. Each
  task is a verb-led row with a second line, from one registry
  (`src/sidepanel/components/home/spine/taskRegistry.ts`), and one press does
  something true today: it lands on the feature itself — the page, pane, check or
  verb that answers it — stopping short only at the feature's own confirm. A task
  whose destination has no entry point yet (Export, History) is left out, never
  shown disabled. A task with nothing to act on opens a chooser of its kind in place:
  the Okta tab's page first, then pins, then a search; a task between two entities
  asks for both, one after the other, in the same place.
- **The subject.** When the live Okta tab is on a user or group, a quiet chip at the
  foot of the kinds offers it; **Use here** makes it Home's subject. Every task of its
  kind then takes its name, and the other kinds lift the tasks that involve it under
  "With" its name. Nothing is read until the reader says Use here, and then only a
  group's member count, so the roster tasks can state their exact cost. The subject is
  held in memory and released by Stop using, by closing the Okta tab, or by a change
  of org. The pill's Show here navigates; Home's Use here does not
  ([page-shell.md](./page-shell.md#two-subjects-two-lines)).
- **The contract line.** One sentence under Spine: "Each task leads to the page or
  check that answers it. Nothing changes in Okta until you confirm there." With no
  Okta tab the tasks are plain text and the sentence says they wait for one; with the
  session signed out or the tab not answering, the sentence says they wait for the
  panel to reach the session. In all three states Home offers no search, no Use here
  and no row that presses; the panel top names the connection once.
- **Pinned.** The reader's pins as compact rows: tap one to open it, or unpin it with
  Undo. Home lists pins and does not make them: the Menu's Pin action, on an open
  user, group, app or rule page, is where pinning happens. Home reads nothing for a
  pin; its facts live on its own page.

A new reader meets one strip above Spine inviting them to the user guide; there is
no greeting (ADR-0012, `docs/guide.md`).

Home no longer carries org-wide reports. They live in Export, which resolves every
count through `export/countResolution.ts`.

## Write verbs — the Unbind bar

A write earns its place by clearing this bar. Answer all four before building —
in the PR description, or in an ADR if the approach is one a reviewer could
reasonably disagree with:

1. **What the console does instead, and why ours is better.** If the console does
   it well, we do not build it.
2. **The preflight** — what the admin sees before committing (O2).
3. **The reversal** — what is captured so undo can _restore_, not just log.
4. **The blast radius** — never write an attribute a feeding rule reads without
   naming the rule and the membership change it would cause.

### Three reversibility classes

Verbs sort into reversible-on-the-row and destructive-behind-More
(`action-bars.md`). A third class exists and needs its own treatment:

- **Reversible** — defaults to the action row.
- **Destructive but restorable** — behind **More**, confirm modal, prior state
  captured so undo restores.
- **Irreversible** — no prior state exists to capture. Set Password is the
  archetype: you cannot restore a password. These need a confirm that says so in
  plain language, and an audit entry that records the act without pretending it
  can be undone. **Do not ship an irreversible verb whose confirm implies
  otherwise.**

### Ranked Unbind backlog

| Verb                                  | Why it clears the bar                      |
| ------------------------------------- | ------------------------------------------ |
| Admin roles — view, then grant/revoke | Console has no "who has what" list at all  |
| Verify Factors                        | Console can reset a factor, not verify one |

Bulk attribute edit over a filtered group, adding a group from Compare's diff and
setting a chosen password have shipped; [features.md](./features.md) records them
under "Bulk-edit filtered members", "Compare two users page" and "Set a password".
A group page lists the admin roles it carries; granting and revoking roles is
unbuilt.

Every one of these is a **named** operation with knowable consequences, which is
what makes rules 1–4 above satisfiable.

## What we deliberately do not build

Recorded so it is not re-litigated. See also the parked list in
`features-plan.md`.

- **Free-form Explorer writes.** A generic method-and-body box is the one write
  surface that cannot be preflighted, explained, audited meaningfully, or undone,
  because it has no known semantics. It breaks O2 and O3 by construction. If the
  Explorer ever writes, it replays documented operations; it does not accept
  arbitrary bodies. It is GET-only today.
- **Anything that sends data to a third party.** Kills O4 outright.
- **Cross-tenant work.** The single-tab session model cannot address two tenants,
  and persisting credentials to fix that is not on the table.
- **Cosmetic tweaks to Okta's own pages.** A side panel supersedes them.
- **HTML scraping of console pages.** Fragile, and against "every response is
  untrusted, no hand-built HTML."

## How this doc relates to the roadmap docs

- **This doc** — purpose, outcomes, tiers, and the bar a feature must clear.
- [features-plan.md](./features-plan.md) — the ranked backlog and UX sketches.
