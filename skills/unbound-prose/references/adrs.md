# ADR drafts (`docs/adr/`)

## What this covers

Only a record you are drafting, or one still marked Proposed that the owner
asked you to revise. An accepted record is left exactly as it is. If you find a
mistake in one, report it to the owner.

`docs/adr/README.md` owns the format, the status rules and the test for whether
a record should exist at all. Read it before you start.

## The voice

An ADR is the one place in this repo where the long version belongs. It is an
argument written by someone who was there: what the situation was, what was
considered, what was chosen and what it costs. History, rejected options and
the owner's own choices are the content, so keep all of them.

Two openings from the shelf show the register:

- `docs/adr/0020-the-rules-pane-runs-every-rule-against-the-user.md:7`: "An
  admin asking "what will Okta do with this person" has two partial tools."
- `docs/adr/0018-the-request-log-counts-what-it-did-not-send.md:15-17`: "The
  History tab shows the requests that went out and is silent about the ones the
  extension chose not to send."

Both start from what an admin or a maintainer would notice, and both get to the
problem in a sentence.

Some habits that help:

- Write the context so a reader who has never seen the feature can follow it.
  Define the term of art the first time it comes up.
- State each rejected option fairly, then say why it lost. One or two sentences
  each is enough.
- Give numbers where the decision turned on them.
- State the resulting rule in the owning spec as well. `docs/adr/README.md`
  explains why.

## The tells that show up here

An ADR can keep things a spec cannot, so the list is short: the closing maxim,
the slogan used as a bold lead, and the em dash. Contrast is often earned here,
because the other half is usually an option that was really on the table.

## Before and after

### A slogan as the lead

Before, `docs/adr/0020-the-rules-pane-runs-every-rule-against-the-user.md:143-145`
(Proposed):

> **A cost gate, not a hope.** The pass is synchronous. A test assesses 1,000
> generated rules and must finish within 100 ms; a pass that does not reopens
> this record and moves the pass into chunks.

After:

> **The pass has a cost gate.** The pass is synchronous. A test assesses 1,000
> generated rules and must finish within 100 ms; a pass that does not reopens
> this record and moves the pass into chunks.

### A contrast that stays

`docs/adr/0016-the-sentence-lens-is-the-cross-surface-editing-model.md:20`
(Proposed):

> **The editor is a lens over the expression tree, not a second model.**

Leave it. The next item in that record is "do not port the prototype's model",
so a second model was a real option and the contrast records the choice.

### A rejected option that stays

`docs/adr/0019-the-group-rungs-hooks-take-its-client.md:126-127` (Proposed):

> **Pass the whole client, not a `Pick`.** It is shorter, and it hides what each
> hook is allowed to call and makes every test double a full facade. Rejected.

Leave it. A general-purpose style pass would cut this as an objection nobody
raised. Here it is the reason the record exists: someone will propose this
again, and the answer is already written down.

### A flourish on a rejection

`docs/adr/0007-verb-cost-in-two-quotes.md:26-27` is accepted, so it stays as it
is. It is shown here because new drafts copy its manner:

> **Quote a range.** _"Takes 3 to 900 requests."_ This is the qualifier the rule
> forbids, wearing a number's clothes.

In a new draft, write the same rejection as:

> **Quote a range.** _"Takes 3 to 900 requests."_ This is the qualifier the rule
> forbids.

## When a spec sends you here

A spec rewrite will often flag a paragraph of history to move into a record.
Check `docs/adr/README.md` first to see whether the story clears the bar for
one. If it does not, tell the owner and let them decide where it goes. Leave it
in the spec until they do.
