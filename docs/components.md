# Components

Shared UI lives in [`src/sidepanel/components/shared/`](../src/sidepanel/components/shared/).
Feature components live under `components/{groups,users,apps,home}/`.

This doc answers **which primitive to reach for, and what the rules are**; the per-primitive prop
and mode contracts are in [component-primitives.md](./component-primitives.md). Verb strips —
`ActionBar`, descriptors, `primary`, refresh: [action-bars.md](./action-bars.md). Shell layout, the
panel top, sticky bands, the view stack: [page-shell.md](./page-shell.md). Card chrome and `ListRow`'s
row contract: [surfaces.md](./surfaces.md).

## Hard rules

1. **Never hand-roll a `<button>`, `<input>`, `<select>`, `<textarea>`, or
   `<input type="checkbox">`** in a feature component. Use
   `Button`/`IconButton`/`FilterPill`/`SortPill`, `Input`, `Select`, `Textarea`, `Checkbox`. If a
   shape is missing (e.g. a filter chip / toggle), add a variant to the shared component — don't
   inline bespoke classes. The only remaining raw controls are the **documented exceptions** below.
2. **Import from the barrel** `components/shared` — not deep paths. The barrel exports every shared
   component.
3. **No raw hex / no ad-hoc spacing** — see [design-system.md](./design-system.md).
4. **Icons come from the `Icon` registry** (`shared/Icon.tsx`, typed names, `currentColor`).
   Don't inline `<svg>` in feature code.

## The variant/size convention

Every configurable component uses a **`Record<Variant, string>` lookup map** plus a composed
`baseClasses` string (see `Button.tsx`, `AlertMessage.tsx`, `Modal.tsx`, `Icon.tsx`):

```tsx
export type FooVariant = 'primary' | 'secondary' | 'danger';
const variantClasses: Record<FooVariant, string> = {/* … */};
const sizeClasses: Record<FooSize, string> = { sm: '…', md: '…', lg: '…' };
```

- Size scale is `sm | md | lg` by default. Three primitives extend it where a call site needed a
  step the three-name scale could not express: `Button` adds `xs` (24px, the recessed step —
  `ActionBar`'s selection register, the count row's selection controls and the docked `ActivityBar`,
  never a page verb), `Icon` is `xs | sm | md | lg | xl`
  (12/16/20/24/32px), `LoadingSpinner` is `sm | md | lg | xl | 2xl` (16/20/24/32/48px). The scales
  are **name-for-name aligned** over the sizes they share, so a spinner standing in for a glyph is
  requested by the glyph's own size name. Extend a scale only when a real call site needs the step,
  and express sizing in Tailwind classes only — never a parallel inline pixel `style` map
  (`Button.tsx` is the model).
- `Input` and `Select` share one height scale (sm 30px, md 38px, lg 46px; default `md`), so a field
  and a dropdown of the same size line up in a row. Pass the same `size` to both. `Select` turns
  off the browser's arrow and draws the registry `chevron-down`, inset from the border. Never style
  a `Select`'s caret per call site.
- Variant/status names use the shared `StatusType` (`success | warning | danger | info`) — never
  `error`.
- **`Button`'s `ghost` and `link` are different kinds of quiet.** `ghost` is still a box: it keeps
  its size's horizontal padding and sits in a row of buttons as one of them — the treatment for a
  panel toggle or a disclosure trigger, which _is_ a button but must not compete with the verbs
  beside it. `link` is not a box: it drops horizontal padding entirely, takes `text-primary-text`
  and underlines on hover, so its first glyph lands on the same vertical line as the box edges
  above and below it. It keeps the _vertical_ half of the size scale, so a row of links is exactly
  as tall as the row of buttons it replaced. Use it where the control is a phrase in the layout
  rather than an object in a row of objects — the count row's `Select all shown` / `Deselect shown`
  (`ListCountRow`) is the reference case. It stays a real `<button>`; the look is a link, the
  semantics are not. Never reach for `link` to make a _verb_ quieter — a verb that acts gets
  `secondary`, and the size scale is what makes it quiet.

## Catalog

`shared/`: `Button`, `IconButton`, `StretchedButton`, `TextLink`, `FilterPill`, `SortPill`, `CopyButton`,
`CopyableId`, `CopyIconButton`, `OpenInOktaLink`, `Modal`, `Input`, `Checkbox`, `Select`,
`Textarea`, `PageHeader`, `EntityIdentity`, `EntityLink`, `Badge`, `Tabs`, `Tooltip`,
`CollapsibleSection`, `DetailSection`, `ActionBar`, `AlertMessage`, `EmptyState`, `Eyebrow`,
`StableWidth`, `LoadingSpinner`, `Skeleton`, `ListRow`, `ListCountLine`, `ListCountRow`,
`FilterToggle`, `ScrollableList`,
`SearchDropdown`, `Popover`, `Menu`, `MenuButton`, `ValueChip`, `DragHandle`,
`SelectionChips`, `RuleExpressionText`, `ClauseLedger`, `ClauseLedgerBranch`, `ClauseLedgerClause`,
`GroupReferenceChip`, `RawExpressionWell`, `KeyMark`, `BrandMark`.

- [`ClauseLedger`](#clauseledger-family) — the tree-shaped rule-condition explanation (below)
- [`BrandMark`](#brandmark-and-keymark) — the Unbound mark: the U at rest, the ring in motion (below)

### `ClauseLedger` family

Renders {@link module:shared/rules/explainExpression.explainRuleExpression}'s
**tree** — `&&`/`||` structure intact, and the explainer's only projection.
`users/MembershipRuleEvidence`, the comparison surfaces and
`qualification/RuleUserReport` (the rule, group and user rungs' _check_ verbs,
ADR-0010) are the adopters. `ClauseLedger` composes
`ClauseLedgerBranch` (a connective group, indented under a rail, with the
Kleene-shortcut sentence when the structured fields say one applies) and
`ClauseLedgerClause` (one leaf, including the plain-language label for a
group-membership clause and its `GroupReferenceChip` row). `RawExpressionWell` is
the toggled-to raw-EL view. Logic lives in `useClauseLedger` (memoised explanation,
view-toggle state) per `docs/state-management.md`.

These carry a written contract; read it before using one:

- [`EntityLink`](./component-primitives.md#entitylink) — reference another entity
- [`RuleExpressionText`](./component-primitives.md#ruleexpressiontext) — print a rule's condition
- [`Tabs`](./component-primitives.md#tabs) — the tab bar (`underline`, `icons`, and `spine`: a vertical tablist with a foot slot)
- [`Tooltip`](./component-primitives.md#tooltip) — the hover- and focus-triggered label chip
- [`IconButton` / `StretchedButton`](./component-primitives.md#iconbutton-and-stretchedbutton) — the
  disclosure control, and the whole-card press target
- [`StableWidth`](./component-primitives.md#stablewidth) — hold a slot open at its widest state
- [`TextLink`](./component-primitives.md#textlink) — a phrase in a line of text that acts
- [`PageHeader`](./component-primitives.md#pageheader) — the rung's facts row, which publishes the
  address the panel top renders
- [`ListRow`](./surfaces.md) — the row chrome primitive (`frame` `card` or `flush`); props and interior contract in surfaces.md
- [`ListCountRow` / `FilterToggle`](./list-controls.md) — the two lines of furniture around a list:
  the count row (the numbers plus `Select all shown` / `Deselect shown`) and the filter row (search plus the
  funnel that discloses the filter panel). Contracts and the reasons in list-controls.md.
- `ListCountLine` — the line a `ListCountRow` wraps, saying how much is on screen and how much is
  ticked: `Showing 50 of 128 · 3 selected`. It is the rung's **only** statement of either number,
  which is why no label on the count row or in the selection register carries a count
  ([action-bars.md](./action-bars.md)). Omit `of`
  when no honest total exists — a server-side search holding one page knows what it fetched and
  nothing about what matched, and a page size rendered as a total is the confidently-wrong number
  [claims.md](./claims.md) forbids. A zero selection renders no clause at all, never `0 selected`.
- [`Popover` / `Menu` / `MenuButton`](./component-primitives.md#popover-menu-and-menubutton) — the
  in-flow overlays: a searchable, sectioned choice panel and the ⋯ overflow menu. Both open
  **below** their row, never portalled, and share one dismissal and focus-return contract.
- [`ValueChip`](./component-primitives.md#valuechip) — an inline value token (attribute, step,
  empty slot, kept-as-written fragment) that opens a `Popover`
- [`DragHandle`](./component-primitives.md#draghandle) — the ⋮⋮ native drag source at the start of
  a reorderable row
- [`Eyebrow`](./design-system.md) — the one uppercase section-label recipe, fixed in
  design-system.md. `as` picks `span` (default), `div` or `h3`; use `h3` only for a heading that
  joins the document outline. A label, not a control: one needing a verb sits beside a `Button`.

### Copy primitives

Three, not interchangeable. `CopyButton` is a labelled `Button` for copying a _body_ of text (a list
of emails, a CSV). `CopyableId` is a truncating `<code>` plus a ghost icon button, for a single
identifier in a line of metadata — never hand-roll that pair again. `CopyIconButton` is that ghost
icon button alone, for a control copying an id the surface already shows another way (`EntityLink`'s
`copyId`); `CopyableId` delegates to it, so the glyph swap and the ~1.5s `"Copied!"` accessible-name
flip are decided in one place (`D-015`).

### `BrandMark` and `KeyMark`

`BrandMark` is the Unbound mark: 18 keys that **rest as a U** and roll into a **ring** whenever
the mark is in motion. It reports one thing: **the panel's relationship with Okta**. Pass a
`role` (`seal`, `action`, `progress`, `activity`, `empty`) and that role's `state`; the rule
table (`resolveMark` in `shared/brandMarkRules.ts`) picks formation and colour. Rest is the U;
syncing, loading, processing, detecting and throttled are the ring (rolling or rippling); offline
is the dot, pulled in from the ring; determinate progress is the ring with lit keys; synced,
failed and cancelling are the U in their status colour. Omit `role` for the plain mark at rest.

- **`shape`** — `u` (default) or `ring`. `ring` makes the still ring the rest shape: the icon on
  an action that opens an Okta tab. Moving rows still move.
- **Sizes** are named: `icon` 16px, `inline` 20px, `action` 28px, `masthead` 34px, `seal` 40px.
  It never animates below 24px, under reduced motion, under `data-motion="off"`, or with `still`;
  a still mark shows the still form of its shape (`stillFormation`: the U, the ring, the dot).
- **`colorway`** — `ink` (default), `primary`, `inverse` (white, on primary). A status tone
  overrides it. No other colourways.
- **Accessibility** — without `onClick` it is `role="img"` named "Unbound" (or `ariaLabel`);
  `decorative` hides it beside a text label. With `onClick` it renders through
  `IconButton variant="bare"` and requires `ariaLabel`.
- **The ring on a control.** Anything that opens an Okta tab wears the still ring. A `Button`,
  a `LaunchpadVerb` or an inline `Icon` takes it as **`icon="okta-ring"`** — an `Icon` registry
  entry drawn from the same geometry (`stillMarkKeys('ring')`), so `Button` needs no node slot.
  Where a node goes, use `<BrandMark shape="ring" size="icon" decorative />`.
- **Pointing at Okta.** Such a control also spreads `useOktaIntent()`'s handlers
  (`contexts/OktaIntentContext`) on itself or a wrapper; while it is hovered or focused,
  `usePointingAtOkta()` is true and the ring in the panel top's Okta context lifts. A
  `LaunchpadVerb` opts in with `opensOkta: true`; `OpenInOktaLink` and the connection
  banner's Sign in / Reload Okta tab are wired already.
- **The panel top draws two marks from the engine, with two jobs.** The Menu button's glyph
  (`MenuTrigger`) rests as the U and moves only for the menu and the first-run intro; it never
  reports the Okta tab. The Okta context's 24px ring reports the Okta tab beside a status word
  that always states it — see [page-shell.md](./page-shell.md#the-okta-context).
- Never in list rows as a status, never a generic spinner (local work keeps
  `LoadingSpinner`/`Skeleton`). One meaning per motion: wheel = indeterminate, fill =
  determinate, ripple = detecting/waiting, dot = no Okta tab, the U = at rest.
- `KeyMark` is the engine underneath: the scripted U↔ring tween into and out of `u`, springs
  between ring formations (polar ring transitions, the `dot` clip). Product code renders
  `BrandMark`; the panel top passes its own resolved formation to `KeyMark`. Its rAF loop idles
  once the keys are at rest in a static formation (`u`, `logo`, `bloom`, `dot`).
- Geometry: `KEY_PATH`, the key morph `keyPath(m)`, the U, the ring, the slot mapping and the
  tween timing live in `shared/unboundGeometry.ts` (the guide's title card imports `KEY_PATH`
  from there); the ring formations and their springs in `shared/keyGeometry.ts`.
- Full design spec: `designDocs/design_handoff_unbound_mark/README.md`.

## Two conventions that outlive their primitive

**A chip is a proven answer; a non-answer is muted italic text and is never chipped.** `EntityLink`
states it, and so do `AppScopeIndicator` and `GroupSourceIndicator`. A reference whose entity is
_gone_ ("no group in this org has this id") is a proven answer and keeps its warning chip —
`RuleDetailView`'s `MissingGroupChip` is that, deliberately not the same thing.

**A value that arrives late must not move the text beside it** (`D-053`). `StableWidth` is the
mechanical half of that rule: reserve the widest state so a late chip, badge or label lands in a
slot already the right size, beside a `min-w-0` column free to absorb the difference.

## Panes or a section stack

**A detail rung that answers several questions about one entity uses tabbed panes of one card**, not
a stack of sections — `UserDetailPanel` is the pattern (Groups / Apps / Profile, through shared
`Tabs`). Stacking made the page a scroll where the reader wanted a comparison. Panes render as
siblings and the inactive ones carry the `hidden` **attribute** as well as the class — every tab
stays mounted, so each pane keeps its filter, pills and disclosures as local state, and the
attribute matters because jsdom loads no stylesheet: a class-only hide leaves every pane answering
`getByRole` at once. Only the active pane may load — which pane is showing is the one piece of state
that lifts, because the loads are gated on it (see [state-management.md](./state-management.md)) —
and a pane's tab shows **no count** until a walk has returned, tested by a `hasLoaded` flag rather
than `items.length` ("Unknown is not zero", below). The panel composes and does not fetch.

**A pane may instead render conditionally when everything it shows is fed by state its container
lifts.** `GroupDetailView`'s group panes are the case: the container owns the data, so unmounting a
pane discards nothing it needs. A pane that holds local state worth keeping — a pending confirm, a
refusal it is showing — stays mounted and `hidden`, as `SelectionTab`'s four panes do, and anything in
it that fetches, polls or listens is gated on the pane's own active state (`isActive && pane ===
key`), not on the tab's alone.

**One question, one load, three short sections: use the stack.** The threshold is real in both
directions — `RuleDetailView` is a `DetailSection` stack because a rule has one condition and three
facts about it, all already on the `FormattedRule` the list was rendering. Splitting four short
sections across tabs would hide three of them to save a scroll that does not exist, and the rung
fetches nothing, so there is no per-pane load to gate. Page-level verbs belong to the verb strip,
never flex-wrapped at the bottom of a card ([action-bars.md](./action-bars.md)).

## Documented raw-control exceptions

The button/input migration is complete; these raw controls stay raw **by decision**, each carrying
an inline `§3 exception` (or `CHARACTERIZED:`) comment at the call site:

- **`ClauseLedger`'s raw-expression toggle** — an `aria-pressed` view toggle styled like
  `FilterToggle`, hand-rolled because `FilterToggle` hardcodes its funnel icon and count badge.

- **`shared/FilterToggle`** — the icon-only funnel that discloses a rung's filter panel. Raw
  because its primary-light active wash maps onto no `Button` variant, and because `Button` emits
  `aria-expanded`/`aria-controls` but no `aria-pressed`, which this control needs when its panel has
  no stable id. Its `label` is an accessible name only (nothing is rendered beside the glyph) and
  its `title` carries the state — `Show filters` / `Hide filters`. Full contract:
  [list-controls.md](./list-controls.md).

- **Composites** where a shared primitive is not pixel-neutral: the Add-to-Group type-ahead
  (`AddToGroupModal`) and `UserComparisonModal`'s search field in `ComparisonSearchPhase` —
  leading-glyph search inputs with an absolutely positioned spinner/dropdown.
  `SearchDropdown`, `UserSearchBar` and `GroupSearchBar` are not exceptions:
  they compose `Input` + `Icon` + `LoadingSpinner` like `MemberSearchBar`, and a new search field
  does the same. The two that remain have a larger delta and need a design call, not a mechanical
  swap.
- **Menu rows:** `panelTop/Launchpad`'s rows are not exceptions. `ListRow` and `Button` take
  `tabIndex={-1}`, and `Button` `role="menuitem"`, for a `role="menu"` that owns the arrow keys at
  the menu rather than the row, so its rows are `ListRow`s (`panelTop/LaunchpadRow`; inside
  Jump back's bordered box they take `frame="flush"`). **The spine's sections** are the one raw
  `<button>` there (`panelTop/LaunchpadSpine`, `§3 exception`): a section stacks its glyph over
  its label in a 46px slot, and `Button` is a centred row CTA. It has one caller, so it lives
  beside it; a second caller promotes it to `shared/`. In search mode
  the caret stays in the field and a highlight moves instead, because activating a row navigates
  and closes, and nothing there cares where the caret was. `shared/Menu`'s rows (`MenuItemRow`)
  are the other call: `<div role="menuitem">` (or `menuitemcheckbox`) with `tabIndex={-1}`,
  because a menu line is neither a centred CTA nor a bordered card, and it needs `aria-checked` and
  a disabled item that stays visible and named — none of which `Button` or `ListRow` speak.
- **Combobox rows:** `explorer/PathCombobox`'s suggestions are `<li role="option">` inside a
  `role="listbox"`, the opposite of the launchpad's call, made for the opposite reason.
  Accepting a suggestion there **edits the text and the reader keeps typing**, and the suggester's
  entire input is `selectionStart` — so focus must never leave the field, the active row is pointed
  at with `aria-activedescendant`, and an option must not be interactive (a `<button>` inside
  `role="option"` is a `nested-interactive` violation, and a focusable option defeats the model).
  `palette/PaletteRowBody` renders the interior and `palette/paletteRowStyles` the class
  string; the element is the combobox's. Headings are `<li role="presentation">` **inside** the listbox here, so the row list stays
  one flat array and `activeIndex` stays index arithmetic. `shared/Popover`'s options
  (`PopoverOptionRow`) are the same pattern, for the same reason, with sections as
  `role="group"`s named by their `Eyebrow`.
- **Tree disclosure rows:** `explorer/SamlXmlTree`'s expandable node is a raw
  `<button>`. `Button` is a centred CTA and `IconButton` is icon-only; the node needs a
  chevron plus a wrapping run of element name and attributes, one per tree row, nested
  many levels deep. `CollapsibleSection` is the shared disclosure and is the wrong scale
  here — it is a bordered card per section, so a tree of them nests cards inside cards.
  Each node carries `type="button"` and `aria-expanded`, which is the whole contract a
  disclosure owes.
- **Genuinely custom controls:** the dynamic-color banner, radio-cards, the `AttributeFacet` and
  `AttributeSpreadBar` data-viz spread bars, the Activity Bar's `BucketRow` lane (a track whose
  fills, hatches and folded badges encode scheduler state — dataviz, not a list row, so `ListRow`
  would fight it rather than serve it), and the Export tab's `EntityPicker` selectable entity cards
  (`role="button"` icon+title+description rows; `Button` is a centered CTA and does not fit — but
  `ListRow as="button"` does, so `EntityPicker` is on the `ListRow` migration list rather than a
  permanent exception).
- **Awaiting migration (accepted future work):** chromeless **text-links** ("Clear all", "View
  details") now have the shared `TextLink` primitive; moving `GroupFilterPanel`, `AttributeFacet`,
  `AttributeHealthCard` (its `Other (N values)` drill-in) and `ComparisonOverviewTab` onto it
  discharges them; `FilterPill` legend-row toggles and the semantic-colored variants need a
  `className` escape hatch to match without inline classes; the active-filter chip's `rounded-full`
  close button has no home (`IconButton` is `rounded-md`).

## When to build vs reuse

- Reuse a shared component if one exists (check the catalog first).
- Extend via a new variant/prop if the difference is stylistic.
- Build a new shared component only for a genuinely new primitive; put it in `shared/`, follow the
  variant/size convention, add it to the barrel, and note it here. Delegate to the
  `component-builder` agent.
- A primitive with exactly one caller lives beside that caller, not in `shared/`. The promotion
  trigger is `RuleExpressionText`'s: the second feature to consume it moves it to `shared/`, into
  the barrel, unchanged.
- New or changed `shared`/leaf components ship a co-located `.stories.tsx` — see
  [component-explorer.md](./component-explorer.md) for the two templates. Develop and review the
  component in Storybook before wiring it into a feature.
- Composition over configuration: large feature UIs (e.g. a comparison modal) are built by composing
  primitives and split into subcomponents rather than growing past ~300 lines (see
  [state-management.md](./state-management.md)).

## List rows derive; they never fetch

A row in a long list renders a few hundred times, so **a row must not own I/O.** Its entire rendered
model is derived by a pure, I/O-free module from (a) the entity it was given and (b) data already
banked in a session cache. `GroupListItem` is the pattern: `groupSourceSummary.ts` computes the
badge, identity line, facts and meter state, and cannot fetch — the _structural_ guarantee, not a
convention, that scrolling a list cannot trigger work.

That is load-bearing for the member-source meter specifically: one breakdown costs `ceil(N/200)`
paginated member requests **per group**, against a scheduler capped at 5 concurrent with a cooldown
at 10% of remaining budget. So the row renders a meter only from a breakdown already in the cache
(`useCachedMemberSource`, which has no API access at all); otherwise it says so and offers an
explicit action that hands the job to a view which can show its cost.

Two rules follow for any row-level fact:

- **Unknown is not zero.** A count not yet loaded renders as absent, not as `0` (e.g.
  `usedInRuleCount` before the rules payload is known).
- **Prefer a bare `memo(...)` over a hand-written comparator.** Rows (`RuleCard`, `PolicyCard`,
  `GroupListItem`) are memoised with the default shallow compare — a hand-written comparator drifts
  the moment the row renders a field it forgot to compare, which is a stale-UI bug, not a perf nit
  (`D-039`, `D-045`). It works because each row's entity prop keeps stable per-id identity from its
  list source; add a custom comparator back only with a measured reason, and keep it enumerated
  against the render body if you do.
