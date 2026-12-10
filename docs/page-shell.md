# Page shell

The panel's chrome (the fixed frame around the content, nothing to do with the Chrome
browser), its one scroller (the single scrolling region), and the layout every rung is built
on. A rung is one screen inside a tab: a list, or one entity's detail page. Read this when
you touch `App.tsx`, the panel top (the fixed area above the scroller,
`components/panelTop/`), `PageHeader`, a sticky band (a bar that stays pinned while the page
scrolls under it), or a tab's sub-navigation.

Unfamiliar word? See the [glossary](./README.md#glossary).

## The shell does not scroll

The shell is a full-height flex column (`h-screen overflow-hidden`). `PanelTopChrome`
(`relative z-40`) sits outside the scroller, and the scroller is the content region beneath
it. Row one of the chrome is the path field `[Back][section › crumb › entity][id]` and the
Menu button. Row two is `[Okta context] … [Selection] [Refresh]`, every item 32px tall.

- **One root scroller**, the `flex-1 min-h-0 overflow-y-auto` div in `App`. No tab shadows
  it with a scroll box of its own; inner list scrollers use `.scrollable-list`. `min-h-0` is required: a flex item's default `min-height: auto`
  grows past the shell instead of scrolling.
- **The scroll root draws its own scrollbar** (`OverlayScrollbar`, mounted in `App`). A
  native one, where the platform draws classic scrollbars, would take 15px out of the scroller and leave a docked strip short of the panel
  top's Menu button. The thumb's track runs below the pinned header and strip and above the
  activity bar ([ADR-0034](./adr/0034-the-scroll-root-draws-its-own-scrollbar.md)).
- **`PageHeader` closes on a 1px `neutral-200` rule**, the strip's border. A docked strip paints
  over it, so a merged header and strip close on the strip's bottom border alone.
- **The scroll root carries `overflow-anchor: none`.** Without it, Chrome's scroll anchoring
  un-pins the collapsing `PageHeader` and the panel grows and shrinks in a loop.
- **The scroll root carries `overscroll-behavior-y: none`**, so a trackpad bounce cannot
  drag the sticky header away from the panel top.
- **Fixed chrome is a budget.** The panel top is 96px at every width: 8px, the 40px path
  row, 8px, the 32px Okta row, 8px, plus the connection banner when it shows. A band that
  never scrolls spends its height permanently, so argue before growing it.

## Two subjects, two lines

The panel top carries two subjects, one per line, and they must not converge.

|              | Path field (row one)                       | Okta context (row two)                     |
| ------------ | ------------------------------------------ | ------------------------------------------ |
| Subject      | whatever you are browsing in the panel     | the live Okta tab this panel is bound to   |
| Source       | `PanelAddressContext`, fed by `PageHeader` | `useOktaTabContext` / `useOktaPageContext` |
| Changes when | you drill in, pop, go back, switch tabs    | the Okta tab navigates or its link changes |

**The path field** (`PathLine`) shows the entity's id as a copy control. One crumb stays on
show and the rest fold into "N more levels", a menu of the hidden levels (`usePathFold`). The
active tab's `PageHeader` publishes the address, gated on `isActive` (it does nothing while its
tab is hidden), and Home publishes a
section-only one. The path never names the live Okta tab and never falls back to its entity:
a list rung says "Groups", whichever group the browser is on. Home has no `PageHeader`, so it
renders a visually hidden `<h1>Home</h1>`.

**The Okta context** (`OktaContext`) states the live Okta tab in words on a blue pill, and
never follows in-panel navigation. When the tab lands on an entity the panel is not showing,
the pill carries the **offer**: "Okta tab: **name**", **Show here** and a dismiss. The offer
has no countdown. It stays until one of those is pressed or the Okta tab moves on (to
another entity, which replaces it, to none, or to the entity the panel shows). While the tab
is live the offer stands in for the word `Live`; a problem state never yields.
Home's **Use here** (`components/home/spine/SubjectPopover.tsx`) is a different verb (an action
the panel offers): it does
not navigate, it makes the page _Home's subject_, held in memory until Stop using, the Okta
tab closing, or a change of org.

The two lines can name the same entity, because you drilled into the group you were already
looking at. A fact about the browsed entity (status, kind, counts) is in the `PageHeader`
summary, and the header repeats neither the name nor the id the path field carries.

### The way back

- **Up, within a section.** Each crumb pops to its level, and the up-a-level glyph (↰) on the section
  switcher's current row (below) pops to the tab's root.
- **Across, to another section.** The section label and a small filled caret after it are one
  control that opens the **section switcher** (`SectionSwitcher`). The path field grows open
  inside its own outline, over row two and the page, so the 96px budget holds; closing, the
  list folds a step quicker than it opened and the outline holds until it has. It lists every
  section Go to lists, in the same order and with the same glyphs, in 36px rows with no rules
  between them.
  - **A row goes back to where that tab was left**, as Go to does: the entity, or a pushed view's
    own name. A tab at its root, or never opened, has nothing open: a dash, and its row goes to
    the section's root, which loses nothing. "Nothing open" is a known answer, not an unloaded
    fact (`docs/claims.md`).
  - **The section's root is the secondary action.** Going there pops the tab's stack, so it is an
    up-a-level glyph (↰) in a leading column under Back, shown on the row's hover or focus, and
    named for what it does (`Close Payroll Portal and go to the Apps list`). Pointing at or
    focusing it previews the loss on the row: the glyph's column darkens, the rest of the row
    lightens, the `›` turns into an X on a solid `danger` disc, and a line strikes the page's
    name out, drawn left to right. A row with nothing open has no glyph: the row already goes
    there.
  - **The current section is the one dark row**, inset like the hover wash (`WashButton`). It
    is not a control, being the page on screen, but its up-a-level glyph (↰), always shown, is the way
    up to its root.
  - Focus opens on the top row. ↑ and ↓ move between rows and wrap, Home and End jump, and ← and
    → move between a row's glyph and the row.

  The places come from `usePanelPlaces`, each tab's last published address, which outlives the
  tab's deactivation and goes when its publisher unmounts. Memory only.

- **Back, to the previous place.** Back leads the path field, named for where it goes
  (`Back to Amara Okonkwo`, never a bare "Back"), and works across sections. It is omitted,
  not disabled, when there is nowhere to go, but its 32px column is kept, so the path never
  shifts and the switcher's up-a-level glyphs line up under it. There is no Forward and no keyboard shortcut,
  and pressing the last Back hands focus to the Menu button.

Back is driven by one panel-wide history (`usePanelHistory`, mounted by
`PanelHistoryProvider`). It is memory only, never `chrome.storage` or IndexedDB, and capped
at 50 places. A place is the active tab plus its rung (`PanelAddress.place`), and the history
keeps each place's `restore`, the view stack's closure over the stack as it stood. Only a
place the reader acted in is recorded: a pointer-down or key-down inside the shell arms the
place on screen, and leaving an armed place pushes it, so the rung a cross-section link
passes through is never recorded. A cross-section drill resets the destination's stack, so
the arrival is one level deep.

### Session chrome

Row two holds the controls whose object is the panel session itself, and the list is closed
at two: **Refresh** and **Selection**, the basket's count (the users, groups and rules you tick as you browse) and the way to manage
it ([ADR-0005](adr/0005-session-chrome.md), an architecture decision record, sets the test for a third). Refresh is always the
last item, so Selection's changing count never shifts it. At zero, Selection is absent, not
`(0)` (`docs/claims.md`).

## The Okta context

`resolveOktaContext` is a priority table, first row wins, and `OktaContext` draws it as one
status word beside a ring, so no state is carried by colour alone. The words, in priority
order, are `Signed out`, `Not connected`, `No Okta tab`,
`Connecting`, `Rate limited`, `Throttled`, `Sync failed` and `Live`; the evidence, tone and
ring per row are in the module comment. The pill carries no action. The ring rolls while
requests are in flight or a snapshot (the background's saved copy of the org's groups, apps and
rules) syncs, held for at least `TRAFFIC_HOLD_MS`. While an action that opens an Okta tab is hovered or focused
(`usePointingAtOkta()` from `OktaIntentContext`), the ring lifts; the controls' side is in
[components.md](./components.md#brandmark-and-keymark).

## The connection banner

`ConnectionBanner` says the connection state once, under the panel top's two lines, from the
same `OktaSession` the pill and the launchpad's session line (the launchpad is the full-width
menu of sections and search) read (copy in
`connectionBannerModel.ts`). The pill gives a word; the banner gives the sentence and the one
action, for the three states that need something done:
`no-tab` (no action), `unreachable` (**Reload Okta tab**) and `signed-out` (**Sign in**,
which reloads the Okta tab and brings it to the front with `chrome.tabs.update`, needing no
permission). After sign-in, a read that failed on the 401 reloads once on its own
([ADR-0028](adr/0028-interrupted-work-can-be-resumed.md)).

No place on screen below it states the connection in its own words: a pane whose read failed for want
of a tab renders nothing, and one that failed on a 401 says only _Waits for sign-in._
(`docs/ux-guidelines.md`). In the three banner
states Home draws no search, offers no Use here, and renders its task rows as plain text.
The banner sits inside the panel top's painted layer, outside the scroller, never sticky, and
publishes no height (its two heights are in the header of `ConnectionBanner.tsx`).

## The Menu button and the launchpad

`MenuTrigger` is the door to every section, glyph only at every width and named "Menu". It
opens the launchpad on click, Enter, Space, Down or the chord, never on hover, and is itself
the close control. The pointer leaving the panel top closes an idle menu after
`LAUNCHPAD_LEAVE_GRACE_MS` (340ms), and a press on the dimmed page closes it at once.

The launchpad is two pieces that read as one shape: the **spine** (`LaunchpadSpine`), the
Menu button grown down into every section in `TAB_DEFS` order, and the **surface**
(`Launchpad`, the painted layer itself), full-bleed with its column clearing the spine. The spine sits at `z-20` so the
button stays clickable while both rows beneath go `inert`, and the panel top's `z-40` lets
the menu overlay the scroller's sticky bands (`ActionBar` is `z-30`). Keyboard behaviour is
in `LaunchpadSpine.tsx` and `useLaunchpad.ts`; motion is in [motion.md](./motion.md#the-launchpad).

**⌘K (Ctrl+K off a Mac) toggles the launchpad** with focus in its search field.
`useCommandPalette` owns the panel's one window keydown listener, since no tab may attach one. The launchpad open, or Home active, enables the
`OrgEntityIndexProvider`.

## The first-run intro

On the first open the panel top plays an intro (`IntroStrip`), clocked by `App`
(`usePanelTopIntro`, written as `data-intro` on the shell). The launchpad stays shut until it
is done. A tap on the panel top or Escape finishes it, and reduced motion skips it
([ADR-0012](adr/0012-the-concierge-greeting-is-the-one-decorative-motion.md),
[motion.md](./motion.md#the-first-run-intro)).

## Sections

`TAB_DEFS` in `src/sidepanel/tabs.ts` is every section the panel has, and everything that
enumerates sections reads it (the launchpad's `LAUNCHPAD_SECTIONS`, `migrateLegacyTabId`,
destination labels, tab persistence). With nothing ticked, the Selection section opens on
Collections (ADR-0027).

## Sub-navigation is a view stack, not a router

A tab shell instantiates one `useViewStack` (contract in the hook's header comment), which
remembers where you are: drilling in pushes a view and Back pops it. Every rung with a strip
is a `Rung` (`components/shared/Rung.tsx`): its strip first, its body after, hidden rather than
unmounted behind a pushed view. A rung must follow these rules.

- **One `PageHeader` stays mounted per tab.** A pushed view never renders its own header; it
  feeds the existing one through `onBack`, `trail` and `descriptor`. Pass the whole `trail`
  at the root too, because its current crumb carries `restore`, which is how Back returns to
  the root.
- **The pushed view is a sibling of the list**, and the list is hidden, not unmounted, so
  component-local `useState` survives and focus restoration finds its trigger. Hiding
  destroys the scroll box, so `useScrollPreservation` banks `scrollTop` before the push and
  restores it after the pop.
- **No focus trap.** The surrounding chrome must stay reachable. Focus moves into the view
  on push and back to the trigger on pop; `restore` moves none.
- **The container ref is passed into the hook**, not returned by it, because React
  Compiler's `react-hooks/refs` rule would reject every `nav.<field>` read during render.

## A band out of flow publishes its measured height

Nothing hard-codes an offset around a band. A band measures itself and publishes its height
as a custom property, and whatever has to keep clear of it consumes that.

| Band                  | Publishes                             | Consumes                                                        |
| --------------------- | ------------------------------------- | --------------------------------------------------------------- |
| `PageHeader`          | `--header-h` on its `TabPanel`        | none                                                            |
| `ActionBar`           | `--strip-h` on its `TabPanel`         | `--header-h`                                                    |
| `ActivityBar`         | `--activity-h` on the root            | none                                                            |
| scroll root           | none                                  | `--activity-h`                                                  |
| `ExportFooter`        | `--export-footer-h` on its `TabPanel` | `--activity-h`                                                  |
| Export configure body | none                                  | `--export-footer-h` (as `scroll-margin-bottom` on its controls) |

The panel top publishes nothing. It is a sibling of the scroller, never its ancestor, so its
`z-40` stacking context (a group of layers that stack only among themselves) traps no band
inside it. `ExportFooter` is the one bottom-sticky
band; the Export configure view is not an entity rung, so the `<Entity>ActionBar` rule does
not apply to it ([action-bars.md](./action-bars.md)).

- **`--activity-h` goes on the document root**, because there is one activity bar. The
  scroll root reserves `pb-[var(--activity-h,36px)]` (never a flat `pb-*`) and the same
  value as `scroll-padding-bottom`. The 36px fallback is the condensed bar's height, and
  what the variable resolves to without a `ResizeObserver` (jsdom).
- **`--header-h` is scoped to the `TabPanel`.** Every tab stays mounted, so a root-scoped
  variable would be overwritten by whichever hidden tab measured last. `TabPanel` carries
  `data-header-scope` and `PageHeader` publishes to `closest('[data-header-scope]')`. For the
  same reason `sticky` takes the tab's `isActive`, never a bare `true`: a hidden panel would
  report a permanently pinned header.
- **`--strip-h` is the docked strip's height** (the strip, the `ActionBar`, scrolled up to the
  header and merged with it into one pinned band), sub-row, selection register (its second
  row) and an open **More** tier (the region behind More) included. A row scrolls to land below the strip with
  `scroll-margin-top: calc(var(--header-h, 0px) + var(--strip-h, 0px))`. A tab keeps every
  rung's strip mounted, so the strips take turns (`usePublishedHeight`'s `shared`): only a
  strip with a box publishes, and one leaving the screen withdraws the value only if it set
  it. A rung with no strip leaves it unset, so read it with the `0px` fallback.
- **A pinned header never shortens the page out from under itself.** Pinning collapses the
  facts, and on a page that overflows by less than the collapse the header would loop
  between pinned and expanded. So while pinned, `PageHeader` floors its `TabPanel` at
  `min-height: calc(100% + reach)` (`usePinFloor`). `useStuck` detects "pinned" with a
  zero-height sentinel watched by an `IntersectionObserver`.
- **Nothing between a band and the band it parks under may establish a stacking context.**
  `ActionBar`'s `z-30` beats `PageHeader`'s `z-20` only while both resolve against the same
  context. A forwards-filled entrance animation keeps a `transform`, which is a stacking
  context, so `animate-push-in` and `animate-pop-in` fill `backwards`. A 1px divider above a
  docked strip is the symptom.
- **A card around a sticky band clips with `overflow-clip`, never `overflow-hidden`.** `hidden`
  makes the card a scroll container, so the band pins inside the card, pushed down by its `top`.
- **A docked strip's verbs land on the column's edge by a derived travel**, never a constant
  ([action-bars.md](./action-bars.md#the-band)).

jsdom (the simulated browser the unit tests run in) has no scroller and no layout, so none of this is verifiable there. `npm run
check:dock` checks the docked-strip alignment and the no-sideways-scroll rule in a real
browser; the rest is a manual pass in the loaded extension, plus `ActionBar`'s
`StickyInAScroller` story (a Storybook example of one component in one state).

## A detail rung

**The header describes the entity; the body must not repeat it.** A detail rung passes a
`descriptor` (plain data telling the header what to draw) to `PageHeader`, built by a pure per-entity function beside its entity
(`groupIdentity`, `userIdentity`, `appIdentity`, `policyIdentity`, `ruleIdentity`). The
header renders the descriptor's `summary` through `HeaderSummary` (ADR-0035): a lead (status
dot and word, then the entity's kind), up to four counts and an optional notice, none of it ever
truncated, and no badge. The id goes to the path field, and the title is a visually hidden `<h1>`.
**Timestamps live in the body**, never the header: a group's About section, a user's Profile pane,
a rule's In Okta section, a policy's About section. A user's last sign-in is the one date the
header keeps, as the lead's trait.
A rung with no entity gets no blurb: a section root carries none, and a subtitle appears only when it states data about the rung (names, counts). The body opens on its first real section.
Adding an entity kind is one new builder plus a unit test.

**One template on every entity rung** (ADR-0024). Users, Groups, Apps, Rules and Policies
draw the header's summary, the strip in the slot order of [action-bars.md](./action-bars.md),
a check's answer under the strip, then the body: a `DetailSection` stack when the rung
answers one question, tabbed panes (each one labelled part of the body) of one card when it answers several
([components.md](./components.md)). _Check user_ on the rule and group
rungs loads one user whole as a subject owned by that rung, retracted the moment its
identity changes, and its answer is a `DetailSection` under the strip, never a pushed rung
(ADR-0010). Every fetch waits for `isActive`, and a read that costs more than the rung's
opening reads is click-to-load, with its cost on the control.

**A comparison is a pushed rung, not a modal.** Users compare exactly two; groups compare
two to five. Back returns to where it was entered with the ticks intact, and its in-place
file is the answer's _Download CSV_.
