# Product

The **why** doc. Every other doc in `docs/` describes how to build something; this
one says what to build and what to refuse. Read it before scoping a feature,
before adding a tab, and before arguing that something belongs in the roadmap.

Unfamiliar word? See the [glossary](./README.md#glossary).

## Purpose

Okta's admin console shows a curated subset of what your admin role can do, and
never explains why access is the way it is. Unbound for Okta removes both limits,
with the explanation, preflight (a read of what a write will change, made before it), audit and undo the console does not give you. Each feature sits in one of three tiers of value, which are not the **More** tier on an action strip.

| Tier             | What it means                                                    |
| ---------------- | ---------------------------------------------------------------- |
| **Explain**      | Why this access exists, what would change it, what would break   |
| **Unbind**       | The actions your role entitles you to that the console withholds |
| **Table stakes** | Browsing, search, CSV export: necessary, not differentiating     |

A feature that is not in Explain or Unbind is capped, not championed.

## Who it is for

Okta administrators at orgs large enough that "why does this person have that"
is a recurring ticket, and the security teams who review extensions before
approving them. The extension is distributed publicly, so a feature must survive
orgs we have never seen: no assumptions about org size, naming, or which profile
attributes exist.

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

There is no backend and no telemetry (usage data sent back to us), so outcomes are task-shaped.

- **O1, time-to-answer.** A "why does X have Y" ticket goes from several console
  tabs and a hand-read rule expression to one panel and under a minute.
- **O2, no blind writes.** Every mutating verb (an action the panel offers, such as Add or Deactivate) shows a preflight or predicted
  impact before it commits.
- **O3, every answer is defensible.** No claim on screen without evidence behind
  it. Where the evidence is missing or was deduced, the panel names the absence
  and its reason: it asserts or withholds, and never hedges. See
  [claims.md](./claims.md).
- **O4, zero trust cost.** Passes an enterprise extension review cold. See
  [security.md](./security.md).

## Two rules for information architecture

> **Rule 1: a tab is a question you arrive with, not an object type you own.**
> Object types live at the detail rung. If a tab cannot state its question in one
> sentence that no other tab answers, it is not a tab.

> **Rule 2: an action lives on the ActionBar of the entity it mutates, and
> nowhere else.** A verb reachable only from a context-detected surface is a
> bug, not a shortcut.

A rung is one screen inside a tab, so the detail rung is one entity's own page. The ActionBar is
the row of verbs under a page header. A context-detected surface is a place on screen offered
because of the page the live Okta tab shows.

One stated exception ([ADR-0023](adr/0023-the-app-rung-may-add-people-to-a-group.md), an architecture decision record):
a rung may run a write on another entity when its object is a result that rung
computed, from the section that computed it, through the house verb contract with
a preflight that re-reads the entity it mutates. The app rung's Profiles pane adds
the people its scan found to the one group that fits them. A selection or a
detected page is never such an object.

### The tab map

| Tab       | Its one question                               | State                                                                   |
| --------- | ---------------------------------------------- | ----------------------------------------------------------------------- |
| Home      | What can the panel do in my org?               | Shipped                                                                 |
| Users     | Why does this person have what they have?      | Has a detail rung                                                       |
| Groups    | Who is in this and why?                        | Has a detail rung                                                       |
| Apps      | Who can reach this, through what?              | Has a detail rung                                                       |
| Rules     | What does this do, and what breaks?            | Has a detail rung                                                       |
| Export    | Give me the evidence                           | Done; capped                                                            |
| History   | What changed, and can I undo it?               | Needs widening                                                          |
| Policies  | How do people sign in to these apps?           | Has a detail rung                                                       |
| Selection | What have I ticked, and what can I do with it? | Shipped; in Go to even with nothing ticked                              |
| Explorer  | (developer tool)                               | Disabled: `FEATURE_FLAGS.explorer` is `false`, so it has no Go to entry |

The five entity tabs (Users, Groups, Apps, Rules, Policies) share one grammar:
one list rung, one detail rung, one word per concept, one export path
([ADR-0024](adr/0024-one-entity-grammar.md)). The list's half is
[component-primitives.md](./component-primitives.md), the rung's half is
[page-shell.md](./page-shell.md) and [action-bars.md](./action-bars.md), and the
words are in [claims.md](./claims.md). A policy's rules live on its own
read-only rung, not under every app it governs.

### Home

Home holds what a detail rung cannot: what the panel can do across the org, by
kind, and the way into each. It lists **tasks**: a task is something an admin
wants done, a row that leads to the most direct feature that does it. A feature
is recorded with its status in [features.md](./features.md); the rows' rule and
wording are in [home-feature-list.md](./home-feature-list.md).

- **Search.** The jump bar over the org snapshot (the background's saved copy of the org), first on the page because it
  takes focus when Home opens. It is drawn only while Home is live.
- **Spine, tasks by kind.** Home's spine is Users, Groups, Apps, Rules and Policies down the
  left edge as a vertical tablist, the chosen kind's tasks in the body. Each task
  is a verb-led row with a second line, from one registry
  (`src/sidepanel/components/home/spine/taskRegistry.ts`). One press lands on the
  feature itself, stopping only at its own confirm. A task with no entry point yet
  (Export, History) is left out, never shown disabled.
- **The subject.** When the live Okta tab is on a user or group, a chip (a small tag) at the
  foot of the kinds offers it; **Use here** makes it Home's subject. Every task of
  its kind then takes its name, and the other kinds lift the tasks that involve it.
  See [page-shell.md](./page-shell.md#two-subjects-two-lines).
- **The contract line.** One sentence under Spine: "Each task leads to the page or
  check that answers it. Nothing changes in Okta until you confirm there." With no
  Okta tab, a signed-out session or a tab that does not answer, the tasks are plain
  text, with no search, no Use here and no pressable row.
- **Pinned.** The reader's pins as compact rows. Pinning happens in the Menu, on
  an open user, group, app or rule page.

A new reader meets one strip above Spine inviting them to the user guide
([guide.md](./guide.md)). Org-wide reports live in Export.

## Write verbs: the Unbind bar

A write earns its place by clearing this bar. Answer all four before building,
in the PR description or, for a contestable approach, an ADR:

1. **What the console does instead, and why ours is better.** If the console does
   it well, we do not build it.
2. **The preflight:** what the admin sees before committing (O2).
3. **The reversal:** what is captured so undo can restore, not just log.
4. **The blast radius:** never write an attribute a feeding rule (a group rule that fills a group) reads without
   naming the rule and the membership change it would cause.

Verbs fall into three reversibility classes ([action-bars.md](./action-bars.md)):

- **Reversible:** defaults to the action row.
- **Destructive but restorable:** behind **More**, with a confirm modal, and prior
  state captured so undo restores.
- **Irreversible:** no prior state exists to capture. Set Password is the
  archetype. These need a confirm that says so in plain language, and an audit
  entry that records the act without pretending it can be undone. Do not ship an
  irreversible verb whose confirm implies otherwise.

### Ranked Unbind backlog

| Verb                                 | Why it clears the bar                      |
| ------------------------------------ | ------------------------------------------ |
| Admin roles: view, then grant/revoke | Console has no "who has what" list at all  |
| Verify Factors                       | Console can reset a factor, not verify one |

Bulk attribute edit over a filtered group, adding a group from Compare's diff and
setting a chosen password have shipped ([features.md](./features.md)). A group page
lists the admin roles it carries; granting and revoking roles is unbuilt.

## What we deliberately do not build

- **Free-form Explorer writes.** A generic method-and-body box cannot be
  preflighted, explained, audited meaningfully, or undone, because it has no known
  semantics. It breaks O2 and O3. If the Explorer ever writes, it replays
  documented operations and does not accept arbitrary bodies. It is GET-only today.
- **Anything that sends data to a third party.** Kills O4 outright.
- **Cross-tenant work** (across two Okta orgs). The single-tab session model cannot address two tenants,
  and persisting credentials to fix that is not on the table.
- **Cosmetic tweaks to Okta's own pages.**
- **HTML scraping of console pages.** Fragile, and against "every response is
  untrusted, no hand-built HTML."

Parked and rejected backlog items are in [features-plan.md](./features-plan.md).
