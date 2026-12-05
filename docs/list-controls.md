# The list rung's controls

Every list rung carries the same two lines of furniture around its rows: a **filter row**
(the search field and the funnel that discloses the filter panel) above the list, and a
**count row** (the numbers, and the two controls that move the selection) directly on top
of the rows. Neither holds verbs — those are the strip's, in
[action-bars.md](./action-bars.md). This doc is the contract for both.

## The filter row

The shape is fixed, and three rungs share it: a search `Input size="lg"` with a leading
glyph, then a `FilterToggle`, rendered as the node the strip takes as its `subRow` so the
band and the list dock as one surface. The filter panel is a **sibling below the band** —
never `ActionBar`'s tier, which would let the panel outlive the control that closes it.

The tab shell owns the panel's open state and every axis it sets, so one set of values
drives both the panel and the filtered list; the panel itself is fully controlled and
states no counts of its own. `AppsToolbar` + `AppsFilterPanel`, `RulesSearchRow` +
`RulesFilterPanel`, and `GroupsTab`'s search row + `GroupFilterPanel` are the three. Groups
is the one rung that also renders its search row **outside** a band: in live-search mode
there is no selection and so no strip to dock into, and the toggle is dropped with the
panel it would disclose, because live results are not what the cached filters filter.

### `FilterToggle`

A raw `<button>` by decision, under [components.md](./components.md)'s §3 exception: the
primary-light active wash maps onto no `Button` variant, and `Button` emits
`aria-expanded`/`aria-controls` but no `aria-pressed`.

**It is icon-only.** The funnel already says "filters", so the word beside it said it
twice, and at 360px it spent width the `flex-1` search field needs. `label` therefore sets
the **accessible name only** and is never rendered: it defaults to `Filters`, and above
zero the count joins it there (`Filters, 2 applied`) rather than reaching a screen reader
as a bare digit. The badge itself is `aria-hidden`, renders only above zero, and sits in a
`StableWidth` slot so applying a filter cannot narrow the field beside it.

**State reaches a reader who cannot read the wash.** `controls` picks the semantics: pass
the disclosed region's `id` for `aria-expanded` + `aria-controls`; omit it and the control
reports `aria-pressed`. The `title` names the action the press performs — `Show filters`
closed, `Hide filters` open — so a hover states the state in words. Pass `title` only to
replace both. The wash is on for `open || activeCount > 0`, which is what keeps a
collapsed panel with filters still applied legible as a state now that no word is present.

`size` matches the `Input` beside it (`lg` beside an `Input size="lg"`) and the padding map
is square, so the pair reads as a field and a square button of one height.

### The badge counts axes, never pills

`Status: Inactive` is one filter, not three buttons. Each panel exports one counting helper
beside itself — `countDisclosedAppAxes`, `countActiveRuleFilters`,
`countDisclosedGroupAxes` — and the toggle renders what it returns. **A non-default sort
counts as an axis:** a reader who left `Created, newest first` on has a list whose order
they cannot otherwise explain with the panel shut. All three count it.

### Axes combine, and the sort is a `SortPill` row

A panel is a set of **axes**, each a labelled row of `FilterPill`s with an `All` pill, and
the axes combine: Groups' type and size, Apps' status and group push, Rules' `Status`
(`All`, `Active`, `Inactive`, `Broken`) and `Show` (`All`, `Conflicts`, `Current group`).
No panel offers a set of mutually exclusive chips that mixes axes. The sort is always a
`SortPill` row labelled `Sort`, never a `Select`.

### A chip says what the pill said

The chips above an open panel name each applied axis in **the same words as the pill that
set it** — `Type: Okta`, `Size: 1-50`, `Push: Not pushed` — from the one option list both
render from. A chip never prints the stored value (`OKTA_GROUP`, `small`, `not_pushed`).
The vocabulary is [claims.md](./claims.md)'s.

## The row: one action, and it opens

A row in an entity list has **one action: clicking it opens that entity's detail
rung**. It is a `ListRow` whose header carries a `StretchedButton` naming the entity.
Nothing else on the row competes for the click:

- **No row expands in place.** There is no peek, no disclosure chevron and no `body`
  region on an entity list. A fact a peek used to show for free is a header fact on the
  rung the click opens, which loads the moment it opens. `chevron-right` on a row means
  _go_, everywhere.
- **Ticking is Select mode's.** The row passes `ListRow` a `selection` and the row draws
  the mark. Outside the mode a tap opens; in [Select mode](#select-mode) the same tap
  ticks instead. The two never share a moment, so a row still has one action at a time.
- **A section-scoped control on the row is an exception that names itself.**
  A group row's _Analyze member source_ and _Open in Okta_ are the two: the first pushes
  the same rung, at the pane that answers it.

This holds on all five entity lists: Users, Groups, Apps, Rules and Policies (ADR-0024).
A row in a list that is not an entity list — a staged change, a run's result, a rule
inside a policy — is not bound by it.

## The count row

`ListCountRow` is the row: `ListCountLine`'s prose, and the controls that move the
selection, on one line. `ListCountLine` stays the primitive that **writes the numbers** —
`ListCountRow` wraps it, and is what a **selectable** list uses. It takes `ListCountLine`'s
props (`shown`, `of`, `selected`, `testId`) plus an optional `selection`, and a `className`
for the row's layout and spacing only, never its type or colour.

The trailing cluster is `ListSelectionControls`, and a list whose count is written in its
own markup (the group's Members section, a user's Apps) renders that cluster directly
rather than a second copy of it. Two optional props fill it:

- **`selection`** — _Select all shown_ and _Deselect shown_ as trailing `link` controls:
  `boundary` (what _Select all shown_ is standing on), `anyShownSelected` (whether
  _Deselect shown_ has anything to release), `onSelectShown`, `onDeselectShown`, and the
  two `title` strings. **The titles belong to the caller** — each rung names its own noun
  and its own boundary ("every group matching the current filters"), so the component
  never composes a sentence whose grammar it would have to guess.
- **`selectMode`** — the list's **Select** control (below).

Omit both and the row is the count line alone.

### Shown is the scope

_Select all shown_ **adds** the rows the current search and filters show; _Deselect
shown_ **removes only those**. Neither touches a row ticked on another screen — the
basket is panel-wide, and a list's control is about the rows in front of the reader. The
word _shown_ in both labels is the visible statement of that; the `title` adds the noun
and the boundary. The fix lives once, in `useRungSelection` (`selectShown` /
`deselectShown`), and the over-the-cap refusal is unchanged: a batch that would cross
`SELECTION_LIMIT` adds nothing and the rung says so.

### Select mode

A row is ticked in **Select mode**, and nowhere else. **Select** is a labelled
`secondary` button at the end of the cluster — never an icon, at 480px or 360px, because
it is the only way a row is ticked. Pressed, it reads **Done** (`primary`), and the list's
rows follow the mode through `SelectModeScope` (`useSelectMode` owns the state):

- a tap anywhere on a row ticks it instead of opening it — each row's own controls are
  `inert` and a label for the row's checkbox covers the card;
- the keyboard moves checkbox to checkbox (Space ticks), and **Escape** — on a row's
  checkbox or on **Done** — leaves the mode with focus back on **Select**;
- entering and leaving are announced through a polite live region that starts empty.

Leaving the mode keeps every tick; a ticked row keeps its mark at rest. The row half of
the contract is `ListRow`'s `selection` ([surfaces.md](./surfaces.md)). Every list that
ticks rows carries it: Groups, Applications, Auth Policies, Rules, a group's Members and
Rules, a user's Apps and Groups, the Activity history lists (`HistoryList`), and the user
search results (which has no _Select all
shown_ — one capped page of matches is not a set to take).

Three properties are the contract, and each is a rule
[action-bars.md](./action-bars.md) states about a selection:

- **No label carries a count.** The line already says how much is on screen and how much
  is ticked, once. The boundary a control is standing on travels in its `title`, which on
  an element with text content is the accessible _description_, not the name.
- **`Deselect shown` is declared first**, and renders only once a shown row is ticked. The
  leading position of a set that varies must hold a control whose worst outcome is another
  click. Because the cluster is trailing, its arrival grows the cluster leftward, so
  nothing moves under the pointer that just ticked a row.
- **`Select all shown` is disabled at its boundary, never omitted** — `all-taken` or
  `none-selectable`, stated by the rung as a set comparison, never inferred from two
  counts of different populations. Passing `selection` at all costs the row its full
  height immediately, so nothing grows on the first tick.

The layout is `flex-wrap-reverse` with `ml-auto` on the cluster, measured in Chrome rather
than guessed: the controls sit beside the count when the row is wide enough and wrap to a
line **above** it when it is not, because cross-start is the bottom edge under
`wrap-reverse`. No breakpoint and no container query is involved — the panel root is the
viewport.

Callers gate on having rows at all: an empty list is described by its empty state, not by
`Showing 0 of 0` with a dead `Select all shown` beside it. `GroupsListPanel`, `AppsListPanel`,
`PoliciesListPanel`, `RulesListPanel` and `entityActivity/HistoryList` render `ListCountRow`.

## Why the furniture is not on the strip

`Select all shown`, `Deselect shown` and **Select** are furniture. The first two used to be the leading descriptors of `ActionBar`'s
selection `register`. They are furniture — they say how to start and stop ticking, rather
than doing anything to what was ticked — so they now stand beside the figures they change,
and the register holds selection **verbs** only. A rung with a selection but no selection
verb (Applications, Auth Policies) passes no register at all, because a reserved row
holding space for nothing is padding, not protection. The register's remaining rules,
including what a rung owes when it declares its first selection verb, are in
[action-bars.md](./action-bars.md).

## The Export filter is a server query, not a list filter

The Export tab's filter looks like furniture but is not this row. A list rung's filter row
narrows rows already in the panel; the Export filter is the query Okta runs, so it is built
from what Okta documents and nothing else. It is `FilterBuilder` (one row per condition:
attribute, comparison, value, each a shared `Select` or `Input`), fed by the descriptor's
`filter.fields` — every comparison carries a citation, and an attribute/comparison pair with
none is withheld, because Okta can ignore an attribute it does not support and answer with
every row. Users also list the org's custom attributes from the profile schema, or say why
they are not listed.

- **The compiled line is the contract.** Under the conditions, read-only, is exactly the
  string sent (`search=…`), with any "days ago" already fixed to a date.
- **Invalid is stated, not sent.** A row that cannot compile says why under its value, from
  a typed `ConditionIssue`, and the footer names it as the reason Download is off.
- **Okta's 400 is shown under the filter**: its `errorSummary` and each `errorCauses` entry,
  as text, and Download turns off (`filter-rejected`).
- **Advanced** holds the expression as text. Editing it sets the conditions aside, and the
  footer then says what Okta returned for that expression, not that the filter matched.
  A saved preset that the conditions cannot show opens here, verbatim, with the reason.
- **A `q` export has no builder**: one field (`QueryFilterField`) and the descriptor's
  `reach` sentence, because `q` has no operators and no attribute choice.
- **The count lives in the footer**, never as `0` for an unknown: `At least 200 rows match`
  for a full first page, `The match count could not be read` for a failed probe.

The contract for `fields` and its citations is the `export-descriptor` skill
(`references/descriptor-contract.md`); the footer is in [page-shell.md](./page-shell.md).
