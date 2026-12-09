# UX & accessibility guidelines

Unfamiliar word? See the [glossary](./README.md#glossary).

## Modals

The single `Modal` (`components/shared/Modal.tsx`) is used by every overlay (a layer drawn over the page), and every
consumer inherits these semantics without re-implementing them.

- `role="dialog"` and `aria-modal="true"` (ARIA attributes, which tell a screen reader what an element
  is) on the dialog box, with `aria-labelledby` pointing at the title.
- **Focus trap.** Focus moves into the modal on open (autofocus the primary action or first
  field), cycles within it on Tab, and is restored to the trigger on close. The opening
  focus is taken with `preventScroll`: the overlay is fixed over its host, so there is
  nothing to scroll to, and a host that scrolls (the guide) keeps its place.
- **Escape closes**, as do the overlay click and the X button, except for a guarded close.

**Focus restores before the exit animation, not after it.** Focus returns to the trigger
the instant `isOpen` goes false, and the dialog box is `aria-hidden` and `inert` (ignores clicks and focus) for the exit
hold ([motion.md](./motion.md)), so a keyboard user is never left in a dead zone.
`components/shared/useFocusReturn.ts`, shared with `Popover` and `Menu`, returns focus when
it was inside the overlay or died with it, and leaves it alone when the reader has moved
it.

**A guarded close.** A dialog whose closing discards something the reader cannot get back
(the one-time password Okta returns once) passes
`guardClose: { active, message, keepLabel, discardLabel }`. While `active`, the first
Escape, overlay click, × or guarded footer press (a `footer` written as a function
receives the guarded close) asks inside the dialog, with focus on the keep control so Enter
returns rather than discards. A second Escape or overlay click closes. Use it only for an
unrecoverable value, never for an ordinary cancel.

**Stopping a run** is asked in a `Modal`, never `window.confirm`: _Stop this run?_ with
**Keep running** and **Stop run**, and a sentence saying what stays written
(`components/activity/StopRunModal`).

## In-flow overlays (`Popover`, `Menu`)

These are non-modal: no trap, no `aria-modal`, no backdrop. They render below their row in
the page flow, so the panel's scroller (its one scrolling region) never clips them. Focus moves in on open;
**Escape**, a pointer-down outside, or tabbing out closes, and Escape and running an option
return focus to the trigger. `AnchoredPanel` follows the same close and focus rules for a panel that floats beside its opener. Disabled options stay visible, with their reason as the
accessible description. Contracts: [component-primitives.md](./component-primitives.md).
Tabs use the shared `Tabs` (`tablist`/`tab`/`tabpanel` roles, `aria-selected`,
`aria-controls`, roving `tabIndex` (only the selected tab takes Tab), arrow keys).

## Pushed views (in-tab drill-in)

A drill-in (opening an entity's detail inside the tab) built on `useViewStack` (drilling in pushes a view
and Back pops it, with no URL router) is not a dialog: it replaces the list in the page flow,
so it takes half of `Modal`'s focus contract and drops the other half.

- **Move focus on push**, to the first focusable element in the pushed view or to its
  container (give it `tabIndex={-1}`). **Restore focus on pop**, to the element that
  triggered the push, which is why the list stays mounted.
- **No focus trap and no `aria-modal`.** The panel top (the fixed area above the scroller) and the
  activity bar (the fixed bottom bar for running operations) must stay reachable by keyboard.
- **The path line (the panel top's row of breadcrumbs) carries the way back.** `PathLine` renders the published `trail`: each
  ancestor crumb is a control that goes back to its level, the section label opens the section
  switcher (whose current row's up-a-level glyph (↰) goes back to the root), and the current entity is plain text with
  `aria-current="page"` ([page-shell.md](./page-shell.md)).
- **Back names a place, never a level** (`Back to Engineering`), is omitted when there is
  nowhere to go back to, and has no keyboard shortcut
  ([page-shell.md](./page-shell.md#the-way-back)).
- **The header describes the pushed entity; the body does not repeat it.** Two headings
  with the same string make a redundant outline and cost a line at 360px.

### Verifying the sticky stack

Sticky bands (bars held in place while the page scrolls under them) park below one another by publishing a measured height
([page-shell.md](./page-shell.md)). Neither jsdom (the simulated browser unit tests run in) nor a story (a Storybook example of one
component) has a scroller, so check it
in the loaded extension, at 360px and with **Reduce motion** on too. Drill into a group with
a long member list and scroll: the header's summary collapses away and the header pins directly under the
panel top with the action strip (the row of verbs) flush beneath it, with no overlap, gap or jump. Pop and
drill into a different entity: the region morphs height and the title swaps immediately. At 320, 400 and
560px every word of the summary is whole: it wraps, never truncates (ADR-0035).
Switch tabs mid-scroll and back: a hidden tab must not move the visible tab's strip.

## Loading, empty and error states

Every async view handles all three, never a blank panel.

- **Loading:** `LoadingSpinner` by default. Use `Skeleton` (a gray placeholder shaped like the content) when the loading content's shape
  is known (a list row, a stat tile), and keep the spinner for unknown-shape or
  unknown-duration work such as a `Suspense` fallback ([motion.md](./motion.md)).
- **Empty:** `EmptyState` with a clear message and, where useful, an action.
- **Error:** `AlertMessage` with `message={{ text, type: 'danger' }}` and an actionable
  message. Never swallow an error or fill an unresolved value with a placeholder: an audit
  entry whose actor could not be resolved records `performedBy: null` with
  `actorResolution: 'unavailable'`, and `useActorNotice` says so as a non-blocking
  `warning`. An error state is never a `Skeleton`.

### A failed read has one anatomy

A failed read (a fetch from Okta that changes nothing) renders through `ReadFailureAlert` (`components/shared/ReadFailureAlert.tsx`)
in three parts.

1. **What failed**, naming the subject of the pane (a labelled part of a detail page): _The app assignments did not load._
2. **Why**, as the alert's second line, from a `ReadFailure` code (`shared/readFailure.ts`),
   never from `err.message`, which can carry Okta's own error text. The hook that owns the
   read derives the code once with `readFailureOf(err)`. The sentences are in
   `readFailureText.ts`.
3. **One action**, wired to the pane's own reload and offered only when
   `isRetryable(failure)` says a retry can change the answer. A verb (an action the panel offers) with no effect is
   omitted.

| Code              | Evidence                                                           | Retry |
| ----------------- | ------------------------------------------------------------------ | ----- |
| `rate-limited`    | 429 after the scheduler's (the request rate limiter's) own retries | yes   |
| `transport`       | `NO_HTTP_STATUS`                                                   | yes   |
| `server`          | 5xx                                                                | yes   |
| `refused`         | any other 4xx                                                      | no    |
| `not-found`       | 404                                                                | no    |
| `forbidden`       | 403                                                                | no    |
| `unreadable`      | zod (the response validator) / `OktaResponseShapeError`            | no    |
| `cancelled`       | `OperationCancelledError`                                          | yes   |
| `unreported`      | no status and no typed error reached here                          | yes   |
| `session-expired` | 401                                                                | none  |
| `no-tab`          | `NotConnectedError`                                                | none  |

The last two render no alert. A 401 shows the quiet line _Waits for sign-in._ and a missing
tab shows nothing in the pane, because both are one fact about the whole panel, which the
shell states once (`docs/scheduler.md`). A read that failed on the 401 reloads once when the
session returns: its hook calls `useReloadAfterSignIn` with its failure, its reload and its
`isActive`. A write (a request that changes something in Okta) that fails states the outcome Okta did not confirm (_Okta did not
confirm the removal._) with the same second line and a dismiss, and never its own Retry:
a write is re-run only from the verb that ran it.

### One skeleton per pane

A pane is a tab's content region on a detail rung (one entity's detail screen). It renders one skeleton approximating
its whole settled layout, then swaps once to the real layout and does not go back, so
nothing pops in field by field under the reader. A placeholder of the wrong height is
worth fixing; one of the wrong shade is not.

Only work genuinely in flight holds the skeleton. For each read a pane depends on, exactly
one of these is true.

| State                                    | Holds the skeleton? | What the settled pane shows                            |
| ---------------------------------------- | ------------------- | ------------------------------------------------------ |
| **In flight**, a request is outstanding  | **Yes**             | none                                                   |
| **Gated idle**, waiting on a user act    | No                  | That tile's own idle affordance (the call to action)   |
| **Failed**                               | No                  | That tile's own error state, routed to `AlertMessage`  |
| **Settled empty**, resolved with no rows | No                  | That tile's own empty state, or its documented absence |

In the three non-holding rows no further work is running, so waiting cannot change the
answer. A skeleton over a read nobody started is a lie, and over a read that already failed
it is a hang. A pane names the reads it waits on in an explicit opt-in list, never a scan,
and the predicate (the true-or-false test) is `status === 'loading'`; `status !== 'done'` is banned, because it
folds idle and error in with in-flight and leaves a gated pane shimmering forever. A tile
with no answer renders nothing, not a zero or a dash.

## History rows state their way back

Every row of the History tab (`AuditLogViewer`) ends in **Undo** or in _Not undoable ·
short reason_, on the row, never behind the chevron. The reason is a
`NotUndoableCode` from `useUndoAction`'s `undoability`, with its sentences in
`shared/reversibility.ts`. A verb pressed once over several groups is one run, entries
sharing a `runId`, shown as one row (`AuditLogRunRow`), and the store's cap counts runs, 50
of them ([ADR-0025](adr/0025-history-counts-runs.md)). The request log is its own
**Requests** view. A run row whose write kept its outcome also carries **Outcome**.

## Motion and reduced motion

Tokens and primitives are in [motion.md](./motion.md). Motion explains what just happened
and never decorates. `tailwind.css` freezes animation and transition durations to `1ms`
under `prefers-reduced-motion: reduce`, so most components need do nothing. For imperative
motion a CSS override cannot reach (`scrollIntoView({ behavior: 'smooth' })`), read
`src/sidepanel/hooks/useReducedMotion.ts` and pass `'auto'` yourself. Animations that
encode live state (a spinner, a busy pulse, a progress bar's width) are exempt through
`.motion-exempt`; add the class only to something that says "this is still happening."

## Status colors and the activity bar

Status colours are `success`, `warning`, `danger` and `info`, always as tokens, named values in `tailwind.css`
([design-system.md](./design-system.md)). Scheduler state and operation progress live in
one fixed bottom bar (`ActivityBar`, a pure `ActivityBarView` plus `useActivityBar`). Its
regions stay mounted so values swap in place instead of reflowing the row, and Cancel is a
single control that stops the operation and drains the queue.

## Keyboard and focus

- Every interactive element is reachable and operable by keyboard, which the shared
  components give you.
- Preserve the visible focus ring (`Button` has `focus:outline-2 focus:outline-offset-2
focus:outline-primary`).
- Decorative SVG and dividers get `aria-hidden="true"`. The shared `Icon` does this unless
  you pass `label`, which is for the rare icon that is the answer. An icon-only control
  takes its name from the control, never from the glyph.
- **A control that stands down with a reason stays focusable.** Native `disabled` removes
  an element from the tab order, so a `title` or `aria-describedby` on it is reachable by
  hover and nothing else. When the control's own label does not say why it is unavailable,
  render `aria-disabled` and wire the reason as an accessible description (`FilterPill`'s
  `unavailableReason` is the reference). `aria-disabled` does not block activation, so the
  component must suppress its own handler. Keep native `disabled` for a control that
  explains itself, like `Conflicts (0)`.

## Copy

Concise and action-oriented. Destructive actions name the consequence and use the `danger`
variant. Confirm irreversible bulk operations.
