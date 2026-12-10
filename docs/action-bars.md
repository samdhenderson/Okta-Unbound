# Action bars

A rung's verbs live in one place: the `ActionBar` strip beneath the header. A rung is one
screen inside a tab, a verb is an action the panel offers (Add, Deactivate), and the strip is
the row of verbs under a page header. The primitive
is [`components/shared/ActionBar.tsx`](../src/sidepanel/components/shared/ActionBar.tsx),
with its arithmetic in `actionBarFit.ts` and its measuring in `useActionOverflow.ts`.

Unfamiliar word? See the [glossary](./README.md#glossary).

## A page-level verb lives on the strip

A verb whose object is the whole page belongs in the `ActionBar`. A verb scoped to one
section's data belongs in that section's `DetailSection.actions` slot. `PageHeader` takes
no verbs. The reference section verb is the rule rung's **Edit groups** in the
_Then add to groups_ card (`RuleTargetsEditor`), which is omitted, never disabled, for a
Broken rule, with no Okta tab, or when the rung has no reload and resume to follow a write.

## Every page wraps the strip

No page renders `<ActionBar>` directly. It renders its own `<Entity>ActionBar`, which
computes the `ActionDescriptor[]` (plain data, one verb each), owns whatever local state a
tier (the region behind **More**) needs, and hands both
to the shared strip. `UserActionBar` is the reference shape: entity plus one callback per
verb in, descriptors and tier contents out, and no disclosure button of its own. This
holds at one action, because the wrapper is where the second verb goes.

The wrapper is the rung's `strip`: `<Rung strip={<GroupsListActionBar … />}>`, the shared box
that renders it first and the body after it, which is the one shape a strip can dock in.
ESLint refuses an `<Entity>ActionBar` anywhere else, and the shared `ActionBar` outside a
`*ActionBar.tsx` wrapper. The band owns its vertical rhythm: 12px above the first row, between
rows and below the last, whichever rows are filled, so no row or caller sets its own.

## Verbs are data, never children

`ActionBar` takes `actions={ActionDescriptor[]}` (`actionBarTypes.ts` has the fields). The
strip measures each action once and re-splits the row as the panel is dragged. A
descriptor carries no JSX, no `className`, no `aria-pressed` and no badge slot, because an arbitrary node cannot be measured from a cached width. Arbitrary UI goes in
`expansion` (the tier) or `subRow` (always visible, inside the band, the pinned bar the strip
draws), neither of which is
measured.

Declaration order is reading order and overflow order: put the verb an admin came to press
first. `priority` is `flex` by default and `pinned` for a `primary` action; `pinned`
never overflows (the row wraps first) and `tier` never reaches the row. The strip owns **More**, so never render your own, and leave the tier uncontrolled unless
the page must collapse it on a rung change. The tier is a region, not a menu, because `role="menu"`
would forbid the arbitrary UI `expansion` holds.

## Where a new verb goes

Ask these in order.

1. **Is its object the whole page?** If not, it belongs to a section, a selection or a
   filter. A selection-scoped verb goes in the `register` (below; the strip's second row), a section-scoped one in
   that section. One carve-out follows this list.
2. **Is the handler wired, and does the verb have an object right now?** If not, the
   descriptor does not exist yet. Omit it.
3. **Can a second press undo it?** If not, the verb starts in the tier
   (`priority: 'tier'`), behind a confirm `Modal` whose text states the consequence in
   plain language beside the control (_"Blocks sign-in until reversed"_). A wizard in front
   of a verb does not move it into the row. Several Okta operations that answer one admin
   question are modes inside one confirm, not sibling verbs. A verb
   with no prior state to capture (a password change) may still ship if the audit entry is
   written anyway, the refusal is declared in `NOT_UNDOABLE_TYPE` (`shared/reversibility.ts`),
   and the confirm says it cannot be undone (`docs/adr/0009-a-write-with-no-prior-state.md`, an architecture decision record).
4. **Yes to both?** It starts in the row, `priority: 'flex'`.
5. **Is it rare enough that the row is not its to spend?** Frequency may move a row verb
   down to the tier, never up, and never brings a confirm `Modal` with it.

**The carve-out: a verb scoped to a pane's filter** (a pane is one labelled part of a rung's
body) may sit in the tier, never the row,
when all four hold. The filter is owned by a pane of this rung. The label carries the
measured surviving count (`Set attribute on 47 members`) from a loaded list, never
projected from an entity's own count. The descriptor is absent unless that pane is on
screen, since a count quoting a filter the reader cannot see is a claim they cannot check
(`docs/claims.md`). And `expansion` carries one sentence naming the scope, including whose
members it is not. The reference is `set-profile-attribute` in `GroupActionBar`, which runs
the basket verb over an ad-hoc basket (`selection/cohortBasket`, `docs/adr/0008`; a basket is the users, groups and rules ticked in the
panel, and an ad-hoc one is built for a single run) and is
absent, not disabled, with no tab connected.

## A press that opens a confirm is never red

`danger` marks the press that writes something away, which is the confirm control inside
the dialog. A descriptor that opens a confirm writes nothing, so it takes the default or
`secondary` fill however destructive the write behind it, and the tier renders every
descriptor as `secondary`. The confirm's tone comes from `writeTone` in
`shared/reversibility` (`docs/selection-verbs.md`), and a bulk write behind a descriptor
runs the shared write flow through `VerbRunner`, with no confirm-then-close modal of its own
(`docs/adr/0026-one-write-flow.md`).

## `primary` is a verb that acts

At most one `primary` per strip, and both questions must answer yes. Is its object the
whole page, not a selection, a filter or a section? Does pressing it act, by opening a
modal or performing the operation? Opening the modal counts. `GroupActionBar`'s **Add** is the reference. A fetch is never `primary`, and
neither is a toggle that opens a read-only panel.

A read-only check that fetches a subject (_Check user_ on the rule and group rungs) sits
in the row and is never `primary`. Its `title` names the requests it costs, and with no
Okta tab it is omitted. Its answer is a `DetailSection` under the strip with its own Clear
(ADR-0010). A check is named _Check_ plus its counterpart ([claims.md](./claims.md);
ADR-0024).

Where that leaves an export:

1. **An acting verb wins.** On a rung that has one, every export is `priority: 'tier'`.
2. **With no acting verb, the one whole-rung export may hold `primary`.**
   `GroupsListActionBar` keeps `export-list` and `RulesListActionBar` keeps
   `export-rules`. Any other export on those rungs goes to the tier.
3. **Otherwise the rung has no `primary`.**
4. **A read-only rung may have no page verbs.** `actions` is then `[]` and `ActionBar`
   draws no action row. `AppsListActionBar` and `PoliciesListActionBar` are this shape and
   pass no `register` either.

Rule 2 is policed by a comment above the descriptor array that enumerates every verb the
rung offers in any state and which `primary` question each fails (`RulesListActionBar` is
the model). A rung that grows an acting verb loses the fallback in the same change.

## Every detail strip has the same slots

A detail rung's strip is filled in this order (ADR-0024).

| Slot         | Holds                                                              |
| ------------ | ------------------------------------------------------------------ |
| Row, primary | The one reversible acting verb, if the rung has one (_Add_)        |
| Row          | Read-only verbs: _Compare_, then the check (_Check user_)          |
| More         | Scoped exports (they open the Export tab), then verbs with no undo |
| Under strip  | A check's answer, a `DetailSection` with its own Clear             |

## An entity export opens the Export tab; only an answer downloads

An entity export always opens the Export tab pre-scoped, through the `ExportRequest`
route, so no strip writes an entity file itself. Only a computed answer (a run's report, a
group comparison) downloads in place. It is labelled **Download CSV** and goes through
`csvUtils.generateCSV`, so every cell passes `escapeCSV`. A cell the answer does not know is
blank, never `0` and never an error message.

## The open panel says so in words

A panel toggle states its own state in its label (`This group (2)` becomes `Hide this
group`), because a descriptor carries no `aria-pressed`. An open toggle takes `priority: 'pinned'`, so the control that closes a
panel is never behind **More** while the panel is open; closed, it is `tier`. A verb that
pushes a rung (the rules list's **View duplicates**, the Users list's **View refusals and
lockouts**) is not a toggle: it is `secondary` with `priority: 'flex'`. A rung's filter panel
is not in the tier either; its control is the `FilterToggle` in the `subRow`
([component-primitives.md](./component-primitives.md)).

## The selection register

`register` is the strip's second measured row, for verbs whose object is what the reader
has ticked and for nothing else. It sits on the band's own painted layer, ranged right (aligned right), one
button size down (`xs` against the action row's `sm`), with no border, rule, divider or
wash (a faint background tint), and its verbs keep `secondary`. The leading position must hold a control whose worst
outcome is another click, so a register verb with no symmetric undo starts in the tier
rather than being appended.

- **Selection furniture (the controls for managing a selection) does not live here.** `Select all shown`, `Deselect shown` and
  **Select** stand on the rung's `ListCountRow` beside the figures they act on, as
  `variant: 'link'` ([component-primitives.md](./component-primitives.md)).
- **No label in the register carries a count.** The rung's `ListCountLine` states how many
  rows matched and how many are ticked, once. A count in a label is a second copy that can
  disagree and re-measures the row on every tick, so what a control acts on goes in its
  `title`. The carve-out's measured count is the one exception: that verb writes to a cohort (the set
  of entities one run acts on together) whose extent the reader cannot otherwise see.
- **Pass it whenever the rung has a selection verb, in every state.** Groups passes it
  empty too. An empty register takes no height, so the band keeps its 12px rhythm until the
  first verb arrives. A rung with a selection but no selection verb (Applications, Auth
  Policies) passes no `register`.
- **The register overflows against its own width** into the action row's one tier behind
  the one **More**. `ActionBar` never reorders, so the leading descriptor is the caller's to
  keep correct.
- **The tier region is rendered even when empty.** Closed it is `0fr` and costs no height,
  so it never pops in under the pointer that just ticked a checkbox. **More** itself stays
  absent while the tier is empty.

## The selection bar

A page whose own list can be ticked may give its strip a `selectionBar`. While rows ticked
on that page's list exist, the action row crossfades into a bar in the same grid cell: **×**,
_N selected_ with the caller's one sentence of scope, the selection's verbs, and **More**. Motion is the `.bar-swap` recipe in
[motion.md](./motion.md#the-action-strips-row-swap).

- **The bar is the page's strip in a mode.** Pass `selectionBar` through the
  `<Entity>ActionBar` wrapper, never from the page (ADR-0027). The title is the one count, so
  no verb label in the bar carries a number.
- **Its verbs act on the rows ticked in this list only.** Rows ticked elsewhere are counted
  in the note and never acted on. The run gets a basket built as a value
  (`cohortBasket.groupMembersBasket`, `useRosterTicks`), so the reader's wider selection is
  untouched, and **×** unticks only the rows ticked here.
- **Placement follows the same questions.** A reversible or read-only verb may sit in the
  bar (`flex`, moved behind the bar's **More** below 400px). A verb with no symmetric undo
  starts in the bar's tier, behind the shared write flow's confirm, with its consequence in
  `expansion`.
- **While the bar shows, the page row is out of sight**, so a filter-scoped verb never sits
  beside a ticked-rows verb of the same name, and the page's tier closes.

## Refresh is app chrome

There is one refresh, in the panel top (the fixed area above the scroller), on every rung of every tab, and no strip or
`PageHeader` declares its own. Its accessible name names what the panel is showing:
_Refresh the apps list_, _Refresh Payments Team_, never _Refresh this group_. It has no
visible label, badge or count, and an initial load belongs in the rung's own empty state.

## The band

The strip rests as a card the width of the rung and grows past the rung's margins as it
docks (scrolls up to the page header and merges with it), so header and strip end up one
continuous pinned bar. The merge animates the
band's `::before`, so the fitted row's width and padding never change and the overflow
observer sees no churn. Never put a layout property on a fitted row's timeline.

Docked, the first verb moves onto the list rows' and the header summary's left edge, **More**
and the register onto the right edge, and a full-width sub-row and an open tier widen to
both. The verbs move by `translate` and the full-width rows by their padding, so the fit
pass never re-splits while scrolling. The travel (`--dock-travel`)
is derived, never assumed, because strips sit in different places (the tab column on most
rungs, the whole panel on the Selection tab). The formula is in `tailwind.css` at
`.dock-band`'s "Where the verbs land", and `npm run check:dock` checks it in a real browser.

Never pass a `style` prop to the band. `useActionOverflow` publishes `--bar-bleed` on the
band and `--dock-offset` on the band's parent imperatively, and a `style` prop clears them
on the next render.
