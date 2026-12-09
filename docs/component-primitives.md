# Component primitives

The contract for each shared primitive (a shared component such as `Button`) whose shape its name does not give away. Which primitive to
reach for, and the hard rules, are in [components.md](./components.md); tokens are in
[design-system.md](./design-system.md). Prop descriptions the name already carries live in the
source's doc comments, so this doc keeps what a caller would get wrong.

Unfamiliar word? See the [glossary](./README.md#glossary).

## Surfaces and elevation

The panel is a gray **canvas** (`bg-canvas`, set once in `App.tsx`) with white **cards** on it (the two painted layers this doc calls surfaces). A card
is `bg-white`, a 1px `border-neutral-200` border and `rounded-md` (`DetailSection` is the reference).
Put no content straight on the canvas. `bg-canvas` inside a card is a recessed well (an evidence block,
a nested app row), the only reason to repaint it.

**A card that is not a click target gets no shadow**, because a shadow on every card turns a stack at
360px into noise. A card that is a click target may carry `.lift` (`StatCard` is the reference). Never
transition `box-shadow` for it: `.lift` animates the opacity of a pre-painted `::after`, which composites
where a shadow repaints, and it carries no `translateY` so it never collides with `.press`.

Shadows belong to overlays (layers drawn over the page): `Modal`, `Popover`, `Menu`, `SearchDropdown` and the launchpad (the menu the Menu button opens). The one
shadow on a non-overlay surface is `--shadow-dock`, which an `ActionBar` (the strip of verbs under a page header) grows as it merges into the page
header, because rows scroll under a docked band.

**The docking band** ([action-bars.md](./action-bars.md#the-band) owns the merge) paints an opaque
`--color-canvas` slab behind itself in every motion mode, so rows disappear under a pinned strip instead
of scrolling through the gutters. `useActionOverflow` publishes `--bar-bleed` on the band and `--dock-offset` on its _parent_, and only
`tailwind.css` reads them, so never pass the band a `style` prop: React would clear them.

## List rows

A row's chrome (its border, radius and hover state, the frame around the content) lives in `ListRow`. Never hand-roll a row container: the radius, resting border, hover
border and transition are fixed there with no prop to override them.

| Prop        | Values                                                                                                                |
| ----------- | --------------------------------------------------------------------------------------------------------------------- |
| `density`   | `row` (`--sp-row-y`/`--sp-row-x`) · `card` (`--sp-card`, default). Named for the spacing role, not a width scope      |
| `state`     | `default` · `selected` · `highlighted`                                                                                |
| `tone`      | `added` · `removed`: a staged change (queued, not yet applied), which overrides `state`'s paint                       |
| `frame`     | `card` (default) · `flush`: no border or radius, one of several rows in one container; takes no `body` or `selection` |
| `as`        | `div` (default) · `li` · `a` · `button`                                                                               |
| `selection` | makes the row tickable: `checked`, `onToggle`, `label`, and `mode` (stories and tests only)                           |

**`frame="flush"` is for rows inside one bordered box** (`divide-y divide-neutral-100` on a
`rounded-md border border-neutral-200 overflow-hidden` container), as in Home's `TaskRow` and the
launchpad's Jump back rows. Never stack flush rows without the box.

**`tone` marks a row as part of a staged change.** `removed` strikes through the interior element marked
`data-row-primary` (the interior's job, since the row cannot know which element is the name) and leaves
the meta line, badge and Undo legible. A strikethrough is not spoken, so the row also says its change
(a `Badge` reading _Added_ or _Removed_).

**An entity row (for a user, group, app, rule or policy) has one action: clicking it opens the entity's detail rung (its own detail screen in the tab)**
(`docs/adr/0024-one-entity-grammar.md`). This holds for the Users, Groups, Apps, Rules and Policies
lists. The header carries a `StretchedButton` naming the entity, and no entity row expands in place or
carries a `body`; a fact a peek used to show is in the header summary of the rung the click opens.
`chevron-right` on a row means _go_. A section-scoped control on the row names itself (a group row's
_Analyze member source_ and _Open in Okta_). Rows that are not entities, such as a staged change or a
run's result, may use `body`.

**A tickable row passes `selection`, and the row draws the mark.** No row hand-rolls a checkbox. The mark
is `Checkbox appearance="mark"`, a native checkbox laid transparent over a round tick, named by `label`.
It is collapsed and `inert` (ignores clicks and focus) on an unticked row at rest, open in [Select mode](#select-mode), and always
open while ticked. In the mode the interior is `inert` and a `<label>` for the checkbox covers the card,
so a tap anywhere ticks. A ticked row paints `selected`, and a deep-link `highlighted` still wins.
`selection` needs a non-interactive `as`, since a button or link cannot contain a checkbox, and
`headerClassName` then lays out the interior beside the mark.

**The interior is a contract, not a component.**

| Line              | Classes                                                           |
| ----------------- | ----------------------------------------------------------------- |
| Primary           | `text-sm font-semibold text-neutral-900 line-clamp-2 break-words` |
| Secondary         | `text-xs text-neutral-600 break-words`                            |
| Identifier / meta | `font-mono text-xs text-neutral-500 break-all`                    |
| Badge / pill      | `px-2 py-0.5 rounded-md text-xs font-medium`                      |

**What the admin needs never ellipsizes** ([ADR-0035](./adr/0035-the-header-states-a-summary-that-never-truncates.md), applied to rows).
A name, login or condition wraps: the primary line clamps at two lines. `truncate` is for a secondary
line the row can afford to clip (a group's description) or a one-line strip (the path line), with the
full text in `title`. Joined facts take a middot, the one that matters first. A `Badge` never
truncates, so a row wraps its badges. A number a reader came for is
`font-medium` or heavier. A non-answer is `italic text-neutral-600`, never `neutral-400`.

Use no arbitrary type values (`text-[11px]`) and no unsized primary line: an unsized `font-semibold`
renders at 16px next to a peer's 14px. Bordered rows separate with `space-y-3`, which is what
`ScrollableList` and the list `Skeleton` emit. A dense table-like surface (`ComparisonAttributesTab`,
`ProfileDisplayEditor`, `RuleImpactModal`) uses `divide-y divide-neutral-100` in one bordered container
with `frame="flush"` rows. Use no `divide-neutral-200` or per-row `border-b last:border-b-0` on a list of
rows.

## List furniture

Every list rung carries a **filter row** above the list and a **count row** directly on top of the rows.
Neither holds verbs ([action-bars.md](./action-bars.md)).

### The filter row

A search `Input size="lg"` with a leading glyph, then a `FilterToggle`, rendered as the action strip's (`ActionBar`'s) `subRow`
so the band and list dock as one surface. The filter panel is a **sibling below the
band**, never `ActionBar`'s tier (the region behind **More**), which would let the panel outlive the control that closes it. The tab
shell owns the panel's open state and every axis, so one set of values drives the panel and the list.
Apps, Rules and Groups follow it (`AppsToolbar`, `RulesSearchRow`, `GroupsTab`). Groups in live-search
mode renders its search row outside a band and drops the toggle, because live results are not what the
cached filters filter.

`FilterToggle` is a raw `<button>` (see the exceptions in
[components.md](./components.md#documented-raw-control-exceptions)) and icon-only. `label` sets the
accessible name (default `Filters`), and above zero the count joins it (`Filters, 2 applied`). The badge is `aria-hidden` and sits on the box's corner out of flow, so a
filter applying cannot widen the button into the search field. `size` (`md` default, `lg`) matches the
`Input` beside it. Pass `controls` (the region's `id`) for `aria-expanded` + `aria-controls`; omit it and
the control reports `aria-pressed`.

**The badge counts axes, never pills**: `Status: Inactive` is one filter. Each panel exports one counting
helper (`countDisclosedAppAxes`, `countActiveRuleFilters`, `countDisclosedGroupAxes`). A non-default sort
counts, because a reader who left `Created, newest first` on has a list whose order the shut panel
cannot explain. A panel is a set of labelled `FilterPill` rows, each with an `All` pill, and the axes
combine. No panel offers exclusive chips that mix axes. The sort is a `SortPill` row labelled `Sort`,
never a `Select`.

**A chip says what the pill said.** The chips (small labels) above an open panel name each applied axis in the pill's
words (`Type: Okta`, `Size: 1-50`, `Push: Not pushed`) from the one option list both render from, never
the stored value (`OKTA_GROUP`, `not_pushed`). The vocabulary is [claims.md](./claims.md)'s.

### The count row

`ListCountLine` writes the numbers (`Showing 50 of 128 · 3 selected`) and is the rung's only statement of
either figure, which is why no control label carries a count. Omit `of` when no total is known, since a
page size shown as a total is the confidently wrong number [claims.md](./claims.md) forbids. A zero
selection renders no clause, never `0 selected`.

`ListCountRow` is the line plus the controls that move the selection (`ListCountLine`'s props, an optional
`selection`, an optional `selectMode`). Its cluster is `ListSelectionControls`, which a list with its own
count markup (a group's Members) renders directly. Render the row only when the list has rows.

- **`selection`** adds _Select all shown_ and _Deselect shown_ as `link` controls. The two `title` strings
  belong to the caller, because each rung names its own noun and boundary.
- **`selectMode`** is the list's **Select** control.

_Select all shown_ adds the rows the current search and filters show, and _Deselect shown_ removes only
those. Neither touches a row ticked on another screen, because the basket (the users, groups and rules you tick) is panel-wide
(`useRungSelection`). A batch that would cross `SELECTION_LIMIT` adds nothing, and the rung says so.

- **No label carries a count.** The boundary a control stands on travels in its `title`.
- **`Deselect shown` is declared first** and renders only once a shown row is ticked. The cluster
  trails, so its arrival grows it leftward and nothing moves under the pointer.
- **`Select all shown` stands down at its boundary and is never omitted.** `boundary` is `available`,
  `all-taken` or `none-selectable`, stated by the rung as a set comparison and never inferred from two
  counts of different populations. It sets `unavailableReason`, so it stays focusable.

These controls are not on `ActionBar`'s selection register (the strip's second row), which holds
selection verbs only. A rung with no selection verb (Applications, Auth Policies) passes none.

### Select mode

A row is ticked in Select mode and nowhere else. **Select** is a labelled `secondary` `Button`, never an
icon; pressed, it reads **Done** (`primary`). Rows follow the mode through `SelectModeScope`
(`useSelectMode` holds the state, local to one list).

- A tap anywhere on a row ticks it instead of opening it.
- **Escape** on a row's checkbox or on **Done** leaves the mode with focus back on **Select**.
- Entering and leaving are announced politely, and leaving keeps every tick.

The user search results carry the mode without _Select all shown_, because one capped page of matches is
not a set to take.

### The Export filter

The Export tab's filter is the query Okta runs, so `FilterBuilder` offers only what Okta documents. Every comparison in the descriptor's `filter.fields`
carries a citation, and a pair with none is withheld (not offered), because Okta can ignore an attribute it does not
support and answer with every row. The compiled line under the conditions is exactly the string sent. A
row that cannot compile says why under its value (a typed `ConditionIssue`). Okta's 400 shows under the
filter and turns Download off (`filter-rejected`). **Advanced** holds the expression as text, and editing
it sets the conditions aside. The footer states an unknown count in words, never `0`. The
contract for `fields` (a descriptor is plain data defining one export's fields and filter) is the `EntityExport` type in `src/sidepanel/export/types.ts`.

## `EntityLink`

The one way to reference another entity. Which of `name` and `id` you pass picks the mode:

| You have         | Pass          | You get                                                                                               |
| ---------------- | ------------- | ----------------------------------------------------------------------------------------------------- |
| a name and an id | `name` + `id` | a chip with the type glyph and a chevron that opens the entity on its own tab                         |
| a name, no id    | `name` only   | plain text with a tooltip saying why it cannot be opened                                              |
| an id, no name   | `id` only     | the missing name stated as a non-answer, the raw id in `CopyableId`, and the entity still opens by id |

Never pass the id as the `name`: it cannot be told from a group actually called `00gFAKE…`. `type` is
required. `unresolvedLabel` and `unresolvedReason` set the id-only wording, and
`unlinkableReason` replaces the name-only tooltip. `copyId` adds a ghost copy button beside a chip, and
its `copyIdLabel` includes the id because two entities can share a display name. `size` is `sm` (default)
in running text and `md` as a row's primary line, and all three modes take it so a resolved and an
unresolved reference share one slot.

## `RuleExpressionText`

The one way to print a rule's condition text. It renders the expression in mono and swaps each quoted
literal the caller can name for an `EntityLink` group chip, so `isMemberOfAnyGroup("00gFAKE1")` reads as
the group. It resolves nothing it was not given: the caller passes `resolveGroupName`, there is no fetch,
and an id with no known name keeps its raw quoted form. It offers every literal to the resolver and
badges only what comes back named, so `user.department == "Engineering"` prints as itself. `text` is
untrusted (rendered escaped, never logged). `tone` is `'default'` or `'subdued'` (for a condition printed
under another it qualifies), and `className` is layout only.

## `Tabs`

The accessible tab bar in three variants: `underline` (the default, for section navigation and for
picking one of N views on a page), `icons` (a glyph over a small label with a `TabItem.tooltip` chip, for
choosing a category inside a panel; it ignores `count`) and `spine` (a vertical column of tabs). Top-level navigation is the
launchpad's spine of sections (the Menu button grown down into every section), not a tab strip. Never hand-roll a `role="tablist"`: the ARIA attributes
get copied and the keyboard handling gets left behind.

- **`TabItem.unavailableReason`** says why a tab cannot be selected now. The tab stays in the tab order
  with `aria-disabled` and the reason as its description, and selecting it does nothing. It is never
  natively `disabled`, which would hide the reason from the keyboard.
- **`TabItem.countDisplay`** is `always` (default), which badges a `0` and suits a count that states a
  size, or `nonzero`, which suppresses it for a count that states a finding. `nonzero` also holds the
  badge's slot open at two digits (`StableWidth`), because such a count arrives with a fetch and three
  badges landing at once would shove three labels sideways. Only `underline` draws the badge.
- **`panelId`** gives every tab `id={tabIdFor(panelId, key)}` and `aria-controls={panelId}`, so the
  caller's body can be the `tabpanel` labelled by the selected tab.

An `underline` strip too wide for its panel scrolls and never wraps. A 360px panel gives a strip 328px of
track, so where a strip must fit, spend glyphs and badges before labels (the comparison bar's four
tabs measure 489px with both, 292px as bare labels).

**`spine`** is a vertical tablist down the left edge of one container (Home's kinds,
`home/spine/TaskSpine.tsx`): a 60px column of 56px tabs, then a **foot** that fills the rest of it. The
selected tab is a gap in the track, and its neighbours draw the join to the body. `foot` is content for the foot, outside `role="tablist"`. The foot is always rendered, so content placed
in it absolutely takes no layout space.

## `Tooltip`

The hover- and focus-triggered label chip. Use it instead of a native `title=`, which never appears for a
keyboard user. It opens on hover and on focus after `--dur-hover-intent` (400ms, mirrored in JS as
`HOVER_INTENT_MS`), carries `role="tooltip"` wired with `aria-describedby`, and closes on Escape, blur,
pointer-leave or any scroll that would move the trigger.

A tooltip describes and does not name, so an icon-only control still needs its own `aria-label`. It
renders no wrapper: `children` is a render prop, `(trigger) => ReactNode`, spread onto the control, and
the chip is portalled to `document.body`. That lets it sit inside a `role="tablist"` (a wrapping
`<span>` fails axe's `aria-required-children`) and inside a scroll container that would clip it.

## `IconButton` and `StretchedButton`

`IconButton` is also the **disclosure** primitive: pass `expanded` + `controls`. Any chevron that opens a
region uses it, never a bare `<button>`.
`variant="bare"` contributes only semantics and the focus ring, for a glyph that supplies its own
feedback (`BrandMark`, `MenuTrigger`). It is also the **gesture handle**: `onPointerDown`,
`onKeyDown` and `buttonRef` let a drag handle start a gesture and take focus back after the list
re-renders (`ProfileDisplayGrip`). `describedBy` points at one paragraph explaining the keys.

`StretchedButton` makes a whole card or row activatable: an empty, absolutely positioned button covering
its `relative` ancestor, behind the card's own controls (`relative z-10`). It replaces `role="button"` on
a `<div>` and a `<button>` wrapped round the card, which is an axe `nested-interactive` failure once the
card has a checkbox. Prefer it over `ListRow as="button"` whenever the row holds its own controls. Every
card in a list shares one `label`, so pass `describedBy` pointing at that card's title.

- **Disclosure.** Pass `expanded` and `controls` when the card discloses a region. Scope the overlay to
  the card's header (`ListRow`'s `headerClassName`), or it covers the body it just opened and a click
  inside collapses the card. Give it a `label` naming its subject, since `describedBy` is a description
  and not a name. `InsightCard` is the reference.
- **Choice.** Pass `checked` when the card is one choice in a set (the Duplicates rung's kept rule). The
  overlay takes `role="radio"`, the cards sit in a `role="radiogroup"`, and `tabIndex` (`0` on the checked
  card, `-1` on the rest) makes the set one Tab stop.
- **Intent.** Pass `onIntent` when the card opens something worth loading early. A pointer resting on the
  card, or focus landing on it, calls it once after `INTENT_DWELL_MS` (150ms, `hooks/useIntentPrefetch.ts`).
  It is for prefetch only, a read whose result lands in the cache the click would read anyway. The caller owns the gates: omit it on a hidden tab, and bound the cost.

## `StableWidth`

Holds a slot open at its widest state. Pass that state as `reserve` and it renders invisibly in the same
grid cell, measured in the reader's own font. The twin is `aria-hidden` and carries
`data-reserve-width`, which both test setups add to Testing Library's `defaultIgnore`. A numeric
readout still needs `tabular-nums`.

## `TextLink`

A real `<button>` that reads as a phrase in a line of text: no box, no padding, no minimum height, so it
sits inside a 20px line without moving it. (`Button variant="link"` keeps the vertical half of the size
scale so it matches the row of buttons it sits in.) `tone` is
`neutral` (a path segment), `muted` (metadata that acts, such as a copyable id), `primary` (an offer, the
default) or `danger` (the one fix for a fault, such as Sign in). The base sets no layout, so `className`
may add `gap-*`, `h-*`, `px-*` or truncation. To truncate a label, wrap it in a `truncate` span, because
the control is `inline-flex` and a bare text node does not ellipsize.

## `WashButton`

A borderless, 36px row cell that acts, for dense lists with no rules between rows. On hover a rounded
wash, inset 4px, marks the row; keyboard focus adds a `primary` ring on that same inset, so hover and
focus share one shape. Its content is a row with a 6px gap. The path field's section switcher is the
one user today ([page-shell.md](./page-shell.md)). `className` takes layout only.

## `PageHeader`

`PageHeader` draws the rung's summary, or, when there is no descriptor, a `subtitle` that states data about the rung (names, counts) and never a static description, and nothing
else: no title, badge, back control, breadcrumbs or verbs. It publishes its rung's address for the panel
top's (the fixed area above the scroller) `PathLine` to render ([page-shell.md](./page-shell.md)).

`descriptor` is an `EntityIdentityDescriptor` (`shared/identityDescriptor`) built by a pure per-entity
function such as `groupIdentity(detailGroup)`. Its `summary` renders through `HeaderSummary`, its `id`
goes to the path field, and a changed `key` (normally the entity's id) crossfades while an unchanged one
swaps silently.

- `title` is required and renders as a visually hidden `<h1>`, one per rung.
- `sticky` pins the header, collapses its summary and publishes `--header-h`. Pass the tab's `isActive`.
- `tabId` and `isActive` turn on publishing the address, and only the active tab's header publishes since
  every tab stays mounted. `trail` and `onBack` are published, not rendered.

## `HeaderSummary`

The header's summary of one entity (ADR-0035). **Nothing in it truncates; every part wraps.**

- **lead**: a status dot and word (`Password expired`, `Broken`, `Okta group`), then traits
  (`SAML 2.0`, `Priority 1`, `Last sign-in 2 days ago`).
- **counts**: at most four `value label` pairs, each kept whole; the list wraps between them.
- **notice**: one optional line in its tone, such as a certificate near expiry or a Broken rule.
- Below 26rem of header the counts stack under the lead; wider, they share its line behind a rule.

Labels say what they count without a tooltip (`assigning rules`, `rule references`). Timestamps are
never summary facts: a rung states them in its body, with `TimestampFacts` where nothing else does.

**A builder omits a fact it cannot answer instead of emitting a zero.** A group's rule count is absent
until the rules payload loads, because "0 references" would state as fact something the panel never
asked. `memberCount` is shown, `0` included, once read, and omitted when `null`. A new entity kind is
one new builder beside it plus a unit test.

## `Textarea`

The multi-line sibling of `Input` (`onChange` receives the string). Each capability below is opt-in.

- **`mono`** is code mode: it sets `--font-mono` and turns off spell-check, `autoComplete`,
  `autoCapitalize` and `autoCorrect`, which otherwise underline identifiers and rewrite `user.Email`
  mid-word.
- **`combobox`** (a text field with a pop-up list of options) is the `InputComboboxProps` object `Input` takes. The active option is pointed at with
  `aria-activedescendant`, so focus and the caret never leave the field, and the consumer renders the
  listbox. Unlike `Input`, the field keeps its `textbox` role, because HTML allows no role on a
  `<textarea>`. It emits `aria-autocomplete` always, and `aria-controls` and `aria-activedescendant` only
  while `expanded`. Query it as `getByRole('textbox')`, and never spread loose `role` / `aria-*` props
  instead.
- **`onSelect`** fires on every caret move, so a suggester reads `selectionStart` without polling.
  `textareaRef` reaches the `<textarea>`.

## `Popover`, `Menu` and `MenuButton`

The two **in-flow overlays** render as an ordinary block directly below the row that opened them, never
portalled or absolutely positioned, because the side panel's scroller (its one scrolling region) and a `Modal` body's
`overflow-y-auto` clip anything that floats past them. One overlay is absolute on purpose: Home's foot-chip panel (`home/spine/SubjectPopover`) opens
beside the chip, because opening in flow would move the rows the chip must never move. It is built on `AnchoredPanel`, the shared
non-modal dialog for a few facts and buttons beside their opener.

Both close three ways (`shared/useDismissable`): **Escape** (stopped there, so an enclosing `Modal` stays
open), a **pointer-down outside** (the trigger counts as inside) and **focus leaving**. Focus returns by
one rule (`shared/useFocusReturn`, which `Modal` also uses): to `returnFocusTo` if focus was inside the
overlay or died with it, and not if the reader already moved it.
Running an option calls `onClose` before its `onSelect`, so an option that opens the next popover gets
the last word.

A disabled entry is a `disabledReason` string, never a boolean. The entry stays visible with the reason
underneath as its accessible description. The arrow keys land on it so the reason can be read, Enter,
Space and click do nothing on it, and initial focus goes to the first enabled entry.

**`Popover`** is a non-modal `role="dialog"` holding an optional search field and one `role="listbox"`.
Focus never moves onto an option. It sits in the search field or, with no search, on the listbox, and the
active option is pointed at with `aria-activedescendant`. ↑/↓ move across sections and onto disabled
options, Home/End jump, and Enter runs, but only while focus is on the search field or listbox, so a
`header` field keeps its own keys. `returnFocusTo` is the trigger's ref, and a press on it is not
"outside". The caller owns the `search` query and filters `sections`. `initialFocusRef` focuses a
`header` field on open. An option is
`{ id, label, meta?, metaMono?, checked?, disabledReason?, onSelect }`, and `checked` paints a ✓ and sets
`aria-selected` for the current choice (the keyboard highlight is `primary-highlight`).

**`Menu`** is the ⋯ overflow menu: `role="menu"`, `w-68` (272px) and `max-w-full`. Focus is real and
roving (one item holds it, and the arrow keys move it): the first enabled item takes it on open, and ↑/↓ wrap across every item, disabled ones included.
An item is `{ id, label, hint?, tone?, checked?, disabledReason?, onSelect }`, and
`{ kind: 'divider', id }` draws a rule. `tone: 'danger'` marks the destructive verb, and `checked` makes
the item a `menuitemcheckbox`.

**`MenuButton`** is the trigger and owns no state. They are two components because the trigger sits at the
end of a row and the menu below the whole row. Pass the same ref as `buttonRef` and `returnFocusTo`, and
the same id as `menuId` and the menu's `id`.

## `ValueChip`

The inline value chip of a sentence row, and a real `<button>` that opens a `Popover`. `variant` is
`attribute`, `step` (a leading ▸, `-ml-1` so it reads as attached to the chip before it), `empty` or
`raw`, and `tone="warning"` repaints it for an attribute the schema does not have. Pass its `ref` as the
popover's `returnFocusTo`. The label is untrusted tenant text, rendered as React text and never
truncated, because a clipped attribute name names nothing. A label past 32 characters gets a `title`.

## `DragHandle`

The ⋮⋮ grip: a native HTML drag source, no library. It is a named `role="img"`, not a focus stop. The
keyboard path is the row's ⋯ menu (Move up / Move down) and its Alt+↑/↓ shortcut. A handle that must
itself be keyboard-operable is an `IconButton`, as `users/ProfileDisplayGrip` is. A drag
that starts inside an `input`, `textarea`, `select` or editable region is a text selection and not a
move. `DragHandle` applies that to its own `dragstart`, and a caller that makes the whole row draggable
wraps the row's handler in `guardDragStart` (`shared/dragGuard`).

## `Modal`

The canonical overlay. The accessibility contract is in [ux-guidelines.md](./ux-guidelines.md).
`isOpen`, `onClose` and `title` are required. `false` closes, and the panel is held for its exit
animation. `footer` is a node, or `(requestClose) => node` so a footer control
routes through `guardClose` as Escape does. `guardClose` is `{ active, message, keepLabel, discardLabel }`:
it asks before a close discards a value the reader cannot get back, and a second Escape closes. `size` is
`sm`, `md` (default), `lg` or `xl`.

## `BulkTargetList`

The paste-a-list body: a field for logins or emails, the exact lookup cost, then chips by outcome. It
issues no request itself (state is `hooks/useBulkTargetList`, parsing and the two lookups are
`hooks/bulkTargets`), and the phase actions belong to the host dialog's footer. Each outcome is its own
titled group, so nothing is dropped silently, and an ambiguous email is never picked for the reader.
