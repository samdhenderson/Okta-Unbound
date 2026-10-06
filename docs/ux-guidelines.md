# UX & accessibility guidelines

## Modals (required semantics)

The single `Modal` (`components/shared/Modal.tsx`) is used by all overlay features.
Every modal must have:

- `role="dialog"` + `aria-modal="true"` on the panel, `aria-labelledby` pointing at
  the title.
- **Focus trap**: focus moves into the modal on open, cycles within it on Tab, and
  is **restored** to the trigger element on close.
- **Escape closes** the modal (in addition to overlay click and the X button).
- Autofocus a sensible first control (the primary action or first field).

The shared `Modal` provides all of these — `role="dialog"` + `aria-modal="true"`,
the Tab focus-trap, autofocus, focus restoration on close, and Escape-to-close — so
every consumer inherits them without re-implementing the semantics.

**Focus restores before the exit animation, not after it.** `Modal` holds the
panel in the DOM for one exit animation after `isOpen` flips false (so the close
reads as a transition rather than a cut), but focus returns to the trigger
element **the instant `isOpen` goes false** — keyed on `isOpen`, deliberately not
on the animation finishing. A keyboard user who presses Escape is never left in a
dead zone for the length of a close animation waiting for focus to catch up; the
animation is purely visual by that point; the panel itself goes `aria-hidden` +
`inert` for the same window, so nothing on it can be queried, tabbed to, or
clicked while it's on its way out. See `docs/motion.md` for the mount-hold
mechanics and why the hold uses a `1ms` (not `0s`) reduced-motion duration to
guarantee this still resolves for reduced-motion users.

The focus half lives in `components/shared/useFocusReturn.ts`, shared with the two in-flow
overlays below, so the rule cannot drift between them: focus returns to the opener when it was
inside the overlay or died with it, and is left alone when the reader has already moved it
elsewhere.

## In-flow overlays (`Popover`, `Menu`)

Non-modal: no trap, no `aria-modal`, no backdrop. They render below their row in the page flow, so
the panel's scroller never clips them. Focus moves in on open (the search field, the listbox, or
the first enabled menu item); **Escape**, a **pointer-down outside**, or **tabbing out** closes;
Escape and running an option return focus to the trigger. Disabled options stay visible with
their reason as the accessible description. Contracts: `docs/component-primitives.md`.

### Tabs (e.g. UserComparisonModal)

`role="tablist"`/`tab"`/`tabpanel"`, `aria-selected`, `aria-controls` wiring, roving
`tabIndex`, and arrow-key navigation between tabs.

## Pushed views (in-tab drill-in)

A drill-in built on `useViewStack` is **not** a dialog: it replaces the
list in the page flow rather than overlaying it. So it takes half of `Modal`'s focus
contract and deliberately drops the other half:

- **Move focus on push.** Focus goes to the first focusable element in the pushed
  view, or to its container — give that container `tabIndex={-1}` so it can receive
  focus when it has no focusable child.
- **Restore focus on pop**, to the element that triggered the push. This only works
  if that element is still in the document, which is one more reason to keep the list
  mounted rather than unmounting it.
- **No focus trap, and no `aria-modal`.** Nothing behind a pushed view is inert, so
  the tab bar and the activity bar must stay reachable by keyboard. Trapping focus
  here would strand a keyboard user in a region they can see past.
- **The address carries the way back.** `PageHeader` publishes the `trail`, and the
  panel top's `AddressBar` renders it: the section label and each ancestor crumb are
  controls that go back to their level, and the current entity is plain text with
  `aria-current="page"`. There is no separate back button to give a competing label.
- **The header describes the pushed entity; the body does not repeat it.** A detail
  rung passes `identity` / `identityKey` to `PageHeader` and opens its body on the
  first real section. Two headings carrying the same string is a redundant
  heading outline, and in a 360px panel the repeat costs a line directly under the
  title it repeats.

### Verifying the sticky stack

Sticky bands park below one another by publishing a measured height — the contract is
in [page-shell.md](./page-shell.md). **None of it is checkable in jsdom or in a
story**, since neither has a scroller, so it is a manual pass in the loaded
extension:

1. Drill into a group with a long member list and scroll. The header must collapse to
   one line and pin at the **top of the content region**, directly under the panel top,
   with the action strip flush beneath it — no overlap, no gap, no jump at the moment it
   pins. The scrollbar must start at the panel top's bottom edge, not at the top of the panel.
2. Pop and drill into a different entity: the region morphs height and crossfades; the
   title swaps immediately.
3. Switch tabs mid-scroll and back. `--header-h` is `TabPanel`-scoped, so a hidden tab
   must not move the visible tab's action strip.
4. Repeat at 360px, and with **Reduce motion** on — the swap should be instant and the
   pin should still work.

## Loading / empty / error states

Every async view handles all three explicitly — never a blank panel:

- **Loading**: `LoadingSpinner` by default. Reach for `Skeleton` instead when the
  loading content's shape is already known — a list row, a stat tile — so the
  placeholder previews the layout that's about to fill in; it's an added option,
  not a replacement. Keep `LoadingSpinner` for unknown-shape or unknown-duration
  work (a `Suspense` fallback that hasn't resolved a chunk yet) — that rule and
  the full spinner/skeleton split live in `docs/motion.md`.
- **Empty**: `EmptyState` with a clear message and (where useful) an action.
- **Error**: `AlertMessage` with `type="danger"` and an actionable message. Do not
  swallow errors silently or paper over an unresolved value with a fabricated
  placeholder — an audit entry whose actor could not be resolved records
  `performedBy: null` with `actorResolution: 'unavailable'` (see
  `AuditLogEntry` in `src/shared/types.ts`), never an invented string like
  `unknown@unknown.com`. `useActorNotice` surfaces this to the admin at the
  time as a `warning` `AlertMessage`, non-blocking — the write still goes
  through. An error state is never a candidate for `Skeleton`
  — it isn't "content arriving," so `LoadingSpinner` (or, once it's resolved to an
  error, `AlertMessage`) is always the right shape here.

### One skeleton per pane

**A pane renders one skeleton for its whole layout, then swaps once.** A pane is a
tab's content region on a detail rung — the thing a tab switches to, whose parent
owns the tab state. While it is waiting, it shows a single placeholder approximating
the settled layout and nothing else; when it resolves, it renders the real layout and
does not go back. There is no intermediate state where some tiles are real and others
are placeholders — a region that pops in field by field, shoving what the reader is
already looking at, is the defect this prevents. Approximation is the standard, not
pixel identity: a placeholder of the wrong _height_ is worth fixing, one of the wrong
shade is not.

**Only work genuinely in flight holds the skeleton.** For each read a pane depends
on, exactly one of four things is true, and only the first holds it:

| State                                    | Holds the skeleton? | What the settled pane shows                                         |
| ---------------------------------------- | ------------------- | ------------------------------------------------------------------- |
| **In flight** — a request is outstanding | **Yes**             | —                                                                   |
| **Gated idle** — waiting on a user act   | No                  | That tile's own idle affordance (the call to action that starts it) |
| **Failed**                               | No                  | That tile's own error state, routed to `AlertMessage`               |
| **Settled empty** — resolved, no rows    | No                  | That tile's own empty state, or its documented absence              |

Gated idle is a fourth state alongside loading/empty/error, and the three
non-holding rows share one property: no further work is running, so waiting cannot
change the answer. A skeleton is a promise that content is arriving — over a read
nobody started it is a lie, and over a read that already failed it is a hang. A pane
names the reads it waits on in an **explicit opt-in list**, never a scan, and the
predicate is `status === 'loading'`: `status !== 'done'` is banned, because it folds
idle and error in with in-flight and leaves a gated pane shimmering forever.

None of this fabricates a value the pane doesn't have: a tile with no answer still
renders nothing rather than a zero or a dash. This governs when the pane appears,
not what a tile is allowed to claim once it has.

**Exception: the group Overview pane fills tile by tile.** `GroupOverviewPane` is
the one pane that does not hold a pane-level skeleton. Its tiles are independent
verdicts, each derived from its own read (the member-source analysis, the
feeding-rule load, the app-assignment read, the roles read, the referencing-rule
read) and each a self-contained drill-in button that is complete the moment it
appears. Those reads resolve on unrelated timelines, and one of them can be idle
by design (an over-cap group, or no Okta tab connected) with no work running at
all, so a single pane skeleton would have to wait on the slowest read or, for the
idle tile, never release. Each tile therefore renders nothing until its own read
resolves, then appears whole. A tile is never shown half-filled, and none shows a
placeholder, a zero or a dash in the meantime. Every other pane follows the rule
above.

## Motion & reduced motion

Full token scale, primitives, and rationale live in `docs/motion.md`.
The contract that matters for every new interactive surface:

- Motion explains what just happened; it never decorates. If removing an
  animation wouldn't cost the user any information, it shouldn't be there.
- Respect `prefers-reduced-motion: reduce`. `tailwind.css` freezes animation and
  transition durations to `1ms` for it automatically — most components need do
  nothing. The exception is **imperative** motion a CSS override can't reach
  (`scrollIntoView({ behavior: 'smooth' })`): read
  `src/sidepanel/hooks/useReducedMotion.ts` and pass `'auto'` instead of
  `'smooth'` yourself.
- A small, explicit set of animations (a spinner's spin, a busy-indicator's
  pulse, a progress bar's width) are exempt from the reduced-motion freeze via
  `.motion-exempt` — they encode live state, not decoration. Don't add the class
  to anything that isn't communicating "this is still happening right now."

## Status colors → meaning

`success` (completed/healthy), `warning` (caution/attention), `danger`
(failure/destructive), `info` (neutral note). Use tokens, never raw hex.

### Activity bar

Scheduler state and operation progress live in one fixed bottom bar (`ActivityBar`
→ pure `ActivityBarView` + `useActivityBar`), not two overlapping ones.
Keep its layout **stable**: the status region, the metric slots, and the action
area stay mounted so values swap in place instead of reflowing the row. Cancel is a
single control that stops the operation and drains the queue.

## Keyboard & focus

- All interactive elements reachable and operable by keyboard (using shared
  components gives you this for free).
- Preserve the visible focus ring (`Button` already has
  `focus:outline-2 focus:outline-offset-2 focus:outline-primary`).
- Decorative SVG/dividers get `aria-hidden="true"`. The shared `Icon` does this
  for you — every glyph is hidden unless you pass `label`, which is reserved for
  the rare icon that _is_ the answer rather than decorating one. An icon-only
  control still takes its name from the control, never from the glyph (`D-041`).
- **A control that stands down with a reason stays focusable.** The native
  `disabled` attribute takes an element out of the tab order, so anything it
  carries — a `title`, an `aria-describedby` — is reachable by pointer hover and
  by nothing else. When the control's own label does not say why it is
  unavailable, render `aria-disabled` instead and wire the reason to it as an
  accessible description (shared `FilterPill`'s `unavailableReason` is the
  reference shape). `aria-disabled` does not block activation, so the component
  must suppress its own handler. Keep native `disabled` for a control that
  explains itself, like `Conflicts (0)`.

## Copy

Concise, action-oriented. Destructive actions name the consequence and use the
`danger` variant. Confirm irreversible bulk operations.
