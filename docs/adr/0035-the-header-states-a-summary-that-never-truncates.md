# 0035 — The header states a summary that never truncates

Status: Accepted — 2026-12-09

## Context

ADR-0024 gave every entity rung one detail template, opening on "`PageHeader` facts from a
pure per-entity builder". Those facts were drawn as a grid of label-over-value cells, every
label and value truncated, the rows flattened, so the header's height could not depend on
the entity. At the panel's common widths (roughly 320 to 600px) a cell is about 100px wide,
and the values that matter most are the long ones: `PASSWORD_EXPIRED`, "Expires in 12 days,
12 Mar 2027", "OpenID Connect", "Individual assignments", "Held in this panel only". They
were cut short, and the `title` that was meant to recover them often carried an
explanation instead of the value. A header that hides what it says is worse than a taller
one.

Half the cells were timestamps (Created, Updated, Profile, Membership, Last login), and the
rungs already state them in an About or Profile section, so the grid was spending its width
on facts read least often.

## Decision

**The header states a per-entity summary, and no part of it is ever cut short.** The
descriptor carries `summary: { lead, counts, notice }` instead of fact rows, and the shared
`HeaderSummary` draws it:

- **lead**: a status dot and the status in the panel's words (`Password expired`, `Broken`,
  `Okta group`), then the traits that say what kind of thing the entity is (`SAML 2.0`,
  `Priority 1`) or, for a user, when they last signed in. It wraps.
- **counts**: at most four `value label` pairs. Each pair is kept whole and the row wraps
  between them. A count not yet read is left out, never `0`.
- **notice**: at most one line an admin must notice (a signing certificate near or past
  expiry, a Broken rule, where a builder draft lives), in its tone. It wraps.

A container query lays it out: under 26rem of header the counts stack under the lead; wider,
they share its line behind a rule.

**Timestamps leave the header for the body.** Each rung states its dates where it already
describes the entity: a group's About section, a user's Profile pane, a rule's In Okta
section and a policy's About section. A user's last sign-in stays in the header as the
lead's trait, because it answers "is this account in use", not "when was it edited".

This amends ADR-0024's "`PageHeader` facts" clause to "`PageHeader` summary"; the rest of
that template stands.

## Consequences

- The header's height now depends on the entity and the panel's width: a notice or a narrow
  panel adds a line. The sticky collapse and `--header-h` measure the band as it is, so the
  strip still docks flush.
- Labels must explain themselves without a tooltip (`assigning rules` and `rule references`,
  not two `rules` told apart by `title`).
- A builder decides one notice. A rule builder on a Broken rule shows the draft notice; the
  Broken mark still leads.
- Every count and status word is plain text in reading order, so a screen reader hears the
  whole summary with no cell labels to skip.
