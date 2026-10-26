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

`PanelTopChrome` is one white surface. Row 1 is `[mark] [address bar] [Selection]
[Refresh]`; the `Launchpad` menu opens over it from the mark.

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
- **Fixed chrome is a budget.** The panel top is one row at every width: an 8px top
  pad, one 48px band — the mark, the address field and Refresh share its top and
  bottom edges — and an 8px bottom pad: 64px by design (not yet measured in
  Chromium). That is the number to argue with when the chrome wants to grow; a band
  that never scrolls away spends its height permanently.

## Two subjects: the address and the mark

The panel top carries two subjects, and they **must not converge**.

|              | Address bar                                | Mark + handoff offer                       |
| ------------ | ------------------------------------------ | ------------------------------------------ |
| Subject      | whatever you are browsing in the panel     | the live Okta tab this panel is bound to   |
| Source       | `PanelAddressContext`, fed by `PageHeader` | `useOktaTabContext` / `useOktaPageContext` |
| Changes when | you drill in, pop, or switch tabs          | the Okta tab navigates                     |

The **address bar** (`AddressBar`) reads `section › crumbs › entity name`, with the
entity's id as a copy control. The active tab's `PageHeader` publishes it, gated on
`isActive`; Home publishes a section-only address. The section label pops to the
tab's root and each crumb pops to its level — that is the back button and the
breadcrumb trail, and there is no other.

The **mark** (`PanelTopMark`) and the **handoff fold** describe the live Okta tab.
When the tab lands on an entity the panel is not showing, the fold drops down over
the address with a 5s countdown that pauses on hover or focus, then gathers into a
chip; **Show here** opens that entity in the panel.

The address **never** falls back to the live tab's entity: a list rung says "Groups",
not the name of whatever group the browser is on. The mark and the offer **never**
follow in-panel navigation. The two naming the same entity is a coincidence — you
drilled into the group you were already looking at — not duplication to remove.

A fact _about the browsed entity_ — its counts, its timestamps, its status — is a
`PageHeader` fact. Its name and id are in the address bar, and the header does not
repeat them.

### The third category: session chrome

Row 1 also holds **session chrome** — controls whose object is the panel session
itself, neither the live Okta tab nor the rung you are browsing. That list is
**closed at two** ([ADR-0005](adr/0005-session-chrome.md)):

| Control       | Its object                                             |
| ------------- | ------------------------------------------------------ |
| **Refresh**   | re-read whatever the panel is showing                  |
| **Selection** | how many entities are in the basket, and managing them |

Both are meaningful from every rung, which is why neither can live inside a tab.
They follow the address field as `[Selection] [Refresh]`, and **Refresh never
moves**: it is the row's last item, so Selection's changing count never shifts it.

At zero, Selection is **absent, not `(0)`** — a verb with nothing to act on is
omitted (`docs/claims.md`).

**Admitting a third member needs a record**, and the test is in ADR-0005: its object
must be the session, it must be meaningful from every rung, and it must fit on the
row at 360px without displacing the address. Failing any of the three means it is a
tab's control that escaped, or a `PageHeader` fact.

**The session state is a segment, not a control.** `SessionSegment` sits at the
address bar's trailing end and states only what the panel has evidence for:
`Connecting`, `Live`, `No Okta tab`, `Reconnect` (the tab is unreachable) or
`Sign in` (after a 401); both recovery links reload the Okta tab. No role or expiry
state is rendered, because nothing reports one.

## The top chrome is one slab

The panel top draws **no rules**. Its only edge is where the white surface meets the
canvas beneath it.

## The mark's states

The panel-top mark **rests as the U** and is **the ring** whenever it is in motion
or the reader points at an action that opens an Okta tab. `resolvePanelTopMark`
(`usePanelTopMark.ts`) is the priority table, first row wins:

| Condition                                             | Mark                      | Colour                                 |
| ----------------------------------------------------- | ------------------------- | -------------------------------------- |
| No Okta tab                                           | the dot                   | `neutral-400`                          |
| Detecting the Okta tab                                | ring, ripple              | `neutral-900`                          |
| Okta cooldown (rate-limit pause)                      | ring, ripple              | `warning`                              |
| Okta throttled                                        | ring, slow roll           | `warning`                              |
| Navigating, syncing, requests in flight, intro absorb | ring, roll                | `neutral-900` (`primary` in the intro) |
| Intro spread / gather, then pre                       | ring, bloom / still ring  | `primary`                              |
| Pointing at an Okta action                            | still ring                | the menu's `primary`, else as at rest  |
| Launchpad open                                        | the U, raised — not bloom | `primary`                              |
| Okta-tab offer counting down                          | ring, lit keys 18 → 0     | `primary`                              |
| Intro reveal                                          | the U (the ring → U wave) | `primary`                              |
| Sync failed                                           | the U                     | `danger`                               |
| Rest                                                  | the U                     | `neutral-900`                          |

"Requests in flight" is the scheduler's own state (`useScheduler().state`: processing,
active requests or a queue), so every Okta call the panel makes turns the U into the
ring. A burst holds the ring for at least `TRAFFIC_HOLD_MS` — the whole unroll plus a
beat of roll — so an 80ms request reads as a gesture, not a twitch. The traffic rows
wait for the first-run intro to finish.

Pointing does not wipe a running offer countdown while the menu is shut — the offer
is already the ring. "Pointing" is `usePointingAtOkta()` from `OktaIntentContext`,
which `App` provides around the shell: the launchpad's Open in new tab, Copy console
link and Sign in to Okta (`LaunchpadVerb.opensOkta`), the session segment's Sign in
and Reconnect, and every `OpenInOktaLink` report hover and focus into it. Each wears
the still ring (`icon="okta-ring"`); the gathered chip's 16px mark is the still ring
too, because it stands for the Okta tab.

## The launchpad

The mark is a 48px Unbound mark button (`PanelTopMark`, `aria-haspopup="menu"`,
absolute at `top-2 left-3`; the row's `pl-17.5` is its 12px inset, 48px box and a
10px gap) that opens the `Launchpad` (`role="menu"`) **on click, Enter, Space or ⌘K
only — never on hover**. A hover answers with a lift instead: a hairline
`neutral-200` border fades in, a `--lift-1` shadow appears and the glyph rises 1px.
Open keeps its own look — the glyph raised to `scale-106` in primary — so hover
never reads as open. The pointer leaving the chrome still closes an idle menu,
after `LAUNCHPAD_LEAVE_GRACE_MS` (340ms). Closing plays `drop-out` before the menu
unmounts (`useExitPresence`; see [motion.md](./motion.md#the-launchpads-primitive)). The launchpad is `absolute` inside the panel-top surface
at `z-10` within it; the mark sits at `z-20` so it stays in place and clickable while
the menu is open, and the row beneath blurs out and goes `inert`. Because the surface
is `z-40`, the menu overlays the scroller's sticky bands (`ActionBar` is `z-30`).

**⌘K toggles the launchpad**, with focus in its search field. `useCommandPalette`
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
fan out of the mark across the address field (`IntroStrip`), gather back into it,
the ring rolls and waves back into the U, and the address, Refresh and the active
rung's facts row are revealed. `App` owns the clock (`usePanelTopIntro`, fed by `useFirstRun`'s greeting
flag) and writes its phase as `data-intro` on the shell, which is how a
`PageHeader` facts row — inside the scroller, nowhere near the panel top — fades in
on the same beat (`.intro-reveal`).

- **The launchpad stays shut until it is done** — `useLaunchpad({ disabled })`
  blocks the mark (click and keyboard) and ⌘K.
- **A tap on the chrome or Escape finishes it**, and the tap does nothing else.
- **Home's greeting waits for it** (`HomeTab`'s `greetingHeld`): the two are one
  show under one flag, and "Replay the welcome" replays both.
- **Reduced motion, `[data-motion='off']` and no stylesheet skip it outright.**

The licence, and why the show is the panel's one decorative motion, is
[ADR-0012](adr/0012-the-concierge-greeting-is-the-one-decorative-motion.md); the
CSS is in [motion.md](./motion.md#the-first-run-intro).

## Sections

`TAB_DEFS` in `src/sidepanel/tabs.ts` is every section the panel has, and
**everything that enumerates sections reads it**: the launchpad's Go to (`TAB_DEFS`
minus Selection, which the Selection control opens), `migrateLegacyTabId`,
destination labels, tab persistence.

The Go to list is `LAUNCHPAD_SECTIONS` in `panelTop/launchpadModel.ts`, so the panel
and the user guide's frames read the same list.

## Sub-navigation is a view stack, not a router

The panel has no router. A tab shell instantiates **one `useViewStack`** and gets
`push`/`pop`/`popTo`/`reset`, `currentEntry`, `depth`, `isRoot` and a breadcrumb
`trail`.

- **One `PageHeader` stays mounted per tab** and swaps its contents as views are
  pushed and popped. A pushed view never renders its own header; it feeds the
  existing one through `onBack`, `breadcrumbs` and `identity`, which the header
  publishes to the address bar.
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
- **The container ref is passed into the hook**, not returned by it — React Compiler's
  `react-hooks/refs` rule treats an object carrying a ref as a ref and would reject
  every `nav.<field>` read during render.

## A band out of flow publishes its measured height

**Nothing hard-codes an offset around a band.** A band measures itself and publishes
its height as a custom property; whatever has to keep clear of it consumes that. One
owner per variable, every value measured.

| Band          | Position                                | Publishes                      | Consumes       |
| ------------- | --------------------------------------- | ------------------------------ | -------------- |
| panel top     | `relative z-40`, outside the scroller   | —                              | —              |
| `PageHeader`  | `sticky top-0 z-20`                     | `--header-h` on its `TabPanel` | —              |
| `ActionBar`   | `sticky top-[var(--header-h,0px)] z-30` | —                              | `--header-h`   |
| `ActivityBar` | `fixed bottom-0 z-50`                   | `--activity-h` on the root     | —              |
| scroll root   | `flex-1 overflow-y-auto`                | —                              | `--activity-h` |

Two variables, and they publish to different places for a reason. `--header-h` is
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
descriptor function living beside its entity (`groupIdentity`, `userIdentity`,
`ruleIdentity`). The header renders the descriptor's rows as label-over-value fact
cells — the id excluded — and status as a labelled `Status`/`Type` fact, not a badge;
its title is a visually hidden `<h1>`. The entity's name and id are in the address
bar. A rung with no entity gets a one-line blurb instead. There is never a second
identity card at the top of the body — it opens on its first real section.
`PageHeader` owns chrome only and never learns what a group or a user is, so adding an
entity kind is one new builder plus a unit test.

**A rung may hold one subject it did not navigate to.** The rule and group rungs
browse an entity and fetch nothing about people until asked; _Evaluate user_ /
_Check membership_ loads one user whole — the validated user plus their complete
group list — as a subject owned by that rung's identity and retracted the moment
it changes. The answer is a `DetailSection` under the strip, never a pushed rung:
the admin is still looking at the rule or the group (ADR-0010,
[action-bars.md](./action-bars.md)).
