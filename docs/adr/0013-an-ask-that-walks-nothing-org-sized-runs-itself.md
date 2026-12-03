# 0013 — An Ask that walks nothing org-sized runs itself

Status: Accepted — 2026-10-04 · Amended — 2026-12-02 (see the end: the Ask card is retired)

## Context

Home's Ask card asked the reader to press Run after completing every
sentence, with the quote printed under it (ADR-0007's posture: spend is
visible before it happens). In practice the press was a toll. Almost every
question is cheap: one user's group list, one app's assignments, the org's
rules. Pressing Run after filling the last blank told the reader nothing they
had not already decided.

The obvious fix, "run when the quote has no walks", does nothing. Cold, every
Ask verb's quote names a walk: Compare walks each user's groups and apps,
Access always walks the user's groups fresh, and Find walks a user search. A
gate on "no walks" fires only on a repeat question with everything in memory.

Running everything unasked is the other extreme. One pick of a 50,000-member
group would spend hundreds of reads before the reader could react.

## Decision

**A complete sentence the reader completed runs at once, unless its quote
could grow with the org.** That means either of two things:

- **A walk sized by the org's population**: a group roster (`membership`) or a
  user search (`user-search`). Their length is the org's size, not the
  question's.
- **More than `AUTO_RUN_MAX_REQUESTS` (5) requests.** A roster whose member
  count is in memory is quoted as exact pages, so a large group arrives as a
  number, not as a walk.

Every other walk is one entity's list and runs without asking. A question that
waits shows Run with its quote beside it, exactly as before. The gate reads
the typed `VerbCost` (`sidepanel/ask/autoRun.ts`), never the sentence. The
walk kinds are a `Record<WalkKind, boolean>`, so a new kind cannot compile
until someone decides which side it falls on.

**Only the reader arms a run.** The reducer's `armed` flag is set when a reader
fill, verb switch, or landed question (card, Then chip, history row)
completes the sentence. The open page completing a sentence never arms it, so
a page change never spends. With no Okta tab connected nothing auto-runs:
Run is offered, and pressing it says why it cannot.

## Consequences

**Spend is still visible, just not always beforehand.** A run that did not
wait reads through the scheduler like every other run, so the activity bar
shows it with Cancel. The quote before Run survives exactly where it matters:
reads whose length the reader cannot infer from the sentence.

**Run is omitted, not disabled.** It appears only while it is on offer (a
complete sentence that waits, or a failed run to retry). This follows the
house rule that a verb with no live handler is not shipped `disabled`.

**The ceiling is a number someone chose.** Five requests is a thousand group
members at the page size. It is a constant, not a projection, and changing it
changes one line and its test.

## Amendment — 2026-12-02 (the Ask card is retired)

Home's Ask card, and with it `autoRun.ts`, `AUTO_RUN_MAX_REQUESTS` and the
Ask verbs' quotes, were deleted. Every Home task row now opens a page, pane or
check, directly or through a one-kind chooser (`docs/home-feature-list.md`).
The rule this record states outlives the card: **a walk whose length is the
org's size never runs unasked.** The rule preview
([ADR-0015](0015-rule-preview-population.md)) and Access Trace
([ADR-0021](0021-access-trace-resolver.md)) still cite it in that sense. The
"run a complete sentence at once" half has no surface left to apply to.
