# Motion

The side panel's motion scale — durations, easings, and the animation primitives
built from them — lives once in
[`src/sidepanel/tailwind.css`](../src/sidepanel/tailwind.css), inside a dedicated
`@theme static { … }` block. `static` is required: `--dur-*` sits in no Tailwind
theme namespace and generates no utilities on its own, so it would otherwise be
tree-shaken out of a production build.

Two pieces of choreography have outgrown this file and live in
[motion-recipes.md](./motion-recipes.md): the scroll-driven dock timeline that merges
a pinned `ActionBar` into the `PageHeader`, and the sticky-stack rules around it.

## Hard rule: no raw `ms` or `cubic-bezier()`

**Never write a literal duration or easing curve outside `tailwind.css`.** This is
the motion sibling of the "no raw hex" color rule
([design-system.md](./design-system.md)): if a duration or curve you need doesn't
exist, add a token — don't inline `150ms` or `cubic-bezier(...)` at the call site.

Consume a token two ways:

- **Primary** — inside a `--animate-*` shorthand, or as plain `var(--dur-move)`
  inside an `@layer components` rule in `tailwind.css` itself.
- **Secondary** — the Tailwind v4 arbitrary-value shorthand
  `duration-(--dur-instant)` (equivalent to `duration-[var(--dur-instant)]`) for a
  one-off utility site, e.g. `transition-colors duration-(--dur-instant)`.

**There are no outstanding violations.** `src/` contains no raw `ms` literal and no
`cubic-bezier()` outside `tailwind.css`, so a raw literal in a diff is a regression,
not legacy debt.

## Durations

| Token           | Value | Use for                                                      |
| --------------- | ----- | ------------------------------------------------------------ |
| `--dur-press`   | 60ms  | the depress on a pointer-down — below perception, on purpose |
| `--dur-instant` | 80ms  | colour / opacity / focus rings / border shifts               |
| `--dur-quick`   | 140ms | small transforms — chevrons, pills, modal exit               |
| `--dur-move`    | 220ms | things arriving or leaving — rows, modal enter, popovers     |
| `--dur-travel`  | 320ms | panel-crossing — drawer, view push/pop                       |
| `--dur-tell`    | 500ms | deliberately noticeable — count-up, success flash, progress  |

Five more durations sit outside the arrival scale, each for a stated reason:

| Token                  | Value | What it is                                                                            |
| ---------------------- | ----- | ------------------------------------------------------------------------------------- |
| `--stagger-word`       | 40ms  | the step between risen words                                                          |
| `--stagger-menu-lead`  | 90ms  | the launchpad surface's head start over its column's first block                      |
| `--stagger-menu`       | 38ms  | the step between the launchpad column's blocks                                        |
| `--stagger-intro-lead` | 120ms | the first-run intro strip's head start over its first glyph                           |
| `--stagger-reveal`     | 90ms  | the step between the intro's revealed bands — Okta context, path line, Refresh, facts |

A stagger is a **step**, not a duration: the call site sets `--i` on each item and
the delay is `--i × step`. Every staggered class zeroes its delay under reduced
motion, because the blanket rule shortens durations but leaves a delay standing.
The same holds for a `transition-delay`: `.basket-strip` (the selection count's
per-kind strip) zeroes its chips' pop-in stagger and gather hold in both blocks.

## Easings

| Token             | Curve                            | Use for                                               |
| ----------------- | -------------------------------- | ----------------------------------------------------- |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)`     | the workhorse                                         |
| `--ease-entrance` | `cubic-bezier(0, 0, 0, 1)`       | arriving                                              |
| `--ease-exit`     | `cubic-bezier(0.3, 0, 1, 1)`     | leaving — always one step faster than entrance        |
| `--ease-affirm`   | `cubic-bezier(0.2, 1.3, 0.4, 1)` | **confirmation only** — the one curve that overshoots |
| `--ease-press`    | `cubic-bezier(0.2, 0, 0.1, 1)`   | the depress — front-loaded, no overshoot              |

### Springs

Three duration–easing pairs are springs, sampled into a CSS `linear()` list, because
the launchpad's spine has to feel thrown rather than tweened. Each pair is used
together and only on the launchpad:

| Pair                                       | Spring (response / bounce) | Duration | Use for                                     |
| ------------------------------------------ | -------------------------- | -------- | ------------------------------------------- |
| `--dur-spine-open` / `--ease-spine-open`   | 0.46 / 0.16                | 680ms    | the Menu button growing down into the spine |
| `--dur-spine-close` / `--ease-spine-close` | 0.26 / 0                   | 430ms    | the spine folding back into the button      |
| `--dur-spine-reach` / `--ease-spine-reach` | 0.32 / 0.08                | 390ms    | the surface reaching left out of the button |

The duration is where the sampled curve settles inside 0.1% of rest, so a pair is
the whole spring: never put a spine easing on another duration. Only the opening
spring overshoots, and only by under 1%; the close is critically damped.

## Arrival and response

**Arrival** is things entering and leaving. **Response** is the other half: what the
interface does the instant you touch something, before any work has finished.

| Behaviour           | How                                                 | Where                                        |
| ------------------- | --------------------------------------------------- | -------------------------------------------- |
| Press               | `.press` / `.press-subtle`                          | every clickable surface                      |
| Optimistic commit   | `animate-affirm-flash` via `ListRow`'s `flash` prop | a row that changed on click, not on response |
| Values that changed | `useCountUp` + a `--dur-tell` tint                  | a refreshed count                            |
| Coordinated cascade | `useStaggerReveal`                                  | a list or card stack arriving                |

`.press` scales to `--press-scale` (0.955, or 0.995 via `.press-subtle` on wide targets)
over `--dur-press`/`--ease-press`, and releases over `--dur-quick`/`--ease-affirm`. That
asymmetry is the effect: instant down, eased back up.

Press also carries a **colour** step — an `active:` background one stop darker than
hover. That half is Odyssey's own specification (`hover → PalettePrimaryDark`,
`active → PalettePrimaryDarker`); the scale is our addition on top. Keep both: under
reduced motion the transform collapses and the colour step is the only press feedback
left.

Response motion may be expressive **precisely because the user's own input caused
it** — it cannot surprise them and cannot fire while they are reading. A change that
animates without the user having done something is not part of this layer and does
not get to borrow its permission.

## Four rules

1. **Motion explains causality, never decorates.** If an animation isn't telling
   the user something happened, it shouldn't exist. There is exactly one named
   exception — the first-run show (the panel top's intro), once, skippable
   ([ADR-0012](adr/0012-the-concierge-greeting-is-the-one-decorative-motion.md)).
2. **Distance sets duration, not importance.** A small chevron rotation is quick
   regardless of how much you care about it; a panel crossing the whole width of
   the side panel takes longer because it travels further, not because it matters
   more.
3. **Exits are faster than entrances.** `--ease-exit` is one step quicker than
   `--ease-entrance` at the same distance — leaving should feel brisker than
   arriving.
4. **Layout never jumps to make room.** Animate `grid-template-rows: 0fr → 1fr`
   (the `.disclose` pattern below), never toggle `display` to reveal or hide
   content — a `display` toggle can't be transitioned and the layout snaps.

## The nine primitives

Each is an `--animate-*` shorthand in the `@theme static` block pairing a
`@keyframes` rule with a duration and an easing token. Apply the Tailwind class
directly — never write the `animation:` property by hand.

| Primitive    | Class                  | Duration / easing                  | Use for                                                                  |
| ------------ | ---------------------- | ---------------------------------- | ------------------------------------------------------------------------ |
| Rise in      | `animate-rise-in`      | `--dur-move` / `--ease-entrance`   | content arriving in place — filter panels, search results, list sections |
| Collapse out | `animate-collapse-out` | `--dur-quick` / `--ease-exit`      | content leaving in place                                                 |
| Affirm flash | `animate-affirm-flash` | `--dur-tell` / `--ease-standard`   | one-shot success confirmation on a row (background/border fade)          |
| Overlay in   | `animate-overlay-in`   | `--dur-move` / `--ease-entrance`   | `Modal`'s backdrop opening                                               |
| Overlay out  | `animate-overlay-out`  | `--dur-quick` / `--ease-exit`      | `Modal`'s backdrop closing                                               |
| Panel in     | `animate-panel-in`     | `--dur-move` / `--ease-entrance`   | `Modal`'s dialog panel opening                                           |
| Panel out    | `animate-panel-out`    | `--dur-quick` / `--ease-exit`      | `Modal`'s dialog panel closing                                           |
| Push in      | `animate-push-in`      | `--dur-travel` / `--ease-standard` | a pushed view (`useViewStack`) arriving from the right                   |
| Pop in       | `animate-pop-in`       | `--dur-travel` / `--ease-standard` | a popped view arriving from the left                                     |

**Push in and pop in fill `backwards`; everything else in the table fills `both`.**
That is a paint-order fix, not a motion choice — a forwards fill on a rung wrapper
keeps its element a stacking context and traps the sticky bands inside it. The full
account, and how to check a new rung-level animation for the same trap, is in
[motion-recipes.md](./motion-recipes.md#the-sticky-stack).

### Home's primitive

`animate-pop` is defined and has no production consumer: a search of `src/`, leaving out
tests and stories, finds the definition in `tailwind.css` and one comment in `useFly.ts`.
(Home's greeting and its orb were retired on 2026-11-28 with
their `assemble` and `orb-*` primitives, `--dur-presence`, `--stagger-char` and
`--stagger-card`; the Ask card was retired on 2026-12-02 with its word rise,
draw, unfurl, caret, scan and grow-from primitives. Spine, Home's task list,
moves only by the shared colour transition.) It fills `backwards`: it ends at
the element's resting values, so a forwards fill would only buy the
stacking-context trap.

| Primitive | Class         | Duration / easing              | Use for                                        |
| --------- | ------------- | ------------------------------ | ---------------------------------------------- |
| Pop       | `animate-pop` | `--dur-tell` / `--ease-affirm` | an avatar or badge landing — confirmation only |

### The launchpad

The Menu button and the launchpad are one shape (`panelTop/LaunchpadSpine`,
`panelTop/Launchpad`). Opening, the button grows down into the spine, the surface
reaches left out of it and drops, and the column's blocks cascade in; closing runs
it all back into the button.

| Motion       | How                                                                   | Duration / easing                                                      | Use for                                                                     |
| ------------ | --------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Spine grow   | `.launchpad-spine[data-open]` `height` transition                     | `--dur-spine-open` / `--ease-spine-open`                               | the button growing into the section list                                    |
| Spine fold   | `.launchpad-spine` `height` transition                                | `--dur-spine-close` / `--ease-spine-close`                             | the list folding back into the button                                       |
| Section pop  | `data-pop="in"\|"out"` on each `.spine-item`, set by `useSpineReveal` | `--dur-travel` / `--ease-affirm` in, `--dur-quick` / `--ease-exit` out | glyph scales and rises in, label a beat behind, stroke draws (`--dur-tell`) |
| Puck         | `.spine-puck` `transform` transition on `--puck-i`                    | `--dur-move` / `--ease-affirm`                                         | response — follows the pointer or focus                                     |
| Surface      | `spine-surface-reach` then `spine-surface-drop` (`clip-path`)         | `--dur-spine-reach` / `--ease-spine-reach`, then `--dur-spine-open`    | the surface growing out of the button, left then down                       |
| Fold away    | `spine-surface-retract` then `spine-surface-lift`                     | `--dur-move` / `--ease-exit`, then `--dur-spine-close`                 | closing: the reverse                                                        |
| Menu cascade | `.menu-cascade` + `--i`                                               | `--dur-travel` / `--ease-entrance`                                     | the column's blocks, 8px, `lead + --i × --stagger-menu`                     |
| Drop out     | `drop-out` on `[data-state=closing] .menu-cascade`                    | `--dur-quick` / `--ease-exit`                                          | closing: the blocks fade out with no stagger                                |
| Dim          | `animate-overlay-in` / `-out` on `.launchpad-dim`                     | the overlay tokens                                                     | the page behind dims while the menu is open                                 |

**The pops follow the edge, not a clock.** `useSpineReveal` reads the spine's
animated height each frame and sets a section's `data-pop` once the growing edge
has passed its slot (or, closing, once the shrinking edge reaches it, lowest
first). It writes the attribute on the DOM rather than through state, so a frame
costs no render. The loop runs only while the spine is moving, inside a budget
read from the open or close duration through `theme/motion`, and the closed
spine clears every `data-pop` on the height's `transitionend`. Reduced motion,
`[data-motion='off']` and a missing stylesheet snap every section to its end
state with no loop.

The stroke draw needs `pathLength="1"` on every glyph stroke, which the spine sets
on its own glyphs rather than on the shared `Icon`.

`useExitPresence` (beside `Launchpad`) keeps the surface mounted with
`data-state="closing"` and `inert` until **`spine-surface-lift`** ends on the
surface — any other `animationend` bubbling up (a block's `drop-out`, the
sideways retract) does not release it — with a fallback timer of
`--dur-spine-close` plus `--dur-instant` read through `theme/motion`. Each open
bumps a generation the surface is keyed on, so the entrance replays on every
open, even one that interrupts a close.

**Reduced motion crossfades.** Under `prefers-reduced-motion` the surface, the dim
and the open spine's items fade (`launchpad-fade`) instead of growing, and the
spine's height jumps. This is the one place the blanket 1ms rule is overridden
with an `!important` animation rather than left to shorten one: the menu still
needs to say it arrived. `[data-motion='off']` (Storybook) snaps instead, so
stories stay deterministic. Every launchpad stagger and the label's lag are
zeroed in both blocks.

### The first-run intro

The first-run show — since Home's greeting was retired, all of it
([ADR-0012](adr/0012-the-concierge-greeting-is-the-one-decorative-motion.md)).
[`usePanelTopIntro`](../src/sidepanel/components/panelTop/usePanelTopIntro.ts)
runs only the phase clock — `pre → spread → gather → absorb → reveal → done`
on `INTRO_SCHEDULE`, named timer offsets like `TRAFFIC_HOLD_MS` — and writes
the phase as `data-intro` on the panel top and the shell. Everything that moves
is CSS keyed on that attribute:

| Class               | Phase it moves in                                                        | Duration / easing                                                |
| ------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `.intro-strip`      | width 0 → 100% at `spread`, back at `gather`; fades at `absorb`          | `--dur-travel` (width), `--dur-quick` (fade) / `--ease-standard` |
| `.intro-strip-icon` | pops in at `spread`, `lead + --i × --stagger-word`; held at `gather`     | `--dur-move` / `--ease-standard`                                 |
| `.intro-reveal`     | hidden until `reveal`, then fades and rises in, `--i × --stagger-reveal` | `--dur-move` / `--ease-standard`                                 |

Only the `reveal` phase carries a transition on `.intro-reveal`: the hidden and
resting states snap, so an intro that does not play, or is skipped, shows the
chrome at once. Both stagger delays are zeroed in the two reduced-motion
blocks. The hook's no-motion paths — reduced motion, `[data-motion='off']`, no
stylesheet — land on `done` in the same render; Escape or a tap on the chrome
finishes it. The show is recorded as played (`useFirstRun`) once the intro is at
`done` — played through, skipped, or at rest from the start under reduced motion.

One piece of JavaScript drives motion the CSS cannot, and it reads its timing
from the scale through [`sidepanel/theme/motion`](../src/sidepanel/theme/motion.ts)
rather than writing it down (the greeting's character clock, `useTypewriter`, was
retired with the greeting):

- **[`useFly`](../src/sidepanel/hooks/useFly.ts)** — a Web Animations API flight
  of a cloned, `aria-hidden` ghost portalled to `body`, so no transform ever lands
  between sticky bands. It is skipped, and the destination simply pops, under
  reduced motion or when either end is out of view. Only its own test imports it
  today; no component calls it.

Two related, non-`animate-*` primitives in `@layer components`:

- **`.disclose`** — the layout-never-jumps pattern (rule 4): a wrapper transitioning
  `grid-template-rows` between `1fr` and `0fr` (`data-open="false"`) over
  `--dur-move`/`--ease-standard`, with `overflow: hidden; min-height: 0` on its single
  child so a `0fr` row can clip to zero height. `CollapsibleSection` is the reference
  consumer — its body stays mounted and `inert` while collapsed rather than
  unmounting, so collapsing never resets state.
- **`.rise-in-stagger`** — a wrapper applying the rise-in keyframes to each direct child.
  A wrapper class rather than a per-row index prop, so the memoised, hand-comparator
  row components stay untouched. `Skeleton`'s repeated placeholder blocks use it.
  It fills **`backwards`**, unlike `animate-rise-in`: a child that stayed a stacking
  context after arriving would trap any overlay it holds under the children after
  it — a picker on Home painted under Pinned until this changed.

  Pair it with [`useStaggerReveal`](../src/sidepanel/hooks/useStaggerReveal.ts) on any
  real list: the bare CSS delays only the first eight children, so a tall viewport
  cascades eight rows, pops the rest together, and finishes the below-fold entrances
  off-screen. The hook holds each row until it scrolls into view, then cascades the
  arriving batch.

  **Attach the hook's returned ref callback — it does not take a `RefObject`**, and
  that is load-bearing. Every list renders its stagger container conditionally, so the
  container is absent from the commit on which the consumer mounts; an effect keyed on
  a `RefObject` reads `null` once and never re-runs, because the ref's identity never
  changes. Keying on the _element_ makes its arrival the trigger and its departure one
  too, so a list that swaps to a skeleton and back re-arms.

  **Budget the total, never the row count.** The step is the preferred one when a
  batch can afford it and compressed when it can't, so the whole cascade lands within
  `--dur-travel` whatever the viewport height. A fixed cap ("stagger the first N") is
  a guess about how many rows fit on screen.

  The hook sets `data-stagger-reveal="on"` — the attribute the CSS hold keys on —
  only _after_ its `IntersectionObserver` exists, so a missing API, a disabled hook,
  or reduced motion falls back to the plain on-mount stagger and no path leaves a row
  invisible. That `:nth-child` fallback is also correct for the hookless
  consumer, `Skeleton`'s repeats, inside the eight-child cap.

A tenth keyframe, `skeleton-sweep` (`.skeleton`, 1.4s linear infinite), drives the
shimmer surface behind loading placeholders — categorically different from the
nine above (a continuous loop, not a one-shot transition), so it isn't counted
among them.

The user guide has the one **clock-driven** piece in the codebase: the overture's
title card ([`src/guide/show/KeysTitle.tsx`](../src/guide/show/KeysTitle.tsx)), a
rolling logo sampled every frame. It does not break the rule above. Its clock's
unit is `--dur-tell`, read from computed style, and its scene lengths are whole
multiples of one, so it is timed by this scale like everything else. Its four
roll easing curves are **not** the `--ease-*` tokens:
they are numeric analogues named for the role each stands in for, the same
licence `useCountUp`'s `easeOut` takes, and the reason is that a roll has to read
as one physical object, which needs curves that pair. The frame loop runs only
while the card is in view, and every no-motion path lands on the settled U at
once. Between the roll and the U it plays the Unbound mark's own U↔ring tween
(below), imported rather than restated, at two tells per second of the mark's own timing. See [guide.md](./guide.md#the-title-card).

The Unbound mark's **U↔ring tween** is the panel's one **scripted** move. It is
neither a CSS transition nor a spring: the keys follow a fixed per-key schedule —
ring → U one clockwise wave (25ms between keys, 750ms each, back-out with a slight
overshoot, about 1.18s); U → ring the lead group first (right arm and first arc key,
30ms apart, 420ms each), the rest together from 150ms for 500ms (smoothstep, about
0.65s). Positions blend in polar coordinates around the centre so no gap opens
mid-move, and each key's shape morphs from the angled Okta key to the squared one as
it arrives. The timings are named constants in
[`unboundGeometry`](../src/sidepanel/components/shared/unboundGeometry.ts)
(`TWEEN_TIMING`, `TWEEN_DURATION`, `BACK_OUT_C1`), numbers of their own, the
same licence the guide's title card takes — and not `--dur-*`/`--ease-*`, because a
key wave has to read as one object. Ring-to-ring moves (roll, ripple, dot, bloom)
stay on the engine's springs; a wheel released into the U first coasts forward to
the next slot. Under reduced motion, `data-motion="off"` or below 24px the mark
snaps to the still form of its shape, and the loop idles at rest.

`.dock-band` is the panel's only **progress-driven** animation — it advances with
scroll position rather than a clock, so no duration token applies to it and the
reduced-motion block below cannot reach it. It has its own page,
[motion-recipes.md](./motion-recipes.md).

### The list row's selection mark and the action strip's row swap

Two recipes in `@layer components`, both transitions rather than keyframes:

| Class          | What moves                                                               | Duration / easing                                                                          |
| -------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `.select-mark` | a row's selection column, `grid-template-columns` 0fr ↔ 1fr and opacity  | in `--dur-move` (`--ease-standard` / `--ease-entrance`); out `--dur-quick` / `--ease-exit` |
| `.bar-swap`    | an `ActionBar`'s page row and selection bar crossfading in one grid cell | in `--dur-move` / `--ease-entrance`; out `--dur-quick` / `--ease-exit`                     |

#### The action strip's row swap

`.bar-swap` stacks `.bar-layer-page` and `.bar-layer-selection` in `grid-area: 1 / 1`, so
the cell is always the taller of the two and nothing below moves. The leaving layer
(`data-off="true"`) slides 6px away — the page row up, the selection bar back down — and
fades a step faster than the arriving one rises in. Its `visibility` is held for the
exit (`visibility 0s linear var(--dur-quick)`) so it stays painted while it fades, then
drops out of hit-testing; the component also holds it `inert`. That hold is a
`transition-delay`, which the blanket rule below leaves standing, so both reduced-motion
blocks zero it for `.bar-swap > .bar-layer`.

## Reduced motion

A blanket rule in `@layer components`, with an opt-in exemption:

```css
@media (prefers-reduced-motion: reduce) {
  *:not(.motion-exempt, .motion-exempt *),
  *::before,
  *::after {
    animation-duration: 1ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 1ms !important;
    scroll-behavior: auto !important;
  }
}
```

- **`1ms`, not `0s`.** A `0s` transition fires no `transitionend`, which would strand
  `Modal`'s exit mount-hold on its `EXIT_MS` timeout fallback for every
  reduced-motion user instead of releasing on the (never-fired) event.
- **Exempt by marker class (`.motion-exempt`), not a hardcoded selector list** — a
  list goes stale the moment someone adds a spinner; a class travels with the
  element. Four call sites carry it, each encoding **live state**, not decoration:
  `LoadingSpinner`'s spin, the activity bar's busy pulse dot and progress-bar `width`
  transition (both in `activity/barParts.tsx`), and the `width` transition of
  `apps/profiles/ScanProgress`'s fill.
- **`revert` is deliberately not used** inside the `!important` block — it reverts to
  the UA default (`0s`), defeating the exemption for anything relying on it.
- **The block does not reach scroll-driven animations.** Duration is not what
  drives them, so `.dock-band::before` and the docked verbs' travel get their own
  `animation-name: none` override in both blocks — see
  [motion-recipes.md](./motion-recipes.md#four-things-to-know-before-adding-another-one).
- **The block leaves `animation-delay` alone**, so a staggered cascade would still
  wait out its steps before popping in. `.menu-cascade` and the launchpad's tiles zero
  their own delay in both blocks, as do `.basket-strip`'s chips (a `transition-delay`); `.rise-in-stagger`'s eight-step cap keeps its worst case
  short enough that it does not.
- **The block is duplicated verbatim under `[data-motion='off'] *…`**, not combined
  with the media query: CSS cannot `OR` a media feature with an attribute selector in
  one rule, and routing both through a shared `var()` would zero every duration by
  default rather than under one of the two triggers. Storybook sets
  `data-motion="off"` on every story
  ([component-explorer.md](./component-explorer.md)),
  which exercises the second block on every CI run.
- **`scroll-behavior: auto !important` cannot suppress a JS
  `scrollIntoView({ behavior: 'smooth' })` call** — the JS option always wins.
  Components that scroll programmatically (`useScrollPreservation`)
  read [`useReducedMotion`](../src/sidepanel/hooks/useReducedMotion.ts) and pass
  `'auto'` themselves. That hook is a `matchMedia` + `change` listener, guarded on
  `matchMedia`'s existence. There is no `matchMedia` stub in
  `src/test/setup.ts`, so jsdom always reports `matches: false` and every existing
  test runs the motion-on path.

## Skeleton vs spinner

`Skeleton` ([`components/shared/Skeleton.tsx`](../src/sidepanel/components/shared/Skeleton.tsx))
is an **added option**, not a replacement for `LoadingSpinner`:

- **Use `Skeleton`** for content whose shape is known before it arrives — a list row,
  a stat tile. Its `row` / `card` / `text` variants preview the layout about to fill
  in, staggered via `.rise-in-stagger`.
- **Keep `LoadingSpinner`** where the shape or duration of the work is unknown:
  `TabPanel`'s per-tab `Suspense` fallback (an unmounted lazy chunk has no shape to
  preview), and **every error path** (an error is not a "content is arriving" state).
  Both are deliberate, not legacy debt to migrate away.

**"Variable-height" is usually a claim about the expanded row, not the loading one.**
A rule card loads **collapsed**, and a collapsed row is a fixed-height header; the
variable height arrives only when a user expands one, which cannot happen before the
list exists. Check which state the row is in while loading before reaching for a
spinner on this basis.

**Match `size` to the row's own padding**, or the placeholder is the wrong height and
the layout still jumps — the thing the skeleton exists to prevent. `lg` for
`AppListItem` / `RuleCard` / `PolicyCard` / `StatCard`, `md` for `MemberRow`, `sm` for
the compact `GroupListItem`.

**Match the element count, not just the size.** `row` draws four elements — a title, a
two-badge strip, a meta line and a trailing block — so it is the wrong shape for a list
of **single-line** rows however small you set `size`: several times too tall, and the
list lurches upward when the real rows arrive. A skeleton that mispredicts the layout
has spent the spinner's honesty and bought a jump. Single-line lists
(`PolicyRulesList`, `GroupRulesSection`'s `RuleRelationList`) want a single-line
placeholder, never a shrunken `row`.

Both are accessible the same way: one hidden `role="status"` node carries the
announced label, and the visual placeholder(s)/spin glyph are `aria-hidden`.

## Related

- [motion-recipes.md](./motion-recipes.md) — the scroll-driven dock timeline and the
  sticky-stack rules.
- [design-system.md](./design-system.md#motion) — tokens as part of the wider
  design system.
- [surfaces.md](./surfaces.md) — the card, elevation and list-row chrome the motion
  primitives are applied to.
- [ux-guidelines.md](./ux-guidelines.md) — the reduced-motion contract and
  `Modal`'s focus-restore-before-exit rule from a UX/a11y angle.
- [component-explorer.md](./component-explorer.md) — writing stories, which run with
  motion off by default.
