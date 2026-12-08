# Source comments

## The rule

`docs/development.md` ("Documentation comments") owns the rule. As the owner
has set it for this skill:

- A module opens with a short header: `@module`, then a `@description` of about
  two lines, then a pointer to the doc that holds the depth when there is one.
- An exported field or prop gets a comment only when its name does not already
  say it.
- The why lives in `docs/`. A comment gives a reader enough context to work in
  the file.

If `docs/development.md` says something different when you read it, the doc has
not caught up with the owner's decision yet. Follow the list above and mention
the mismatch in your report.

## The voice

Write for the next person, or agent, who opens the file with no memory of why
it looks this way. Tell them what the code cannot show: a hazard, a constraint
from outside the file, the reason an obvious simplification would break
something.

The best header we found is `src/sidepanel/cache/keys.ts:3-6`. It says what the
module is, then gives the one hazard: a writer and an invalidator that disagree
by one character "do not error", they "address different entries, and the stale
one is served forever". Nobody would guess that from the code, and it changes
how you edit the file. (That header has an em dash in it. If you rewrite it for
another reason, replace the dash then.)

## The tells that show up here

- **A header that copies the spec.** The two copies drift, and nobody knows
  which is right.
- **A comment that reads the name aloud.** "Visible label." on a field called
  `label`.
- **A decision record in a comment.** Ticket ids, record numbers and the story
  of what the code used to do. Those belong in `docs/` or in the commit.
- **Stock words.** "Honest", "deliberately" and "load-bearing" used as
  emphasis.

## Before and after

### A header that copies the spec

Before, `src/sidepanel/components/panelTop/PathLine.tsx:1-23`: a 23-line header
that restates the path field's layout, the fold rule and the id control, all of
which `docs/page-shell.md` already describes. It opens:

> @description The path field on the panel top's first row: where the _panel_
> is, and the way back.

After, the whole header:

> @module sidepanel/components/panelTop/PathLine
> @description The path field on the panel top's first row: where the panel is,
> and the way back. Layout and folding rules: `docs/page-shell.md`.

Before you cut, check that each fact in the old header is in the doc. Report
any that is not, so it can be added to the doc.

### A comment that reads the name aloud

Before, `src/sidepanel/components/panelTop/PathLine.tsx:32-37`:

> /\*\* Stable React key. \*/
> key: string;
> /\*\* Visible label. \*/
> label: string;
> /\*\* Go back to this level. \*/
> onSelect: () => void;

After:

> key: string;
> label: string;
> /\*\* Go back to this level. \*/
> onSelect: () => void;

`onSelect` keeps its comment because the name does not say where selecting
goes.

### A doc block that says nothing

Before, `src/sidepanel/components/home/GuideInvite.tsx:19-23`:

> Render the invitation.
>
> @param props - See {@link GuideInviteProps}.

After: no block. The component's name and its typed props already say this,
and the module header above it explains what the invitation is.

### Stock words and a lecture

Before, `src/sidepanel/hooks/useFirstRun.ts:12-14`:

> Both are three-valued until their storage read lands: `unknown` is the honest
> answer for that window, and neither the intro nor the invitation is shown on a
> guess (`docs/claims.md`: absent is not zero).

After:

> Both are `unknown` until their storage read lands, and neither the intro nor
> the invitation is shown until then (`docs/claims.md`).

## Things to leave alone

- A comment that explains a deliberate quirk, such as one marked
  `CHARACTERIZED:`. Shorten it if it runs long, and keep the fact.
- The reason on an `eslint-disable` line.
- Comments under `src/guide/`, which have their own dash rule and test
  (`docs/guide.md`, "Copy voice").
- Old record numbers cited in comments. `docs/adr/README.md` describes the
  sweep that will deal with them. Do not add new ones.
