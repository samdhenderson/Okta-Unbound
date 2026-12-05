# Component primitives

Per-primitive contracts: the props, modes and capabilities of the primitives whose shape is not
obvious from their name. Read the one you are about to use. Which primitive to reach for, the hard
rules, the catalog and the raw-control exceptions are in [components.md](./components.md). Two
primitives keep their contracts elsewhere because a rung's list owns them together: `ListCountRow`
and `FilterToggle`, in [list-controls.md](./list-controls.md).

## `EntityLink`

The **one** way to reference another entity — "that rule / that group / that user / that app" — with
three modes, picked by which of `name` and `id` you pass. Never hand-roll any of them:

| You have         | Pass          | You get                                                                                                                         |
| ---------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| a name and an id | `name` + `id` | a chip with the type glyph and a chevron that opens the entity on its own tab                                                   |
| a name, no id    | `name` only   | plain text with a tooltip saying why it cannot be opened — a link is never a control that does nothing                          |
| an id, no name   | `id` only     | the missing name **stated** in the non-answer register, the raw id beside it via `CopyableId`, and the entity still opens by id |

The id-only mode is the shared home for "this reference is known only by an id" (`I-017`) — a valid
id is a valid destination whether or not the view learned a name. **Never pass the id in as the
`name`**: an id in a name's slot is indistinguishable from a group actually called `00gFAKE…`
(`I-003`). Its chrome follows the house non-answer convention ([components.md](./components.md)).

Four props parameterise the unresolved state, all with sane defaults so no caller passes Tailwind to
make it fit: `unresolvedLabel` (the words, default `"<Type> name not loaded"`), `unresolvedReason`
(the tooltip — "Okta returned no name" and "this view never asked" are different facts),
`copyIdLabel` (the copy control's accessible name; default `"Copy <type> id <id>"` in the id-only
mode and `"Copy <type> id for <name> (<id>)"` beside a chip), and `type` (required), which picks the
glyph and the destination tab. Two more props are optional: `unlinkableReason` replaces the tooltip
on the name-only text, and `copyId` adds a ghost copy button for the id beside a name-and-id chip
(ignored with no id, and in the id-only mode, which already renders `CopyableId`). Whether it links
is not a prop: it follows the id's navigability, so a chevron appears only where it can be honoured.
`size` is `sm` (default, `text-xs`) in running text or a meta line, and `md` where the reference is
a list row's primary line (`text-sm font-semibold text-neutral-900`, the row contract in
[surfaces.md](./surfaces.md)); all three modes take it, so a resolved and an unresolved reference
still share one slot in a list.

## `RuleExpressionText`

The **one** way to print a rule's condition text. It renders the expression in mono and swaps each
quoted literal the caller can name for an `EntityLink` group chip, so
`isMemberOfAnyGroup("00gFAKE1")` reads as the group instead of an opaque id. It **resolves nothing
it was not already given** — the caller passes a `resolveGroupName` (the `GroupNameResolver` shape
`ClauseGroupList` takes), there is no fetch, and an id with no known name keeps its raw quoted form
rather than becoming a half-labelled badge. It never guesses which literal is a group id: it offers
every literal to the resolver and badges only what comes back named, which is why
`user.department == "Engineering"` prints as itself.

| Prop               | Default      | What it does                                                                                                                      |
| ------------------ | ------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `text`             | — (required) | the condition text; **untrusted**, rendered escaped and never logged                                                              |
| `resolveGroupName` | `undefined`  | names group ids in the text; omitted, the whole expression prints verbatim                                                        |
| `tone`             | `'default'`  | `'default'` (`neutral-900`) for the condition in question, `'subdued'` (`neutral-700`) for one printed under another it qualifies |
| `className`        | `''`         | **layout and spacing only** — `min-w-0`, `flex-1`, a margin                                                                       |

The type treatment — `block font-mono text-xs break-words whitespace-pre-wrap` — is **fixed and not
a prop**; a size prop would reintroduce the resolved-vs-unresolved type-size mismatch `I-003` fixed
on `EntityLink`. Colour is the one axis that genuinely varied — a clause versus the alternatives
nested under it — so it is a two-value `tone` and not a colour. The badge's `copyIdLabel` names the
_id_, not the group, because two groups in one condition can share a display name (`I-009`).

## `Tabs`

The accessible tab-bar primitive (`role="tablist"/"tab"`, roving `tabindex`, arrow-key nav) with
three variants: `underline` (section nav, the default), `spine` (below) and `icons` (a glyph over a small label with a
`TabItem.tooltip` chip, for choosing a category inside a panel — the "+ Add condition" picker). Top-level
navigation is the launchpad's spine of sections, not a tab strip. Use `icons` only inside a panel that has no room
for labels beside glyphs; picking one of N views on a page is `underline`. `icons` ignores `count`. **Never hand-roll a `role="tablist"`** — the
ARIA attributes are the part that gets copied and the keyboard handling is the part that gets left
behind.

A tab that cannot be selected right now says why with `TabItem.unavailableReason`: it stays in the tab order with `aria-disabled` and the reason as its description, and selecting it (click or arrow) does nothing. It is never shipped natively `disabled`, which would hide the reason from the keyboard.

Two additive capabilities keep a caller from forking it for styling, each a property of a tab
rather than of one surface:

| Capability             | What it is                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `TabItem.icon`         | a glyph before the label; decorative, because the visible label is the name                                                           |
| `TabItem.countDisplay` | `always` (default) badges a `0`, right for a count that states a **size**; `nonzero` suppresses it, for one that states a **finding** |

`countDisplay: 'nonzero'` also holds the badge's slot open at two digits from first render
(`StableWidth`), because such a count arrives with a fetch: three badges landing at once would
otherwise shove three labels sideways in one frame (`D-053e`). A strip too wide for its panel
**scrolls**; it never wraps to a second row and never truncates a label. Where a strip has to fit,
spend its glyphs and its badges rather than its labels, and measure — a 360px side panel gives a
strip 328px of track, and the user-comparison bar's four tabs went 489px with both, 401px without
the glyphs, and 292px as bare labels. A tab that gives up a count is not giving up the fact: that
strip's tabs each state their own difference count in the body, beside the items being counted.

The `underline` variant keeps its `border-b`: the rule is the indicator's own track.

### The `spine` variant

`spine` is a **vertical tablist down the left edge of one container** — Home's kinds
(`src/sidepanel/components/home/spine/TaskSpine.tsx`).
It renders a 60px column (`w-15`): the tablist
(`aria-orientation="vertical"`), then a **foot** that fills the rest of the column and is never
shorter than one unit. Every tab is exactly one 56px unit (`h-14`), glyph (`md`) over a `text-xs`
label that never truncates. The selected tab is a gap in the track — no fill and no divider of its
own — and its neighbours draw the join to the body: the tab above closes with a bottom line, the tab
below (or the foot, when the last tab is selected) opens with a top line, each turning into the
divider on a `rounded-md` shoulder. The first tab and the foot round to the container's inner
radius, so the column needs no clip and nothing cuts a focus ring. Focus is an inset ring; motion is
the shared colour transition and nothing else. Keys are the strip's own: Up/Down (and Left/Right)
move and wrap, Home/End jump, activation is automatic.

Three additive props, each usable by any variant unless noted:

| Prop              | What it does                                                                                                                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `panelId`         | every tab carries `id={tabIdFor(panelId, key)}` (`shared/tabIds`) and `aria-controls={panelId}`, so the caller's body can be the `tabpanel` labelled by the selected tab                                        |
| `ariaDescribedBy` | describes the tablist — Home points it at its contract sentence                                                                                                                                                 |
| `foot`            | `spine` only: content for the foot, outside `role="tablist"`. The foot is always rendered, so content placed in it (absolutely, inside the foot's box) takes no layout space and shifts nothing when it appears |

The container itself — the white card, the body beside the column — is the caller's: `spine`
renders the column only, as every variant renders the strip only.

## `Tooltip`

The **hover- and focus-triggered label chip**, and the reason no new code should reach for a native
`title=`: `title` cannot be styled, fires on an uncontrollable delay, and never appears for a
keyboard user at all. It opens on hover **and** on focus after `--dur-hover-intent` (400ms, mirrored
in JS as `HOVER_INTENT_MS` the way `useCountUp` mirrors `--dur-tell`), carries `role="tooltip"`
wired to its trigger with `aria-describedby`, closes on Escape, blur, pointer-leave or any scroll
that would move the trigger, and traps no focus.

A tooltip **describes; it does not name.** An icon-only control still needs its own `aria-label`,
and the chip is additive. It renders **no wrapper element**: the
trigger comes from a render prop and the chip is portalled to `document.body`, which is what lets it
sit inside a `role="tablist"` (an intervening `<span>` fails axe's `aria-required-children`) and
inside a scroll container that would otherwise clip it. `children` is that render prop — `(trigger)
=> ReactNode`, spreading `trigger` onto the control you have already given an `aria-label`:

```tsx
<Tooltip label="Groups">
  {(trigger) => (
    <button type="button" aria-label="Groups" {...trigger}>
      <Icon type="users" />
    </button>
  )}
</Tooltip>
```

`disabled` (default `false`) suppresses the chip and still renders the trigger, with inert handlers
so the caller's markup does not change shape.

## `IconButton` and `StretchedButton`

`IconButton` is also the **disclosure** primitive: pass `expanded` + `controls` and it emits
`aria-expanded` / `aria-controls` (as `active` does `aria-pressed`). Any chevron that opens a region
uses it — never a bare `<button>`.

`StretchedButton` makes a **whole card or row activatable**: an empty, absolutely-positioned button
covering its `relative` ancestor, behind the card's own controls (`relative z-10`). It replaces both
bad alternatives — `role="button"` on a `<div>`, and wrapping the card's content in a `<button>`
(invalid content model, and axe `nested-interactive` the moment the card has a checkbox). Prefer it
over `ListRow as="button"` when the row holds its own controls, since a button cannot legally
contain a checkbox or another button. Because every card in a list shares one `label`, pass
`describedBy` pointing at that card's title. First consumer: `GroupListItem`'s row-body drill-in.

When the card **discloses** a region rather than navigating, pass `expanded` and `controls` — the
same disclosure contract, so a card and a chevron announce a collapse identically. Two traps
`AttributeHealthCard` had to solve and the next consumer will too. Scope the overlay to the card's
**header** region (`ListRow`'s `headerClassName`), or the button covers the body it just opened and
a click inside collapses the card. And give the button a `label` naming its subject — a grid of
cards otherwise offers a screen-reader user a list of identically-named controls, and `describedBy`
does not fix that, because a description is not a name.

When the card is one **choice** in a set rather than a destination — the Duplicates rung's kept
rule — pass `checked`: the overlay takes `role="radio"` with `aria-checked`, the cards sit in a
`role="radiogroup"`, and the card paints the choice with `ListRow`'s `selected`. Label each overlay
with its own subject (`Keep Engineering - US`), for the reason above.

When the card **opens something worth loading early**, pass `onIntent`: a pointer resting on the
card, or focus landing on it, calls it once after `INTENT_DWELL_MS` (a JS timer constant in
`hooks/useIntentPrefetch.ts`, not a motion token); leaving or blurring first cancels it, and it fires
at most once per hover. It is for **prefetch only** — a read whose result lands in the cache the
click would read anyway, never anything visible or undoable. The caller owns the gates: omit the
prop on a hidden tab, and bound the cost (`GroupListItem` offers it only for a group whose stated
member count fits one page, so a hover buys one request at most). A disabled overlay reads no
intent.

`IconButton variant="bare"` contributes only semantics and the focus ring: no padding, colour,
hover wash, press scale or disabled dimming. It is for a glyph that supplies its own hover and press
feedback (the clickable `BrandMark`, and the panel top's `MenuTrigger`, which draws its own
bordered face inside the ring); anything else uses `ghost`, `subtle` or `danger`.

`IconButton` is also the **gesture-handle** primitive. `onPointerDown` starts a gesture without
waiting for a click, `onKeyDown` lets the handle own a keyboard conversation while it holds focus,
and `buttonRef` lets it take focus back after the list around it re-renders. Together they are what
make a drag handle reachable from a keyboard rather than pointer-only — `ProfileDisplayGrip` is the
reference. `describedBy` carries the `id` of the paragraph explaining the key contract; render that
paragraph once per surface, never per handle.

## `StableWidth`

Holds a slot open at its widest state: pass that state as `reserve` and it renders invisibly in the
same grid cell, so the browser measures it in the reader's own font, not a hard-coded
`min-w-[...]`. The twin is
`aria-hidden` and carries `data-reserve-width`, which both test setups add to Testing Library's
`defaultIgnore`, so a text query never sees it. It reserves the **box** only; a numeric readout
still needs `tabular-nums` to stop its digits twitching inside it. `align` is `start` (default),
`center` or `end`: where the live child sits in the reserved box (`end` suits a right-aligned
number, `center` a chip or badge).

## `TextLink`

A real `<button>` that reads as a phrase in a line of text: no box, no padding, no minimum height,
so it sits inside a 20px line without moving it. That is the line between it and
`Button variant="link"`, which keeps the vertical half of the size scale so it matches the row of
buttons it sits in. `tone` is `neutral` (a path segment), `muted` (metadata that acts — a copyable
id), `primary` (an offer) or `danger` (the one fix for a fault, such as Sign in); `size` is
`sm | md | lg` (12/14/16px); `weight` is `regular | medium | semibold`; the defaults are `tone="primary"`, `size="md"` and
`weight="medium"`. The base sets no layout,
so `className` may add `gap-*`, `h-*`, `px-*` or truncation without colliding. To truncate a
label, wrap it in a `truncate` span — the control is `inline-flex`, and a bare text node inside a
flex box does not ellipsize. The panel top's path line is its first consumer.

## `PageHeader`

The trail of an in-tab push/pop stack (`hooks/useViewStack.ts`) is not rendered in the body.
`PageHeader` publishes its rung's address (section, trail, entity, id, and the current crumb's
`restore` for the panel's Back) and the panel top's `PathLine` renders it, each crumb going back to
its level — see [page-shell.md](./page-shell.md) for how one header serves a whole stack of views.

`PageHeader` takes the browsed entity's description as `descriptor`, an `EntityIdentityDescriptor`
(`shared/identityDescriptor`). Its `key` (normally the entity's id) drives the facts row: a changed
key means a different entity and crossfades, an unchanged key means the same entity refreshed and
swaps silently. Its `name` and `link` are published to the address the panel top renders, and its
`rows` are drawn as the facts row. The descriptor comes from a **pure per-entity builder** such as
`groupIdentity(detailGroup)`. The other props:

| Prop               | What it does                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------- |
| `title` (required) | the rung's name, rendered as a visually hidden `<h1>` (one level-1 heading per rung)                        |
| `subtitle`         | the one-line description of a rung with no entity; not rendered when `descriptor` is set                    |
| `sticky`           | default `false`; pins the header, collapses its facts and publishes `--header-h`. Pass the tab's `isActive` |
| `tabId`            | with `isActive`, turns on publishing the rung's address; omitted, the header publishes nothing              |
| `isActive`         | default `false`; only the active tab's header publishes, since every tab stays mounted                      |
| `trail`            | the view stack's full trail, root-first, published to the address; it does not render                       |
| `onBack`           | pops one level, published as the address's way up; absent at the root                                       |

`PageHeader` renders no title, badge, back control, breadcrumbs or verbs: it draws the facts row,
or the `subtitle` blurb when there is no descriptor.

A descriptor's `rows` group facts by category (identity, counts, timestamps); facts inside a row
wrap together and an empty row is dropped. **A builder omits a fact it cannot answer rather than
emitting a zero** — a group's rule counts are absent until the rules payload loads, and
"0 references" would state as fact something the panel never asked. `memberCount` is the exception,
because zero and unknown are distinguishable at its source. Adding an entity kind is one new builder
beside that entity (`groupIdentity.ts`, `userIdentity.ts`, `ruleIdentity.ts`) plus a unit test, with
no edit to anything shared.

## `Textarea`

The multi-line sibling of `Input`: controlled `value` / `onChange(string)`, `label` (bound by `id`)
or `ariaLabel`, `hint`, `error` (danger styling; the message replaces the hint), `rows` (default
`4`), `fullWidth` (default `true`), `disabled`, `placeholder`. Every capability below is opt-in, and
a call site that passes none of them renders the same field it always did.

- **`mono`** — code mode for expressions and identifiers. Sets the field in `--font-mono` and turns
  off spell-check, `autoComplete`, `autoCapitalize` and `autoCorrect`, which otherwise underline
  identifiers and rewrite `user.Email` mid-word. `spellCheck` overrides the mono default either way.
- **`combobox`** — the same `InputComboboxProps` object `Input` takes (`expanded`, `listboxId`,
  `activeOptionId`, `autocomplete`), for the same reason: the active option is pointed at with
  `aria-activedescendant`, and focus and the caret never leave the field. The consumer renders the
  listbox. Unlike `Input`, the field keeps its implicit `textbox` role — HTML allows no role on a
  `<textarea>` (axe `aria-allowed-role` fails `role="combobox"` there), and a textbox does not
  support `aria-expanded`. It emits the textbox autocomplete pattern instead: `aria-autocomplete`
  always, `aria-controls` and `aria-activedescendant` only while `expanded`, so it never points at an
  unrendered list. Query it as `getByRole('textbox')`. Never spread loose `role` / `aria-*` props
  instead.
- **`onSelect`** fires on every caret move (typing, arrows, clicks, drags), so a suggester reads
  `selectionStart` without polling; **`onKeyDown`** lets it drive the list. `onFocus` / `onBlur`
  open and close it.
- **`textareaRef`** reaches the `<textarea>` — to read or set the caret after inserting a suggestion,
  or to refocus. Named like `Input`'s `inputRef`.
- **`ariaDescribedBy`** appends further describing ids (a live validation summary) after the
  field's own hint or error id; it never replaces them.

## `Popover`, `Menu` and `MenuButton`

The two **in-flow overlays**: they render as an ordinary block directly below the row that opened
them, never portalled and never absolutely positioned, for the reason `SearchDropdown` gives — the
side panel's scroller, and a `Modal` body's `overflow-y-auto`, clip anything that tries to float
past them. Content below the row moves down while one is open. Both wear the same panel: white,
`neutral-200` border, `rounded-md`, `shadow-(--shadow-overlay)`.

One overlay is placed absolutely, by design: Home's foot-chip panel (`home/spine/SubjectPopover`)
opens beside the chip inside Spine's own container, because opening in flow would move the rows
the chip must never move. It wears the same panel and the same two hooks, and caps its width to fit
the 360px floor.

Both close the same three ways (`shared/useDismissable`): **Escape** (stopped there, so an
enclosing `Modal` stays open), a **pointer-down outside** (the trigger counts as inside, so a
toggle never closes-then-reopens), and **focus leaving** to another element. Focus comes back by one
rule (`shared/useFocusReturn`, which `Modal` uses too): to `returnFocusTo` if focus was inside the
overlay or died with it, and not at all if the reader already moved it somewhere else (tabbed out).
Running an option or item calls `onClose` **before** its `onSelect`, so an option that opens the
next popover gets the last word.

Disabled entries are a `disabledReason` string, never a boolean: the entry stays visible, its
label goes `neutral-400`, the reason sits underneath in `text-xs` and is its accessible
description. The arrow keys **land on it** (`shared/listNavigation`'s `reachable`): a control that
stands down with a reason stays focusable (`docs/ux-guidelines.md`), so the reason can be read.
Enter, Space and click do nothing on it; initial focus still goes to the first enabled entry.

### `Popover`

A non-modal `role="dialog"` holding an optional search field and one `role="listbox"`. **Focus
never moves onto an option** — it sits in the search field (`Input`'s `combobox` mode) or, with no
search, on the listbox itself — and the active option is pointed at with `aria-activedescendant`.
↑/↓ move across sections and onto disabled options, Home/End jump, Enter runs (nothing, on a disabled option); those keys belong to the list only while
focus is on the search field or listbox, so a `header` field keeps its own.

| Prop              | What it does                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| `open`            | showing or not; closed renders nothing                                                           |
| `onClose`         | Escape, outside pointer-down, tabbing out, and before an option's `onSelect`                     |
| `returnFocusTo`   | the trigger's ref: focus returns here; a press on it is not "outside"                            |
| `label`           | accessible name of the panel and its listbox                                                     |
| `title`           | visible `text-xs` heading ("Step: part after · String.substringAfter"); names the panel when set |
| `search`          | `{ value, onChange, label, placeholder? }` — the caller owns the query and filters `sections`    |
| `sections`        | `{ id, title?, options }[]`; a titled section is a `role="group"` named by its `Eyebrow`         |
| `emptyText`       | shown in place of the list when no option is left — say what was searched                        |
| `header`          | free-form content above the search and the list, such as a step's argument field                 |
| `subheader`       | content between the search field and the list, such as a category tab strip                      |
| `footer`          | free-form content below the list                                                                 |
| `initialFocusRef` | focus this on open instead of the search field or listbox                                        |
| `id`              | DOM id, for the trigger's `aria-controls`                                                        |

An option is `{ id, label, meta?, metaMono?, checked?, disabledReason?, onSelect }`. `meta` is the
`text-xs neutral-600` fact on the right (`metaMono` for code); `checked` paints a ✓ and sets
`aria-selected` — it is the current choice, not the keyboard highlight, which is
`primary-highlight`.

### `Menu` and `MenuButton`

The ⋯ overflow menu: `role="menu"`, `w-68` (272px) and `max-w-full`, `align` `end` (default) or
`start`. Roving **real** focus — the first enabled item takes focus on open; ↑/↓ wrap across
every item (disabled ones are focusable), Home/End jump, Enter or Space runs. An item is `{ id, label, hint?, tone?,
checked?, disabledReason?, onSelect }`; `{ kind: 'divider', id }` draws a rule. `hint` is the
right-edge note ("Alt ↑", "Del", "adds lower case") and the item's description; `tone: 'danger'`
marks the destructive verb; `checked` makes the item a `menuitemcheckbox`.

`MenuButton` is the trigger and owns no state: an `IconButton` (`size` `sm` by default) with the
registry's `more` glyph, `aria-haspopup="menu"`, `aria-expanded`, and `aria-controls` while open. ↓/↑ on it open the menu.
They are two components because the trigger sits at the end of a row and the menu below the whole
row:

```tsx
const trigger = useRef<HTMLButtonElement>(null);
const menuId = useId();
<Row>
  …
  <MenuButton label={`More actions for “${name}”`} open={open} onOpenChange={setOpen}
    menuId={menuId} buttonRef={trigger} />
</Row>
<Menu id={menuId} open={open} onClose={() => setOpen(false)} returnFocusTo={trigger}
  label={`More actions for “${name}”`} items={items} />
```

## `ValueChip`

The inline value token of a sentence row, and a real `<button>` that opens a `Popover`. `variant`
is `attribute` (mono, `neutral-100`; a non-`user.` source keeps its prefix), `step` (white, a
leading ▸, `-ml-1` so it reads as attached to the chip before it), `empty` (dashed,
`primary-text` — "Choose an attribute") or `raw` (dashed mono — a fragment kept as written).
`tone="warning"` repaints the surface for an attribute the schema does not have. `onClick`,
`expanded`, `hasPopup`, `controls`, `ariaLabel` and a `ref` (the popover's `returnFocusTo`) wire it
to its popover. A caller-supplied `title` replaces the long-label default below.

The label is untrusted tenant text: rendered as React text, **never truncated** — a long one wraps
anywhere (`wrap-anywhere`), because a clipped attribute name names nothing — and given a `title`
past 32 characters.

## `DragHandle`

The ⋮⋮ grip: a native HTML drag source, no library. `name` makes its accessible name "Drag to
move <name>"; `draggable` (default `true`), `onDragStart`, `onDragEnd` and `onPointerDown` are
forwarded. It is a named `role="img"`, not a focus stop — the keyboard path to the same move is
the row's ⋯ menu (Move up / Move down) and its Alt+↑/↓ shortcut. A handle that must itself be
keyboard-operable is an `IconButton`, the way `users/ProfileDisplayGrip` is.

A drag that starts inside an `input`, `textarea`, `select` or editable region is a text selection,
never a move. `DragHandle` applies that to its own `dragstart`; a caller that makes the **whole
row** draggable wraps the row's handler in `guardDragStart` (`shared/dragGuard`, exported from the
barrel).

## `Modal`

The canonical overlay (`components/shared/Modal.tsx`); the a11y contract is
`docs/ux-guidelines.md`.

| Prop         | Default      | Notes                                                                                                                       |
| ------------ | ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `isOpen`     | — (required) | `false` closes; the panel is held for its exit animation, `aria-hidden` + `inert`                                           |
| `onClose`    | — (required) | Escape, overlay click, ×, and a function `footer`'s close — after the guard, when there is one                              |
| `title`      | — (required) | wired to `aria-labelledby`                                                                                                  |
| `footer`     | —            | a node, or `(requestClose) => node` so a footer control routes through `guardClose` as Escape does                          |
| `size`       | `md`         | `sm` · `md` · `lg` · `xl`                                                                                                   |
| `guardClose` | —            | `{ active, message, keepLabel, discardLabel }`: asks before a close discards an unrecoverable value; a second Escape closes |

## `ListRow` `selection` and `Checkbox` `appearance="mark"`

A row that can be ticked passes `ListRow` a `selection` — `{ checked, onToggle, label,
mode? }` — and never renders its own checkbox. The row draws a leading mark from
`Checkbox` with `appearance="mark"`: a native checkbox laid transparent over an 18px
round tick, so it is still a checkbox to assistive tech. `mode` overrides the nearest
`SelectModeScope` (stories and tests only). `selection` requires a non-interactive `as`:
a button or link cannot contain a checkbox. The mark sits above a `StretchedButton`
overlay, so a ticked row can be unticked at rest. Contract and behaviour:
[surfaces.md](./surfaces.md#list-rows) and [list-controls.md](./list-controls.md#select-mode).

## `BulkTargetList`

The paste-a-list body: a field for logins or emails, the exact lookup cost, then chips by
outcome. It is a view over `hooks/useBulkTargetList` (state) and `hooks/bulkTargets`
(parsing and the two lookups); it issues no request itself, and the phase actions (Look
up, Edit list, Add) belong to the host dialog's footer. Contract:
[features-plan.md](./features-plan.md#reuse-map-build-on-these-dont-reinvent).
