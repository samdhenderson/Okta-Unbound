# 0005 — `ContextBar` carries session chrome, and that is a closed list of two

Status: Accepted — 2026-09-12 · Amended — 2026-10-02 (see the end: `ContextBar` is gone)
· Amended — 2026-11-25 (the panel top is two lines; ADR-0029)

## Context

`docs/page-shell.md` §"Two bars, two subjects" is one of the load-bearing rules of
the shell. `ContextBar` describes **the live Okta tab**; `PageHeader` describes
**what you are browsing**; the two must not converge, and the division is enforced
by removing overlap rather than by asking two adjacent bands to be read carefully.
The rule closes with a sentence that is about to become false:

> `ContextBar` holds a subject and the verbs that act on the live tab.

The entity-selection basket needs a control in the chrome. Its count has to be
visible from every rung, because the whole point of the basket is that a cohort is
assembled **across** rungs — users from a group's filtered member list, a group
from the Groups rung, a rule noticed in passing. A control that lives inside a tab
can only report what that tab contributed, which is the one thing the reader does
not need to be told.

So the question is not where the control fits nicely. It is whether `ContextBar`
is allowed to hold a control whose object is **neither** band's subject: the
basket is not the live Okta tab, and it is not the rung being browsed.

## The forced choice

Three options, and none of them is free.

**Put it in `PageHeader`.** Wrong subject in a different way — `PageHeader`
describes one entity, and the basket is a set spanning several kinds. It also
disappears on any rung with no header, and it would re-mount per rung, so the
count would flicker as you navigate.

**Give the basket its own band.** Honest about the subject, and unaffordable. The
shell budgets roughly 91px of fixed chrome at 360px across `ContextBar`, the rail
and `ActivityBar`; a fourth band would have to publish its own measured height and
would take room from the one scroller.

**Admit that `ContextBar` already holds something neither band owns.** It does.
`docs/action-bars.md` §"Refresh is app chrome" puts exactly one refresh in the top
bar, on every rung, in every tab — and refresh's object is _the panel_, not the
live tab and not the browsed entity. The rule as written was already an
approximation of the code.

## Decision

**`ContextBar` carries two things: the live tab's identity, and _session chrome_.**

Session chrome is a control whose object is **the panel session itself** — not the
live Okta tab, not the rung being browsed. It is a closed list of two:

1. **Refresh** — re-read whatever the panel is showing.
2. **Selection** — how many entities are in the basket, and the way into managing
   them.

`docs/page-shell.md` is amended in the same change to state the category and its
members, so the instruction is where a reader looks it up.

**The test for admitting a third member**, which exists so this does not become a
junk drawer:

- Its object is the **session**. If it acts on the live Okta tab it belongs to the
  first category; if it acts on one entity it belongs to `PageHeader`.
- It is **meaningful from every rung**. A control that is inert on six of nine tabs
  is a tab's control that escaped.
- It **fits on one line at 360px** without displacing the subject. The band does
  not grow, and the subject name is already competing for width.

A candidate that fails any of the three does not get in, and the list stays at two
until one does. Adding a third is itself a decision worth a record.

## Consequences

**The subject rule survives, narrowed rather than broken.** Neither band may
describe the _other's_ entity — that is still the convergence the rule exists to
prevent, and it is untouched. What the rule no longer claims is that everything in
`ContextBar` is about the live tab.

**The selection control must not disturb the trailing group.** The trailing group
is built so that the verb under the pointer never changes identity; a count that
grows from `1` to `12` would shift Refresh on every tick. Selection therefore sits
**left** of Refresh and expands **leftward**, out of flow, over the identity region
— the same thing the handoff offer already does.

**At zero it is absent, not `(0)`.** `docs/claims.md`: a verb with nothing to act
on is omitted. There is no reading state to represent either, because the basket is
held in memory (see `sidepanel/selection/selectionStore`), so it is never
"not yet known" — the count is either a real number or there is nothing to count.

**The cost we accept.** A reader glancing at the top of the panel now sees one
band mixing two kinds of fact: where Okta is, and what this session has
accumulated. That is a real loss of purity, and it is the price of the count being
visible from the rung where the next tick happens. The alternative costs a band we
do not have, and it is the reason this record exists rather than a line in a spec.

## Amendment — 2026-10-02

`ContextBar` is gone. The panel top (`components/panelTop/PanelTopChrome.tsx`)
replaced it, together with the tab rail and the session-expiry banner, as one white
row: `[mark] [address bar] [Selection] [Refresh]`.

- **The session chrome moved, unchanged.** Selection and Refresh sit at the trailing
  end of the panel top's row 1, in that order, Refresh last. Selection is still
  absent at zero.
- **The session state is a segment at the address bar's trailing end** —
  `Connecting`, `Live`, `No Okta tab`, `Reconnect`, `Sign in`. It states the panel's
  link to the Okta tab; it is not a control whose object is the session, so it is not
  a third member of the list.
- **The two subjects are now the address bar** (what the panel is browsing,
  published by the active tab's `PageHeader`) **and the mark with its handoff offer**
  (the live Okta tab). Neither describes the other's entity.
- **The closed list and its admission test are unchanged.** "Fits on one line at
  360px without displacing the subject" now reads as: fits on row 1 at 360px without
  displacing the address.

The fixed-chrome figure in §"The forced choice" (~91px across `ContextBar` and the
rail) describes the shell as it was; the panel top's designed height is in
`docs/page-shell.md`.

## Amendment — 2026-11-25

The panel top is two lines ([ADR-0029](0029-the-panel-top-is-two-lines.md)): the
chrome bar `[Menu] [Okta context] [Selection] [Refresh]` over the path line
`[Back] [section › crumbs › entity] [id]`.

- **The session chrome moved again, unchanged.** Selection and Refresh end the chrome
  bar, in that order, Refresh last. The admission test now reads: fits on the chrome
  bar at 360px without displacing the Okta context.
- **The session state left the address.** It is the chrome bar's Okta context, stated
  in words beside the offer it shares a subject with, and it gained the states the
  mark used to carry in colour: `Rate limited`, `Throttled`, `Sync failed`. It is a
  statement about the Okta tab, not a control whose object is the session.
- **Back is not session chrome.** It acts on what the panel is browsing, so it lives
  on the path line. The closed list stays at two.

## Amendment — 2026-11-25 (Selection in Go to)

Selection is listed in **Go to** as well as reached from its count
([ADR-0027](0027-ticked-rows-act-from-the-page-in-select-mode.md)). The count appears
only while something is ticked, so before this a saved collection was unreachable with
nothing ticked; an empty selection now opens on Collections. The session chrome is
unchanged and the closed list stays at two: Go to is navigation, not session chrome.
