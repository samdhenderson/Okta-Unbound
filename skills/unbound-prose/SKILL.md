---
name: unbound-prose
description: >-
  Write or edit prose in Unbound for Okta's voice: first-hand, warm, specific and
  light on jargon. Covers how the voice shifts across docs specs, ADR drafts,
  README and PRIVACY, source comments, UI copy and the user guide, the tells that
  make agent-written text read as machine-written, and the limits that hold
  everywhere (no added facts or hedges, code and numbers untouched, every claim
  kept). Use before writing or editing a spec, an ADR draft, a file header or doc
  comment, a UI string, a guide chapter or a PR description, or when asked to
  review copy, tighten a doc or fix the voice. Not for deciding which doc to
  update or keeping docs in sync with code (use unbound-docs). Never on an
  accepted ADR, generated files, LICENSE or code blocks.
metadata:
  version: "1.0.0"
---

# Writing prose in Unbound for Okta

## Scope and stance

When agents write in this repo, the text drifts toward one voice. Each paragraph
turns into a ruling: a maxim, a contrast with something nobody proposed, a
counted list, bold on the key phrase. We traced that back to `docs/claims.md`
being read as a style guide.

`docs/claims.md` governs what the panel claims on screen, and it governs the
factual statements a doc makes. It says nothing about how a sentence should
sound. A doc sentence does not need to be a verdict, and most of them read
better as a plain explanation.

The voice the owner asked for is first-hand, warm and specific. Write as someone
who worked on the thing and is telling a colleague about it. Name the real
component, and give a number when the reader needs it to act. When a term of art
comes up that someone new to the area would not know, define it in passing the
first time, the way the Rules chapter opens in `src/guide/chapters/rules.tsx`: "A group rule is a
sentence about people: whoever matches its condition goes into its target
groups." More model passages are at the top of `references/tells.md`.

## Modes

Pick the lightest mode that does the job.

- **Writing.** You are producing new prose. Read the reference for the surface
  first, then write.
- **Review.** This is the default for text that already exists. Report each
  finding as file, line, the tell, and a proposed replacement. Edit nothing.
- **Rewrite in place.** Use this when the owner names the file, or when the
  session's task says to rewrite. Every limit below still holds, and the report
  at the end is required.

## Limits that hold in every mode

- **Add no fact.** You may delete, reorder and reword. If a sentence needs a
  detail the text does not hold, ask the owner in chat as a multiple-choice
  question, or leave the sentence as it is.
- **Add no hedge.** The words and the reasoning are in `docs/claims.md`. A hedge
  or an estimate already in the text stays as written. Report it so the owner
  can decide whether to go and find the exact figure.
- **Leave the exact things exact.** Code spans, fenced blocks, paths,
  identifiers, numbers, dates, ids, type-union values, and any word from the
  "One word per concept" table in `docs/claims.md`.
- **Keep every claim.** If you remove a sentence, list it in your report with
  what it claimed.
- **Keep a heading that another file links to.** Search for the anchor before
  you rename one.
- **Keep the structure.** A table stays a table, a list stays a list, and a
  bold lead on a rule stays bold.
- **Leave accepted ADRs and generated files alone.**
- **Propose changes to `PRIVACY.md` and to UI strings.** A privacy sentence is
  a commitment and a UI string is product behaviour, so the owner decides the
  wording. A factual correction the session was asked to make is different:
  apply it and report it.

## The tells

`references/tells.md` has the full list with a before and after for each, all
taken from this repo. These account for most of what we found:

- **The closing maxim.** A short line after the point that restates it as a
  saying. Cut it on every surface, `docs/product.md` and `docs/claims.md`
  included.
- **Contrast by default.** "X, not Y" where nobody proposed Y. State X. Keep
  the contrast when Y is a mistake a reader would really make.
- **The epigram heading.** A heading should name what the section holds, in
  the words someone would search for.
- **The count.** "Three rules follow" is a claim about the list under it. Check
  it against the list, or drop the number.
- **The em dash.** New prose has none, on any surface. Use a full stop, a comma,
  a colon or parentheses. Existing dashes are replaced when you are rewriting
  the passage anyway. Nobody needs to hunt the rest, and there is no test for
  docs yet. The guide already has one (`docs/guide.md`, "Copy voice").
- **The incident.** A spec keeps one clause of reason. The longer story of what
  once went wrong belongs in an ADR, so flag it to move and say so in your
  report. Never delete it silently.

## By surface

| Surface | Read first | The voice in a line |
| --- | --- | --- |
| `docs/*.md` specs | `references/specs.md` | The instruction, then the one reason that changes what you do |
| `docs/adr/` drafts | `references/adrs.md` | The argument, first-hand, with history and rejected options kept |
| `README.md`, `PRIVACY.md` | `references/public.md` | A plain description for an admin and a security reviewer |
| File headers, doc comments | `references/comments.md` | Two lines and a pointer to the doc |
| UI strings | `references/ui-copy.md`, `docs/claims.md` | An admin's words: what happened, and what to do next |
| `src/guide/` | `references/guide.md`, `docs/guide.md` | Second person, brief, naming the entity |

The rules themselves live in the owning docs: `docs/claims.md` for on-screen
claims and vocabulary, `docs/guide.md` for the guide, `docs/development.md` for
comments, `docs/adr/README.md` for records, `docs/README.md` for doc length.
This skill points at them and does not copy them, because the owner changes
them. If a reference here disagrees with the owning doc, tell the owner.

## Before you finish

- Every number, path and identifier in your text matches the original.
- No sentence says something the original did not.
- Your own text has no em dash, no closing maxim and no unchecked count.
- If you touched the guide, `src/guide/copy.test.ts` still passes.
- If you proposed or changed a UI string, you searched tests and stories for
  the old text, and you checked Home's rows (`docs/home-feature-list.md`).
- Your report says what you changed, what you removed and what it claimed, what
  you flagged to move to an ADR, and what you left alone and why.
