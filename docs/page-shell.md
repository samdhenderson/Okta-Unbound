# Page shell

The panel's chrome, its one scroller, and the layout every rung is built on. Read this
when you are touching `App.tsx`, the panel top (`components/panelTop/`), `PageHeader`,
a sticky band, or a tab's sub-navigation.

## The shell does not scroll

The shell is a full-height flex column. The chrome sits **outside** the scroller,
and the scroller is the content region beneath it.

```
<div class="flex flex-col h-screen overflow-hidden">   ← the shell, never scrolls
  <PanelTopChrome/>                                    ← fixed chrome, relative z-40
  <div class="flex-1 min-h-0 overflow-y-auto">         ← the one scroller
    …tab panels…
  </div>
</div>
```

`PanelTopChrome` is one white surface of two lines
([ADR-0029](adr/0029-the-panel-top-is-two-lines.md)):

- **The chrome bar** — `[Menu] [Okta context] [Selection] [Refresh]`.
- **The path line** — `[Back] [section › crumbs › entity] [id]`.

The `Launchpad` menu opens over both from the Menu button.

A Chrome side panel gets a **classic** scrollbar, not an overlay one, and it takes
its ~15px out of the content box. With the chrome outside the scroller that channel
runs beside the content only — every band keeps its full width and its full-bleed
background, with no gutter and no seam. Three rules follow:

- **The panel has exactly one root scroller**, the `flex-1 min-h-0 overflow-y-auto`
  div in `App`. No tab shadows it with a scroll box of its own; inner list scrollers
  use `.scrollable-list`, which reserves its own gutter. `min-h-0` is load-bearing —
  a flex item's default `min-height: auto` lets it grow past the shell rather than
  scroll.
- **The scroll root carries `overflow-anchor: none`.** A pinned `PageHeader`
  collapses its facts row, losing height _above_ the viewport; Chrome's anchoring
  reads that as unintended reflow and pulls `scrollTop` back far enough to un-pin the
  header, which re-expands it, which re-pins it — the panel grew and shrank in a loop
  for anyone scrolling slowly. Every height change in this scroller is intentional, so
  there is nothing here for anchoring to protect.
- **Fixed chrome is a budget.** The panel top is two lines at every width: the 48px
  chrome bar, then the 36px path line (a 32px field and a 4px foot) — 84px by design,
  up from the single row's 64px (ADR-0029 records the trade). That is the number to
  argue with when the chrome wants to grow; a band that never scrolls away spends its
  height permanently.

## Two subjects, two lines

The panel top carries two subjects, one per line, and they **must not converge**.

|              | Path line                                  | Okta context (chrome bar)                  |
| ------------ | ------------------------------------------ | ------------------------------------------ |
| Subject      | whatever you are browsing in the panel     | the live Okta tab this panel is bound to   |
| Source       | `PanelAddressContext`, fed by `PageHeader` | `useOktaTabContext` / `useOktaPageContext` |
| Changes when | you drill in, pop, go back, switch tabs    | the Okta tab navigates or its link changes |

The **path line** (`PathLine`) reads `section › crumbs › entity name`, with the
entity's id trailing it as a copy control (its copy glyph alone below a 400px line).
The active tab's `PageHeader` publishes it, gated on `isActive`; Home publishes a
section-only address. At a section root it is the section name and nothing else —
a root's blurb stays in the body. It never names the live Okta tab.

The **Okta context** (`OktaContext`) states the live Okta tab in words on a blue pill
(`primary-light`, ruled `primary-highlight`), so it never reads as part of the grey
path field beneath it. Its states are in "The Okta context" below. When the tab lands
on an entity the panel is not showing, the pill carries the **offer**: "Okta tab:
**name**", **Show here** and a dismiss. The offer has **no countdown** — it stays
until one of those is pressed, or the Okta tab moves on: to another entity (which
replaces it), to no entity, or back to the entity the panel shows (the quick
flip-back). While the tab is live, the offer stands in for the word `Live` (still read
to a screen reader); a problem state never yields, and the offer's name truncates
instead. In a narrow pill "Okta tab:" goes to screen-reader text; Show here and the
dismiss never shrink.

The path **never** falls back to the live tab's entity: a list rung says "Groups",
not the name of whatever group the browser is on. The Okta context and the offer
**never** follow in-panel navigation. The two naming the same entity is a coincidence
— you drilled into the group you were already looking at — not duplication to remove.

A fact _about the browsed entity_ — its counts, its timestamps, its status — is a
`PageHeader` fact. Its name and id are on the path line, and the header does not
repeat them.

### The way back

Two kinds of going back, and they never compete for a label:

- **Up, within a section.** The section label pops to the tab's root and each crumb
  pops to its level. Past two intermediate crumbs the middle ones fold into a "⋯"
  (`MenuButton`, named "N more levels") that opens a shared `Menu` of the hidden
  levels, each going back to its level.
- **Back, to the previous place.** Back leads the path line, named for where it goes
  — `Back to Amara Okonkwo`, never a bare "Back" — and works across sections. It is
  **omitted, not disabled,** when there is nowhere to go back to. There is no Forward
  and no keyboard shortcut. Pressing the last Back hands focus to the Menu button.

Back is driven by one panel-wide history (`usePanelHistory`, mounted by
`PanelHistoryProvider` around the shell). It is **memory only** — never
`chrome.storage`, never IndexedDB; a closed panel starts with none — and capped at
50 places. A place is the active tab plus its rung, read from the published address
(`PanelAddress.place`, the view stack's crumb keys); the history keeps each place's
`restore` — the view stack's own closure over the stack as it stood — and Back shows
the section, then calls it. A tab whose rung depends on more than the stack re-reads
it from the restored entry (the Users tab loads the rung's user).

**Only a place the reader acted in is recorded.** A pointer-down or key-down inside
the shell arms the place on screen; leaving an armed place pushes it. A cross-section
link passes through the destination's old rung for a render or two before the deep
link lands, and that rung — never acted in — is never recorded. Back pops and disarms,
so the place it leaves is dropped.

A cross-section drill **resets the destination's stack** — Groups, Users and Rules
alike — so the arrival is one level deep and its crumbs describe the destination
alone. Back, not a crumb, is the way to where the reader came from.

### The third category: session chrome

The chrome bar also holds **session chrome** — controls whose object is the panel
session itself, neither the live Okta tab nor the rung you are browsing. That list is
**closed at two** ([ADR-0005](adr/0005-session-chrome.md)):

| Control       | Its object                                             |
| ------------- | ------------------------------------------------------ |
| **Refresh**   | re-read whatever the panel is showing                  |
| **Selection** | how many entities are in the basket, and managing them |

Both are meaningful from every rung, which is why neither can live inside a tab.
They follow the Okta context as `[Selection] [Refresh]`, and **Refresh never
moves**: it is the bar's last item, so Selection's changing count never shifts it.

At zero, Selection is **absent, not `(0)`** — a verb with nothing to act on is
omitted (`docs/claims.md`).

**Admitting a third member needs a record**, and the test is in ADR-0005: its object
must be the session, it must be meaningful from every rung, and it must fit on the
chrome bar at 360px without displacing the Okta context. Failing any of the three means it is a
tab's control that escaped, or a `PageHeader` fact.

**The Okta context is a statement, not a control** — and Back acts on what you
browse, so it lives on the path line. Neither is a third member of the list.

## The top chrome is one slab

The panel top draws **no rules**. Its only edge is where the white surface meets the
canvas beneath it.

## The Okta context

`resolveOktaContext` is the priority table — first row wins — and `OktaContext` draws
it: one status word beside a ring. **Every state is a word**; tone and the ring add to
it and never replace it, so no state is carried by colour alone.

| Evidence                                   | Word            | Tone      | Ring       |
| ------------------------------------------ | --------------- | --------- | ---------- |
| Okta answered a request with a 401         | `Signed out`    | `danger`  | still ring |
| an Okta tab exists but did not answer      | `Not connected` | `danger`  | the dot    |
| no Okta tab in the window                  | `No Okta tab`   | neutral   | the dot    |
| the first probe is running                 | `Connecting`    | neutral   | ripple     |
| the scheduler is waiting out a 429         | `Rate limited`  | `warning` | ripple     |
| the scheduler is holding back (low budget) | `Throttled`     | `warning` | slow roll  |
| the org snapshot's last sync failed        | `Sync failed`   | `danger`  | still ring |
| otherwise                                  | `Live`          | live      | still ring |

The pill carries no action: a state that needs one gets it in the connection banner
below. No role or expiry state is rendered, because
nothing reports one. While requests to Okta are in flight or a snapshot syncs, the
ring rolls — held for at least `TRAFFIC_HOLD_MS`, so an 80ms request reads as a
gesture, not a twitch; its motion waits for the first-run intro. "Requests in flight"
is the scheduler's own state (`useScheduler().state`). The ring is 24px, so it may
move; under reduced motion and `data-motion="off"` it snaps to its still form.

Ink, measured against `primary-light`: the `Live` word `primary-dark` (7.95:1),
neutral words `neutral-700` (7.90:1), `danger-text` 4.54:1, `warning-text` 4.53:1.

**Pointing at Okta.** `usePointingAtOkta()` from `OktaIntentContext`, which `App`
provides around the shell, is true while an action that opens an Okta tab is hovered
or focused: the launchpad's Open in new tab, Copy console link and Sign in to Okta
(`LaunchpadVerb.opensOkta`), the connection banner's Sign in and Reload Okta tab, and every
`OpenInOktaLink`. Each wears the still ring (`icon="okta-ring"`); while one is pointed
at, the Okta context's ring lifts.

## The connection banner

Connection and session are one fact about the whole panel, so they are said **once**,
under the panel top's two lines: `ConnectionBanner` (`components/panelTop/ConnectionBanner.tsx`),
fed by the same `OktaSession` the pill and the launchpad's session line read, with its
copy in `connectionBanner.ts`.

**Division of labour.** The pill states the status **as a word, at a glance, in every
state**. The banner carries **the sentence and the one action**, and only for the three
states that need something done. The pill never carries an action; the banner never
repeats the word. No surface below states the connection in its own words: a pane
whose read failed for want of a tab renders nothing, one whose read failed on a 401
says only _Waits for sign-in._ (`docs/ux-guidelines.md`), and a rung keeps only its
own consequence (the rule builder's "you can edit and copy this condition…").

| Session              | Banner sentence                                                                                                                        | Action                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `no-tab`             | No Okta admin tab in this window. Open one and the panel connects to it.                                                               | none — the sentence is the instruction |
| `unreachable`        | The Okta tab is not answering. Reloading it reconnects the panel.                                                                      | **Reload Okta tab**                    |
| `signed-out`         | Your Okta session ended. Sign in on the Okta tab: failed sections reload, and an interrupted run offers a retry for what was not sent. | **Sign in**                            |
| `connecting`, `live` | no banner                                                                                                                              | —                                      |

**Sign in** reloads the Okta tab and brings it to the front (`chrome.tabs.update`
with `active`, which needs no permission), because the sign-in happens there; the
launchpad's _Sign in to Okta_ does the same. **Reload Okta tab** only reloads it.
After sign-in, a read that failed on the 401 reloads once on its own
([ADR-0028](adr/0028-interrupted-work-can-be-resumed.md)).

The banner is part of the fixed top: it sits inside `PanelTop`'s surface under the
path line, outside the scroller, never sticky, and publishes nothing — `--header-h`
consumers are unaffected; the scroller simply begins lower. Showing, it adds about
44px at the default 480px width (the sentence on two lines beside the action) and up
to about 72px at the 360px floor, where the action drops under the sentence. It blurs out with the rest of the top while the menu is open.

## The Menu button

`MenuTrigger` is the launchpad's trigger and the door to every section: a bordered
button whose face is the Unbound mark and a chevron — **glyph only at every width** —
named "Menu", with a tooltip carrying the chord for this keyboard (`Menu (⌘K)` on
macOS, `Menu (Ctrl+K)` elsewhere; `shortcutLabel` in `src/shared/utils/platform.ts`,
which reads User-Agent Client Hints rather than parsing the user-agent string).

**The glyph does not report the Okta tab.** `resolvePanelTopMark`
(`usePanelTopMark.ts`) has three jobs — rest, open and the intro — first row wins:

| Condition             | Glyph                     | Colour        |
| --------------------- | ------------------------- | ------------- |
| Intro absorb          | ring, fast roll, raised   | `primary`     |
| Intro spread / gather | ring, bloom               | `primary`     |
| Intro pre             | still ring                | `primary`     |
| Menu open             | the U, raised             | `primary`     |
| Intro reveal          | the U (the ring → U wave) | `primary`     |
| Rest                  | the U                     | `neutral-900` |

## The launchpad

The Menu button (`aria-haspopup="menu"`, absolute at `top-1 left-2`, 40px tall and
centred in the 48px chrome bar; the bar's `pl-17.5` clears its column) opens the
`Launchpad` (`role="menu"`) **on click, Enter, Space or the chord only — never on
hover**. A hover washes the button. Open keeps its own look — a `primary-light` face,
the glyph raised to `scale-106` in primary and the chevron turned — so hover never
reads as open. The pointer leaving the chrome still closes an idle menu,
after `LAUNCHPAD_LEAVE_GRACE_MS` (340ms). Closing plays `drop-out` before the menu
unmounts (`useExitPresence`; see [motion.md](./motion.md#the-launchpads-primitive)). The launchpad is `absolute` inside the panel-top surface
at `z-10` within it, its 48px head row level with the chrome bar; the Menu button
sits at `z-20` so it stays in place and clickable while the menu is open, and both
lines beneath blur out and go `inert`. Because the surface
is `z-40`, the menu overlays the scroller's sticky bands (`ActionBar` is `z-30`).

**⌘K (Ctrl+K off a Mac) toggles the launchpad**, with focus in its search field; the
field's hint prints the chord for this keyboard. `useCommandPalette`
owns the panel's one window keydown listener and calls its `onChord`; there is no
separate palette dialog.

The launchpad holds, in order: the org and session line, search, **Go to** (every
section), the entity's actions (Open in new tab and Copy console link when the entity
has an Admin Console link; Pin/Unpin; Sign in to Okta only when signed out), **Jump
back** (working-set recents), and panel commands (the guide, replay the welcome).
Its open state, together with Home, gates the `OrgEntityIndexProvider`'s `enabled`.

**Go to** is a grid of 60px square tiles with no visible eyebrow (the group keeps
"Go to" as its accessible name). Its rows are **balanced, not filled**:
`balancedRows` (`panelTop/goToLayout.ts`) takes the fewest rows the measured width
allows and spreads the sections evenly over them, so rows differ by at most one
tile and a shorter row is centred — 4 + 4, 5 + 4 or 4 + 3 + 3, never 5 + 1. Adding a
section is still one `TAB_DEFS` entry; the grid needs no change. Arrow keys stay
linear in reading order, like the rest of the menu.

## The first-run intro

On the first open the panel top plays its intro before anything else: the sections
fan out of the Menu button across the chrome bar (`IntroStrip`), gather back into it,
the ring rolls and waves back into the U, and the Okta context, the path line,
Refresh and the active rung's facts row are revealed. `App` owns the clock (`usePanelTopIntro`, fed by `useFirstRun`'s greeting
flag) and writes its phase as `data-intro` on the shell, which is how a
`PageHeader` facts row — inside the scroller, nowhere near the panel top — fades in
on the same beat (`.intro-reveal`).

- **The launchpad stays shut until it is done** — `useLaunchpad({ disabled })`
  blocks the Menu button (click and keyboard) and the chord.
- **A tap on the chrome or Escape finishes it**, and the tap does nothing else.
- **Home's greeting waits for it** (`HomeTab`'s `greetingHeld`): the two are one
  show under one flag, and "Replay the welcome" replays both.
- **Reduced motion, `[data-motion='off']` and no stylesheet skip it outright.**

The licence, and why the show is the panel's one decorative motion, is
[ADR-0012](adr/0012-the-concierge-greeting-is-the-one-decorative-motion.md); the
CSS is in [motion.md](./motion.md#the-first-run-intro).

## Sections

`TAB_DEFS` in `src/sidepanel/tabs.ts` is every section the panel has, and
**everything that enumerates sections reads it**: the launchpad's Go to (all of
`TAB_DEFS`, Selection included — the Selection control appears only while something is
ticked, and with nothing ticked Selection opens on Collections; ADR-0027), `migrateLegacyTabId`,
destination labels, tab persistence.

The Go to list is `LAUNCHPAD_SECTIONS` in `panelTop/launchpadModel.ts`, so the panel
and the user guide's frames read the same list.

## Sub-navigation is a view stack, not a router

The panel has no router. A tab shell instantiates **one `useViewStack`** and gets
`push`/`pop`/`popTo`/`reset`, `currentEntry`, `depth`, `isRoot` and a breadcrumb
`trail`.

- **One `PageHeader` stays mounted per tab** and swaps its contents as views are
  pushed and popped. A pushed view never renders its own header; it feeds the
  existing one through `onBack`, `trail` and `identity`, which the header publishes
  to the path line. Pass the whole `trail` at the root too: its current crumb carries
  `restore`, which is how Back returns to the root.
- **The pushed view is a sibling of the list, never a replacement for it.** The stack
  preserves _navigation_ state only — anything the list holds in component-local
  `useState` (a progressive-reveal window, per-row expansion) dies if the list
  unmounts, so the list is hidden and kept mounted. Focus restoration needs the
  trigger still in the document, which is the same reason.
- **Scroll is the exception either way.** Hiding is `display: none`, which destroys the
  scroll box, so `useScrollPreservation` banks `scrollTop` before the push and restores
  it after the pop.
- **No focus trap.** A pushed view replaces the list in the page flow rather than
  overlaying it, so nothing behind it is inert and the surrounding chrome must stay
  reachable. Focus moves into the view on push and back to the trigger on pop, using
  `Modal`'s `FOCUSABLE` selector.
- **`transition` is a CSS hint and gates nothing.** `animate-push-in` /
  `animate-pop-in` decorate the arriving surface; the focus effect runs on the commit
  that mounts it, before a frame has played.
- **`restore` moves no focus.** The current crumb's `restore` puts the stack back
  exactly as it was, from wherever it has moved to — the panel's Back calls it — and
  focus stays on Back. A later pop then restores no origin focus.
- **The container ref is passed into the hook**, not returned by it — React Compiler's
  `react-hooks/refs` rule treats an object carrying a ref as a ref and would reject
  every `nav.<field>` read during render.

## A band out of flow publishes its measured height

**Nothing hard-codes an offset around a band.** A band measures itself and publishes
its height as a custom property; whatever has to keep clear of it consumes that. One
owner per variable, every value measured.

| Band                  | Position                                          | Publishes                             | Consumes                                                        |
| --------------------- | ------------------------------------------------- | ------------------------------------- | --------------------------------------------------------------- |
| panel top             | `relative z-40`, outside the scroller             | —                                     | —                                                               |
| `PageHeader`          | `sticky top-0 z-20`                               | `--header-h` on its `TabPanel`        | —                                                               |
| `ActionBar`           | `sticky top-[var(--header-h,0px)] z-30`           | —                                     | `--header-h`                                                    |
| `ActivityBar`         | `fixed bottom-0 z-50`                             | `--activity-h` on the root            | —                                                               |
| scroll root           | `flex-1 overflow-y-auto`                          | —                                     | `--activity-h`                                                  |
| `ExportFooter`        | `sticky bottom-[var(--activity-h)] z-10`, in flow | `--export-footer-h` on its `TabPanel` | `--activity-h`                                                  |
| Export configure body | in flow                                           | —                                     | `--export-footer-h` (as `scroll-margin-bottom` on its controls) |

The Export configure view's footer is the one bottom-sticky band. It sits in flow at the
end of the view and parks above the activity bar (`--activity-h`), holding the count, or
the one reason Download is off, beside Preview and Download CSV. It publishes its own
height to its tab's `[data-header-scope]`, gated on `isActive` like `--header-h`, and the
configure body consumes it as `scroll-margin-bottom` on its inputs and buttons, so a
control focused near the bottom is never scrolled underneath the band. The view is not
an entity detail rung, so the `<Entity>ActionBar` rule does not apply to it
([action-bars.md](./action-bars.md)).

Three variables, and they publish to different places for a reason. `--header-h` is
per-`TabPanel` (see below); `--activity-h` goes on the document root because there is
exactly one activity bar in the panel, and a root-scoped value cannot be clobbered by
a hidden tab.

The panel top is outside the scroller, so it has nothing to stick to and nothing below
it needs to park clear of it — the scroller's own top edge already begins beneath it.
Its `z-40` is what lets the launchpad overlay the sticky bands. It is a sibling of the
scroller, never its ancestor, so its stacking context traps no band inside it.

**The bottom reserve is the same rule as the sticky offsets.** The `ActivityBar` is
`fixed`, so it is out of flow and paints over the end of whatever is scrolling behind
it. The scroll root reserves `pb-[var(--activity-h,36px)]` — never a flat `pb-*`,
which goes wrong on any change to the bar's padding or its bucket rack. The fallback
is the condensed bar's own height, which is both what the bar boots into and what the
variable resolves to wherever there is no `ResizeObserver` (jsdom).

**`--header-h` is scoped to the `TabPanel`, not the document root.** Every tab stays
mounted, so all nine headers exist at once and a root-scoped variable would be
overwritten by whichever _hidden_ tab measured last. `TabPanel` carries
`data-header-scope`; `PageHeader` publishes to `closest('[data-header-scope]')`. For
the same reason, `sticky` takes the tab's `isActive`, never a bare `true`: a hidden
panel is `display: none`, so its sentinel never intersects and it would report a
permanently pinned header and publish a stale height.

"Is it pinned?" is answered by a zero-height sentinel in normal flow above the
header, watched by an `IntersectionObserver` (`useStuck`) whose `rootMargin` comes
from the header's own resolved `top` — no scroll listener, nothing per frame, and no
reference to the shared scroller.

**Nothing between a band and the band it parks under may establish a stacking
context.** `ActionBar`'s `z-30` beats `PageHeader`'s `z-20` only while the two
resolve against the same context. A wrapper whose entrance animation touches
`opacity`/`transform` and fills _forwards_ stays one after it finishes, computing
`transform: matrix(1, 0, 0, 1, 0, 0)` rather than `none`. That is why the two
view-stack primitives fill `backwards`, and why a 1px divider above a docked strip is
the symptom to look for.

None of this is verifiable in jsdom — there is no scroller and no layout. It is a
manual check in the loaded extension, plus `ActionBar`'s `StickyInAScroller` story,
which carries a real scroller and a real sticky header.

## A detail rung

A rung that describes one entity is: **the tab's `PageHeader`, then a sticky
`ActionBar`, then the body.** The body is a `DetailSection` stack when the rung
answers one question, and tabbed panes of one card when it answers several — see
[components.md](./components.md) for that threshold, and for which verbs the strip
carries and where each is allowed to live. This doc says only that the strip is the
second thing on the rung.

**The header describes the entity; the body must not repeat it.** A detail rung
passes `identity` and `identityKey` to `PageHeader`, built by a pure per-entity
descriptor function living beside its entity (`groupIdentity`, `userIdentity`, `appIdentity`,
`policyIdentity`,
`ruleIdentity`). The header renders the descriptor's rows as label-over-value fact
cells — the id excluded — and status as a labelled `Status`/`Type` fact, not a badge;
its title is a visually hidden `<h1>`. The entity's name and id are on the path
line. A rung with no entity gets a one-line blurb instead. There is never a second
identity card at the top of the body — it opens on its first real section.
`PageHeader` owns chrome only and never learns what a group or a user is, so adding an
entity kind is one new builder plus a unit test.

**A rung may hold one subject it did not navigate to.** The rule and group rungs
browse an entity and fetch nothing about people until asked; _Check user_ loads
one user whole — the validated user plus their complete
group list — as a subject owned by that rung's identity and retracted the moment
it changes. The answer is a `DetailSection` under the strip, never a pushed rung:
the admin is still looking at the rule or the group (ADR-0010,
[action-bars.md](./action-bars.md)).

### One template on every entity rung

Users, Groups, Apps, Rules and Policies draw the same rung (ADR-0024): the header's
facts from the entity's builder, the strip in the slot order
[action-bars.md](./action-bars.md) fixes, a check's answer under the strip, then the
body. Every rung is reached the same way — a click on its list row
([list-controls.md](./list-controls.md)) or a deep link that pushes it — and every
fetch on it waits for `isActive`. A read that costs more than the rung's opening reads
is click-to-load, with its cost stated on the control.

**A comparison is a pushed rung, not a modal.** Users compare exactly two; groups
compare two to five, entered from a 2–5 tick on the list or from the group rung's
picker. The rung's address names the comparison, Back returns to where it was
entered with the ticks intact, and its in-place file is the answer's _Download CSV_.
