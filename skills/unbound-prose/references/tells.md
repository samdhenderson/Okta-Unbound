# The tells, and what good sounds like

Every example here is quoted from this repo. Line numbers were read on
2026-12-05 and will drift, so search for the quoted text if a line has moved.
Quoted "before" text keeps its original punctuation, dashes included.

## What good sounds like

These passages fit what the owner asked for: first-hand, warm, specific, and
light on jargon.

- The Rules chapter, `src/guide/chapters/rules.tsx`: "A group rule is a sentence about people:
  whoever matches its condition goes into its target groups." It defines the
  term in passing, for a reader who has never opened a rule.
- `PRIVACY.md:14-16`: "The extension does store a meaningful amount of your
  org's data on your own machine, and some of that data is personal. This policy
  describes exactly what, where, for how long, and how to get rid of it." It
  says the uncomfortable thing plainly and then tells you what comes next.
- `docs/adr/0018-the-request-log-counts-what-it-did-not-send.md:15-17`: "The
  History tab shows the requests that went out and is silent about the ones the
  extension chose not to send." One sentence, and you know why the record
  exists.
- `src/guide/chapters/users.tsx:315`: "Most questions about access start with a
  person." It opens where the reader already is.
- `docs/adr/README.md:48-52`: "The corpus grew to 74 records and roughly 12,000
  lines, and every convention in the project came to be cited by number." This
  one is first-hand in the way we want. It carries about as many figures as a
  paragraph should, so treat it as the upper bound for numbers.

## The closing maxim

A short line after the point that restates it as a saying. The owner wants
these cut on every surface.

Before, `docs/product.md:43-44`:

> J6 is where the product is weakest and where the console is most restrictive.
> That is not a coincidence — it is the opportunity.

After:

> J6 is where the product is weakest and where the console is most restrictive.

Before, `docs/product.md:59-60`:

> See `claims.md` — this is the moat. Anyone can list groups; nobody else
> refuses to guess.

After:

> See `claims.md`.

The removed lines go in your report with what they claimed. Here that is a
claim about competitors, and the owner may want it kept somewhere as a plain
statement.

## Contrast by default

"X, not Y" where nobody proposed Y. The second half exists to make the first
sound bigger.

Before, an earlier draft of `docs/claims.md`:

> A withheld answer is a placeholder, not a resting state. It is the third
> choice of three, taken because the first two were not available _yet_

After:

> A withheld answer is the third choice of three, taken because the first two
> were not available _yet_

Before, `docs/claims.md:190-191`:

> `not-predicted` always carries a `WithheldReason`; it is a quieter way of
> saying no, never a shrug.

After:

> `not-predicted` always carries a `WithheldReason`.

Keep a contrast when the other half is a real mistake. `docs/scheduler.md:26-27`
says to read a cancelled request "with `wasCancelled(result)`, never from the
error string", and reading the error string is exactly what someone would try.

## The epigram heading

A heading written to be quoted. A reader scanning for "when does a verb show
up" will not find it.

Before, `docs/selection-verbs.md:39`:

> ## `needs` is the whole gating story

After:

> ## `needs` decides when a verb appears

Search for links to the old anchor before you rename a heading.

## The count

A number in front of a list is a claim about the list. It goes stale the first
time someone adds a bullet.

Before, `docs/page-shell.md:34`, above five bullets:

> Three rules follow:

After:

> These rules follow:

Before, `docs/guide.md:48`:

> Three things make the web build different, and only three:

After:

> The web build differs in these ways and no others:

## The em dash

New prose has none. When you are rewriting a passage that has one, choose the
mark that says how the two halves relate.

Before, `src/sidepanel/components/groups/detail/groupDetailView/GroupDetailViewOverlays.tsx`:

> Reads the user and their groups — two requests, writes nothing.

After:

> Reads the user and their groups. Two requests, and nothing is written.

Watch for the colon taking the dash's place in every sentence. Use a full stop
when the second half can stand alone.

## The incident

A spec that tells the story of a bug. Keep one clause of reason, and flag the
story to move to an ADR.

Before, `docs/guide.md:278-280`:

> **It draws no text.** The card once shipped an `IndexSizeError` to every phone
> by measuring SVG text in a subtree the browser was not drawing; this one
> measures nothing at all, so that class of bug cannot recur here.

After:

> **It draws no text.** It measures nothing, so it cannot fail by measuring SVG
> text in a subtree the browser is not drawing.

In the report: "Flagged to move to an ADR: the card once shipped an
`IndexSizeError` to every phone."

## Stock words

A few words turn up far more often than a person would use them: "honest",
"load-bearing", "by construction", "for free", "the whole story", "is the
point". Each one is fine once. When you see one, ask what it is standing in for
and say that.

Before, `src/sidepanel/hooks/useFirstRun.ts:12-14`:

> Both are three-valued until their storage read lands: `unknown` is the honest
> answer for that window, and neither the intro nor the invitation is shown on a
> guess

After:

> Both are `unknown` until their storage read lands, and neither the intro nor
> the invitation is shown until then

## Bold on everything

`docs/` has about 1,850 bold spans in about 100,000 words. A bold lead on a rule
is house format and stays. Bold in the middle of a sentence for emphasis is the
thing to stop adding. When every paragraph has a bold phrase, the reader can no
longer tell which ones are rules.
