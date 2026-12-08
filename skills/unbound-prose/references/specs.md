# Specs (`docs/*.md`)

## The voice

A spec is read by someone about to change the thing it describes. Tell them
what to do, and give the one reason that would change how they do it. Write it
the way you would explain it across a desk: plain, first-hand, with the real
component names.

A good spec paragraph in this repo is `docs/selection-verbs.md:41-42`: "A verb
names the partitions it acts on. It does not appear until every one of them is
non-empty." The numbered steps under "Adding a chapter" in `docs/guide.md` are
another: each step is one action and names the file.

Some habits that help:

- Lead with the instruction. The reason follows in the same sentence or the
  next one.
- Give one clause of reason. If the reason needs a paragraph, it is an argument,
  and arguments live in `docs/adr/` (`docs/adr/README.md` explains the split).
- Define a term of art the first time it appears if a reader new to the area
  would not know it. "Rung", "strip", "basket" and "walk" are everyday words in
  this codebase and mean nothing to a newcomer. A few words in passing is
  enough.
- Name the section for what it holds. Someone will search for it.
- When a spec leans on `docs/claims.md`, link to it. Re-arguing it in each doc
  is how the verdict voice spread.
- `docs/README.md` sets the length each doc should stay under. If your edit
  pushes a doc past it, say so in your report.

## The tells that show up here

Closing maxims, contrast by default, epigram headings, counts in front of
lists, incident stories, and bold in the middle of sentences. Each one has an
entry in `tells.md`.

## Before and after

### One clause of reason

Before, `docs/page-shell.md:41-46`:

> **The scroll root carries `overflow-anchor: none`.** A pinned `PageHeader`
> collapses its facts row, losing height _above_ the viewport; Chrome's
> anchoring reads that as unintended reflow and pulls `scrollTop` back far
> enough to un-pin the header, which re-expands it, which re-pins it — the
> panel grew and shrank in a loop for anyone scrolling slowly. Every height
> change in this scroller is intentional, so there is nothing here for anchoring
> to protect.

After:

> **The scroll root carries `overflow-anchor: none`.** Without it, Chrome's
> scroll anchoring un-pins the collapsing `PageHeader`, and the panel grows and
> shrinks in a loop.

In the report: "Flagged to move to an ADR: the full mechanism (the facts row
collapsing above the viewport, `scrollTop` pulled back, the header re-expanding
and re-pinning), and the claim that every height change in this scroller is
intentional."

### A maxim after the rule

Before, `docs/claims.md:49-52`:

> There is no fourth option. Shipping the claim with a qualifier attached is not
> on the list, and neither is shipping it bare and hoping.
>
> A hedge that survives review is a bug that was documented instead of fixed.

After:

> Shipping the claim with a qualifier attached is not on the list, and neither
> is shipping it bare and hoping.

The rule is untouched. The two lines that only restated it are gone, and both
go in the report.

### A contrast nobody asked for

Before, `docs/selection-verbs.md:66-68`:

> A converter is additive **by construction**, not by convention: `VerbContext`
> hands it `addMany` and there is deliberately no `clearKind` on it, so no verb
> can discard what the reader ticked.

After:

> A converter can only add. `VerbContext` hands it `addMany` and has no
> `clearKind`, so no verb can discard what the reader ticked.

### A heading someone can find

Before, `docs/selection-verbs.md:39`:

> ## `needs` is the whole gating story

After:

> ## `needs` decides when a verb appears

Search the repo for links to the old anchor first. If something links to it,
keep the heading and report it.

### A count that had gone stale

Before, `docs/page-shell.md:34`, with five bullets under it:

> Three rules follow:

After:

> These rules follow:

## A contrast worth keeping

`docs/scheduler.md:37-38` calls a hand-rolled `Promise.all` "a bug" and then
says what is lost: "no operation row, no live counts, no cancel". That is a
real mistake with its real cost, so it stays as written.
