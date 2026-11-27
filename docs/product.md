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
That is not a coincidence — it is the opportunity.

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
  See `claims.md` — this is the moat. Anyone can list groups; nobody else refuses
  to guess.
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

| Tab      | Its one question                          | State                       |
| -------- | ----------------------------------------- | --------------------------- |
| Home     | What can I learn about where I am?        | Shipped — replaced Overview |
| Users    | Why does this person have what they have? | Has a detail rung           |
| Groups   | Who is in this and why?                   | Has a detail rung           |
| Apps     | Who can reach this, through what?         | Has a detail rung           |
| Rules    | What does this do, and what breaks?       | Has a detail rung           |
| Export   | Give me the evidence                      | Done; capped                |
| History  | What changed, and can I undo it?          | Needs widening              |
| Policies | How do people sign in to these apps?      | Has a detail rung           |
| Explorer | (developer tool)                          | Demote behind advanced      |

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
cannot: questions that cross entities, asked from wherever the reader is.

- **Search.** The jump bar over the org snapshot, first on the page because it takes
  focus when Home opens.
- **Concierge.** A greeting, the page the live Okta tab is on, and three questions
  about it, until the reader acts on that page; they return on the next. Each card says what running it will spend, or what the reader still
  chooses. It doubles as the first-run welcome (ADR-0012, `docs/guide.md`).
- **Ask.** A sentence composer: five verbs (Compare, Access, Compose, Find, Build),
  typed slots, and an answer that hands off deeper into the extension. Only the page
  entity, or a value the reader tapped, fills a slot — a counterpart is never
  guessed. A question the reader completes answers at once, unless answering would
  walk something sized by the org (a group roster, a user search) or exceed five
  requests; then Run waits beside its quote
  ([ADR-0013](adr/0013-an-ask-that-walks-nothing-org-sized-runs-itself.md)). Every
  answer is complete or says what it withheld and why.
- **Pinned.** The reader's pins as compact rows: tap one to open it, or unpin it with
  Undo. Home reads nothing for a pin; its facts live on its own page.

Home no longer carries org-wide reports. They live in Export, which resolves every
count through `export/countResolution.ts`. `I-012` (tiered snapshot depth) is the
gate on deepening them.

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

| Verb                                      | Why it clears the bar                         |
| ----------------------------------------- | --------------------------------------------- |
| Bulk attribute edit over a filtered group | No console equivalent; entered from an answer |
| Add group from Compare's diff             | The diff is computed; the write is not wired  |
| Set Password to a chosen value            | Console offers only email reset / random temp |
| Admin roles — view, then grant/revoke     | Console has no "who has what" list at all     |
| Verify Factors                            | Console can reset a factor, not verify one    |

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
