# Motion

The side panel's motion scale (durations, easings and animation primitives) lives once in [`src/sidepanel/tailwind.css`](../src/sidepanel/tailwind.css),
in a `@theme static { … }` block. `static` is required: `--dur-*` sits in no Tailwind
theme namespace, so a production build would tree-shake it (drop it as unused).

Unfamiliar word? See the [glossary](./README.md#glossary).

## Hard rule: no raw `ms` or `cubic-bezier()`

**Never write a literal duration or easing curve outside `tailwind.css`.** If the one
you need does not exist, add a token (a named value in `tailwind.css`). This is the motion sibling of the "no raw hex" rule
([design-system.md](./design-system.md)).

Consume a token inside a `--animate-*` shorthand, as `var(--dur-move)` inside an
`@layer components` rule in `tailwind.css`, or with `duration-(--dur-instant)`.

## Durations

| Token           | Value | Use for                                                    |
| --------------- | ----- | ---------------------------------------------------------- |
| `--dur-press`   | 60ms  | the depress on a pointer-down, below perception on purpose |
| `--dur-instant` | 80ms  | colour / opacity / focus rings / border shifts             |
| `--dur-quick`   | 140ms | small transforms: chevrons, pills, modal exit              |
| `--dur-move`    | 220ms | things arriving or leaving: rows, modal enter, popovers    |
| `--dur-travel`  | 320ms | panel-crossing: drawer, view push/pop                      |
| `--dur-tell`    | 500ms | deliberately noticeable: count-up, success flash, progress |

Durations outside the arrival scale:

| Token                  | Value | What it is                                                                                             |
| ---------------------- | ----- | ------------------------------------------------------------------------------------------------------ |
| `--stagger-word`       | 40ms  | the step between risen words                                                                           |
| `--stagger-menu-lead`  | 90ms  | the launchpad (the Menu button's menu) surface's head start on the column                              |
| `--stagger-menu`       | 38ms  | the step between the column's blocks                                                                   |
| `--stagger-intro-lead` | 120ms | the intro strip's (the first-run intro) head start on its first glyph                                  |
| `--stagger-reveal`     | 90ms  | the step between revealed bands                                                                        |
| `--dur-hover-intent`   | 400ms | how long a pointer rests before `Tooltip` opens ([component-primitives.md](./component-primitives.md)) |

A stagger is a step: the call site sets `--i` on each item and the delay is `--i × step`.
The blanket reduced-motion rule leaves a delay standing, so every staggered class (and every
`transition-delay` hold, such as `.basket-strip`'s) zeroes its own delay under reduced
motion.

## Easings

| Token             | Curve                            | Use for                                              |
| ----------------- | -------------------------------- | ---------------------------------------------------- |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)`     | the workhorse                                        |
| `--ease-entrance` | `cubic-bezier(0, 0, 0, 1)`       | arriving                                             |
| `--ease-exit`     | `cubic-bezier(0.3, 0, 1, 1)`     | leaving, always one step faster than entrance        |
| `--ease-affirm`   | `cubic-bezier(0.2, 1.3, 0.4, 1)` | **confirmation only**, the one curve that overshoots |
| `--ease-press`    | `cubic-bezier(0.2, 0, 0.1, 1)`   | the depress: front-loaded, no overshoot              |

The launchpad's spine (the Menu button grown down into every section) is thrown rather than tweened: three duration/easing pairs are
springs sampled into a CSS `linear()` list, and the duration is where the curve settles
within 0.1% of rest. Use each pair together and only on the launchpad.

| Pair                                       | Spring (response / bounce) | Duration | Use for                                     |
| ------------------------------------------ | -------------------------- | -------- | ------------------------------------------- |
| `--dur-spine-open` / `--ease-spine-open`   | 0.46 / 0.16                | 680ms    | the Menu button growing down into the spine |
| `--dur-spine-close` / `--ease-spine-close` | 0.26 / 0                   | 430ms    | the spine folding back into the button      |
| `--dur-spine-reach` / `--ease-spine-reach` | 0.32 / 0.08                | 390ms    | the surface reaching left out of the button |

## Arrival and response

Arrival is things entering and leaving. Response is what the interface does the
instant you touch something, and it may be expressive because the user caused it.

- **Press:** `.press` / `.press-subtle` on every clickable surface. `.press` scales to
  `--press-scale` (0.955, or 0.995 with `.press-subtle` on wide targets) over
  `--dur-press` / `--ease-press` and releases over `--dur-quick` / `--ease-affirm`. It
  also carries an `active:` background one stop darker than hover. Keep both: under reduced
  motion the colour step is the only feedback left.
- **Optimistic commit:** `animate-affirm-flash` through `ListRow`'s `flash` prop, for a change shown as done
  before Okta confirms it.
- **Changed values:** `useCountUp` plus a `--dur-tell` tint on a refreshed count.
- **Cascades:** `useStaggerReveal` for a list arriving.

## Four rules

1. **Motion explains causality and does not decorate.** The one exception is the
   first-run show ([ADR-0012](adr/0012-the-concierge-greeting-is-the-one-decorative-motion.md)).
2. **Distance sets duration.** A chevron is quick; a panel crossing the whole width takes
   longer.
3. **Exits are faster than entrances.**
4. **Layout never jumps to make room.** Animate `grid-template-rows: 0fr → 1fr`
   (`.disclose`, below).

## The primitives

Each is an `--animate-*` shorthand in the `@theme static` block. Apply the Tailwind class;
never write the `animation:` property by hand.

| Primitive    | Class                  | Duration / easing                  | Use for                                                          |
| ------------ | ---------------------- | ---------------------------------- | ---------------------------------------------------------------- |
| Rise in      | `animate-rise-in`      | `--dur-move` / `--ease-entrance`   | content arriving in place: filter panels, results, list sections |
| Collapse out | `animate-collapse-out` | `--dur-quick` / `--ease-exit`      | content leaving in place                                         |
| Affirm flash | `animate-affirm-flash` | `--dur-tell` / `--ease-standard`   | one-shot success confirmation on a row                           |
| Overlay in   | `animate-overlay-in`   | `--dur-move` / `--ease-entrance`   | `Modal`'s backdrop opening                                       |
| Overlay out  | `animate-overlay-out`  | `--dur-quick` / `--ease-exit`      | `Modal`'s backdrop closing                                       |
| Panel in     | `animate-panel-in`     | `--dur-move` / `--ease-entrance`   | `Modal`'s dialog panel opening                                   |
| Panel out    | `animate-panel-out`    | `--dur-quick` / `--ease-exit`      | `Modal`'s dialog panel closing                                   |
| Push in      | `animate-push-in`      | `--dur-travel` / `--ease-standard` | a pushed view (`useViewStack`) arriving from the right           |
| Pop in       | `animate-pop-in`       | `--dur-travel` / `--ease-standard` | a popped view arriving from the left                             |
| Pop          | `animate-pop`          | `--dur-tell` / `--ease-affirm`     | an avatar or badge landing, confirmation only                    |
| Drop out     | `animate-drop-out`     | `--dur-quick` / `--ease-exit`      | the launchpad's blocks fading out on close                       |

`skeleton-sweep` (1.4s linear, infinite, behind `.skeleton`) is a loop, not one of these.

**Fill modes.** Push in, pop in and pop fill `backwards`; drop out fills `forwards`;
skeleton sweep has no fill; everything else fills `both`. The `backwards` fills are a
paint-order fix ([The sticky stack](#the-sticky-stack)).

### The launchpad

The Menu button and the launchpad are one shape (`panelTop/LaunchpadSpine`,
`panelTop/Launchpad`). Opening, the button grows down into the spine
(`.launchpad-spine[data-open]`, `--dur-spine-open`), the surface reaches out of it
and drops, and the column's blocks cascade in (`.menu-cascade`, 8px, `--dur-travel` /
`--ease-entrance`, delay `lead + --i × --stagger-menu`). Closing runs it back: the spine
folds (`--dur-spine-close`), the surface retracts then lifts (`spine-surface-lift`), and
the blocks fade with `drop-out` and no stagger. Each section pops in (`data-pop="in"`,
`--dur-travel` / `--ease-affirm`) and out (`--dur-quick` / `--ease-exit`).

- **The pops follow the growing edge, not a clock.** `useSpineReveal` reads the
  spine's animated height each frame and sets a section's `data-pop` once the edge
  passes its slot (closing: lowest first). It writes the DOM attribute, so a frame
  costs no render.
- **The stroke draw needs `pathLength="1"`** on every glyph stroke; the spine sets it on
  its own glyphs, not on the shared `Icon`.
- **`useExitPresence`** keeps the surface mounted, `inert` and `data-state="closing"`
  until `spine-surface-lift` ends on the surface; other bubbling `animationend` events
  do not release it. A fallback timer of `--dur-spine-close` plus `--dur-instant` also
  does.
- **Reduced motion crossfades** the surface, the dim and the open spine's items
  (`launchpad-fade`) and jumps the spine's height. It is the one place the blanket 1ms
  rule is overridden with an `!important` animation. `[data-motion='off']` snaps instead.

### The first-run intro

[`usePanelTopIntro`](../src/sidepanel/components/panelTop/usePanelTopIntro.ts) runs
only the phase clock, `pre → spread → gather → absorb → reveal → done` on
`INTRO_SCHEDULE`, and writes the phase as `data-intro` on the panel top and the shell.
Everything that moves is CSS keyed on that attribute: `.intro-strip`, `.intro-strip-icon`
and `.intro-reveal` (hidden until `reveal`, then `--i × --stagger-reveal` apart). Only
`reveal` carries a transition on `.intro-reveal`, so an intro that does not play shows the
chrome (the fixed frame: panel top, Menu button, Refresh) at once. The no-motion paths (reduced motion, `[data-motion='off']`, no stylesheet)
land on `done` in the same render, and Escape or a tap on the chrome finishes it early.

### JavaScript-driven motion

JavaScript drives only what CSS cannot, and reads its timing from the scale through
[`sidepanel/theme/motion`](../src/sidepanel/theme/motion.ts).

- **[`useFly`](../src/sidepanel/hooks/useFly.ts)** flies a cloned, `aria-hidden` ghost
  portalled to `body`. No component calls it today.
- **The guide's title card** (`KeysTitle`) is clock driven ([guide.md](./guide.md#the-title-card)).
- **The Unbound mark's U↔ring tween** is scripted per key. Its timings are named
  constants in
  [`unboundGeometry`](../src/sidepanel/components/shared/unboundGeometry.ts)
  (`TWEEN_TIMING`, `TWEEN_DURATION`, `BACK_OUT_C1`), not tokens. Under reduced motion,
  `data-motion="off"` or below 24px the mark snaps to its still form.

### Disclosure, stagger and the row swap

- **`.disclose`** is rule 4: a wrapper transitioning `grid-template-rows` between `1fr`
  and `0fr` (`data-open="false"`) over `--dur-move` / `--ease-standard`, with
  `overflow: hidden; min-height: 0` on its single child. `CollapsibleSection` is the
  reference: its body stays mounted and `inert` while collapsed.
- **`.rise-in-stagger`** applies the rise-in keyframes to each direct child, so memoised
  row components need no index prop. It fills `backwards` so a settled child is not left a
  stacking context that traps an overlay.
- **`useStaggerReveal`** goes with it on any real list, because the bare CSS delays
  only the first eight children. It holds each row until it scrolls into view, then
  cascades the arriving batch.
  - **Attach the returned ref callback.** It does not take a `RefObject`: a list
    renders its stagger container conditionally, so an effect keyed on a `RefObject`
    reads `null` once and never re-runs.
  - **Budget the total, never the row count.** The step is `STEP_MS` when the batch can
    afford it and compressed otherwise, so the cascade lands within `--dur-travel`.
  - Without an `IntersectionObserver`, or under reduced motion, the plain on-mount
    stagger runs and no row is left invisible.
- **`.select-mark`** is a list row's selection column: `grid-template-columns` 0fr ↔ 1fr
  plus opacity, in over `--dur-move`, out over `--dur-quick`.

#### The action strip's row swap

`.bar-swap` stacks `.bar-layer-page` and `.bar-layer-selection` in `grid-area: 1 / 1`,
so the cell is always the taller of the two and nothing below moves. The leaving layer
(`data-off="true"`) slides 6px away and fades over `--dur-quick` / `--ease-exit`; the
arriving one rises in over `--dur-move` / `--ease-entrance`. The leaving layer's
`visibility` is held for the exit by a `transition-delay` that both reduced-motion blocks
zero for `.bar-swap > .bar-layer`.

## The scroll-driven dock

`.dock-band` is the panel's only progress-driven animation: it advances with scroll
position, so no duration token applies. It merges a pinned `ActionBar` into the
`PageHeader` above it: over the last `--merge-range` before it parks, the strip grows past
the column's margins to the panel edges, drops its radius and borders, covers the header's
seam and grows `--shadow-dock` (resting shape:
[component-primitives.md](./component-primitives.md)). The timeline is a `view-timeline`
(`--dock-progress`) on a zero-size `.dock-sentinel` that `ActionBar` renders just before
itself, not `scroll()`, because the merge depends on how close the strip is to the header.

- **The `timeline-scope` hoist is required.** A named timeline is not visible to
  following siblings. Without `timeline-scope: --dock-progress` on the sentinel's parent
  the timeline resolves to `null`, and with `fill: both` the strip renders permanently
  merged. Check anything you add here with `getAnimations()`.
- **`--merge-range` stays under the gap the strip closes**, the tab column's vertical
  padding `py-(--sp-gutter)`: 12px under 400px wide, 16px by default, 20px from 560px.
  The range is 8px, 10px and 13px at those steps; re-check it if that spacing changes.
- **`--dock-offset`** is the band's (the pinned bar's) top margin plus its parent's row gap
  (`useActionOverflow`), subtracted from the timeline inset.
- **The verbs ride the same timeline** to the page content's edge. They
  move by `translate` (`dock-lead`, `dock-trail`), never by layout, because a layout
  property would re-split the verbs as the page scrolls. `--dock-travel` is
  `max(−pad, gutter − bleed − pad)` and `0` before the band is measured.
- **Animate the positioned `::before`, not the element.** The element's own size change
  alters `scrollHeight`, which alters the progress.
- **Gate on `@supports (animation-timeline: view())` and on the sentinel.** A browser
  that drops `animation-timeline` runs the keyframes at `0s` with `fill: both`, stuck at
  the end state, and a non-sticky strip renders no sentinel.
- **Only a `to` keyframe**, so the resting card is described once, in `::before`.
- **Reduced motion needs an explicit rule** ([below](#reduced-motion)).
- **Check it in a real browser.** `npm run check:dock` walks the demo panel at 360px
  and 600px with classic scrollbars and asserts that the docked verbs sit on the
  header's content edges and nothing scrolls sideways; jsdom (the simulated browser unit tests run in) cannot see either. A story that showcases a scroll-driven animation sets
  `parameters: { motion: 'on' }`.

## The sticky stack

The merge happens between two sticky layers, the band's `z-30` and `PageHeader`'s
`z-20`, and anything that creates a stacking context (a CSS group whose children layer only among themselves)
between them breaks it. Bands out
of flow publish their heights (`--header-h`, `--strip-h`, `--activity-h`); never
hard-code an offset around one.

Push in and pop in run on a whole rung (one screen inside a tab) wrapper, an ancestor of every sticky band on the
page. A forwards fill would keep the wrapper a stacking context after the animation ends,
which traps `ActionBar`'s `z-30` inside the rung below the header and leaves a hairline (a one-pixel line)
above the docked strip. Both keyframe sets end at `opacity: 1; transform: none`, so
`backwards` changes nothing visible.

**If you add a rung-level or page-level animation, check it the same way.** An `opacity`,
`transform`, `filter` or `backdrop-filter` animation with a forwards fill, between a
sticky band and the header it merges into, breaks the merge.

The scroll root also sets `overflow-anchor: none` (`App.tsx`); without it the Chrome browser's scroll
anchoring un-pins the collapsing `PageHeader` and the panel loops.

## Reduced motion

A blanket rule in `tailwind.css` with an opt-in exemption:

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

- **`1ms`, not `0s`.** A `0s` transition fires no `transitionend`, which would leave
  `Modal`'s exit waiting on its `EXIT_MS` timeout.
- **Exempt with the `.motion-exempt` class**, not a selector list. It marks live state:
  `LoadingSpinner`'s spin, the activity bar's busy dot and progress `width` transition,
  and `ScanProgress`'s fill.
- **Do not use `revert`** inside the `!important` block: it reverts to the UA default
  (`0s`) and defeats the exemption.
- **Scroll-driven animations are not reached**, since duration does not drive them.
  `.dock-band::before` and the docked verbs' travel get their own `animation-name: none`
  in both blocks. A new one adds itself to both and must be safe at rest.
- **Delays are left alone.** `.menu-cascade`, `.spine-item > .spine-label`,
  `.basket-strip`'s chips, `.intro-strip-icon` and `.intro-reveal` zero their own.
- **The block is duplicated under `[data-motion='off'] *…`**, because one CSS rule cannot
  `OR` a media feature with an attribute selector. Storybook sets `data-motion="off"` on
  every story
  ([component-explorer.md](./component-explorer.md#motion-is-off-in-stories)).
- **`scroll-behavior: auto` cannot suppress a JS `scrollIntoView({ behavior:
'smooth' })`.** Components that scroll programmatically read
  [`useReducedMotion`](../src/sidepanel/hooks/useReducedMotion.ts) and pass `'auto'`.
  jsdom reports `matches: false`, so tests run the motion-on path.

## Skeleton vs spinner

`Skeleton` ([`components/shared/Skeleton.tsx`](../src/sidepanel/components/shared/Skeleton.tsx)),
a gray placeholder shaped like loading content, is an option beside `LoadingSpinner`, not a replacement.

- **Use `Skeleton`** for content whose shape is known before it arrives (`row` / `card` /
  `text` variants).
- **Keep `LoadingSpinner`** where the shape or duration of the work is unknown:
  `TabPanel`'s per-tab `Suspense` fallback and per-section loads with no list to mimic.

A rule card loads collapsed, and a collapsed row is a fixed-height header, so check which
state the row is in while loading before choosing a spinner.

**Match `size` to the row's own padding** or the layout still jumps: `lg` for
`AppListItem` / `RuleCard` / `PolicyCard` / `StatCard`, `md` for `MemberRow`, `sm` for
the compact `GroupListItem`. **Match the element count too.** `row` draws four elements,
so single-line rows want a single-line placeholder at any `size`. One hidden
`role="status"` node carries the announced label, and the visual part is `aria-hidden`.

## Related

[design-system.md](./design-system.md#motion) for tokens,
[ux-guidelines.md](./ux-guidelines.md) for `Modal`'s focus-restore-before-exit rule, and
[component-explorer.md](./component-explorer.md) for stories, which run with motion off.
