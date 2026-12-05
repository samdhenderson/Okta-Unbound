# Motion recipes

Two pieces of choreography that are too specific to belong in the scale itself: the
**scroll-driven dock timeline** that merges a pinned `ActionBar` into the page header,
and the **sticky-stack** rules that keep that merge from being broken by an unrelated
animation. The token scale, the four rules, the nine primitives, the reduced-motion
contract and the skeleton-vs-spinner rule are in [motion.md](./motion.md); read that
first. The band's resting shape and its geometry custom properties are in
[surfaces.md](./surfaces.md).

## The scroll-driven one

`.dock-band` is the panel's only **progress-driven** animation: it advances with
scroll position, not with a clock, so no duration token applies to it. It merges a
pinned `ActionBar` into the `PageHeader` above it — the strip **rests as a card the
width of the rung** and, over the last `--merge-range` **before it parks**, grows past
the column's margins to the panel edges, drops its radius and borders, covers the
header's seam and grows `--shadow-dock`.

The timeline is a `view-timeline` on a zero-size sentinel `ActionBar` renders just
before itself, not `scroll()`: the merge is a function of how close the strip is to
the header, and scroll offset does not carry that.

```css
:has(> .dock-sentinel) {
  /* hoist the name onto the sentinel's parent, so the band can see it */
  timeline-scope: --dock-progress;
}

.dock-sentinel {
  view-timeline: --dock-progress block;
  /* the band already parked at the top, less the rung margin between sentinel
     and band — so `cover 100%` is exactly the docking line. The panel top is not in
     this sum: it sits outside the scroller, so the scrollport starts below it
     already. */
  view-timeline-inset: calc(var(--header-h, 0px) - var(--dock-offset, 0px)) 0px;
}

:has(> .dock-sentinel) > .dock-band::before {
  animation: dock-band linear both;
  animation-timeline: --dock-progress;
  animation-range: cover calc(100% - var(--merge-range)) cover 100%;
}
```

### The `timeline-scope` hoist is load-bearing

A named timeline is referenceable by the declaring element and its _descendants_ —
**not** by its following siblings. Without the hoist onto the sentinel's parent,
`--dock-progress` resolves to `null` on the band's `::before`, and a null timeline
with `fill: both` holds the animation on its `to` keyframe forever: the strip renders
permanently merged and full-bleed at `scrollTop: 0`. That failure mode reads as a
styling choice rather than a bug, so **check anything you add here with
`getAnimations()`** — a resolved timeline is not the default outcome.

### Tuning the range

**`--merge-range` is bounded by the gap the strip actually closes.** That gap is the tab
column's vertical padding, `py-(--sp-gutter)`: 16px at the default density, 12px at
compact (under 400px wide) and 20px at comfortable (560px and up). The range is set
per density in `tailwind.css` next to the `--sp-*` roles: 10px, 8px and 13px, which is
two-thirds of the gutter at each step, so it is always shorter than the gap. It is not
the strip's own travel, which is larger: `PageHeader` collapses its identity region on
the way down, so the strip moves further than the gap it closes. A range longer than
the gap means the merge is part-done before the page has moved. Keep the range under
the gap and the strip rests flat at the top of the page, merges as the page scrolls,
and reaches 100% on the frame it parks. If the rung's spacing changes, this is the
token to re-check.

`--dock-offset` guards the same class of error from the other side: it is
`bandTop − sentinelTop`, subtracted from the timeline inset so the marker cannot sit
above the position it marks. At both current call sites the strip is the first child of
its rung and the sentinel floats, so **nothing collects a step and the measured value
is `0px`**. It earns its keep the day a page renders something above the strip inside
the rung.

### The verbs ride the same timeline

As the card goes, the row padding is holding the verbs off nothing, so they travel to
the edge the page's content starts on. The travel uses the same timeline and range as
the chrome, so they arrive on the frame the card goes:

```css
:has(> .dock-sentinel) > .dock-band :is(.dock-row > *, .dock-row-end > *, .dock-reach) {
  animation: dock-lead linear both; /* translate: var(--dock-travel) 0 */
  animation-timeline: --dock-progress;
  animation-range: cover calc(100% - var(--merge-range)) cover 100%;
}
/* `.dock-trail` and the register's items run `dock-trail`, the mirror translate;
   `.dock-reach` (the full-width sub-row) runs `dock-reach`, on padding-inline. */
```

- **`translate`, never layout, on a fitted row.** The fit pass reads the action row's
  width and padding. A layout property on this timeline would re-split the verbs as the
  page scrolls. `translate` is its own property, so it composes with `.press`'s
  `transform` and `.bar-swap`'s. The sub-row is not fitted, so it widens by its own
  `padding-inline`. Padding cannot take content past the band's box, so that cannot
  widen the page either.
- **The travel is derived from the geometry, never a constant.** `--dock-travel` is
  `max(−pad, gutter − bleed − pad)`: the move to the panel's gutter line, clamped so
  it never goes further out than the band's own edge. `bleed` is `useActionOverflow`'s measured
  `--bar-bleed`, and `pad` is `--dock-pad`, the same variable the row's padding
  reads. Inside a tab column that lands on the column edge. On a strip that already
  spans the panel (the Selection tab) it is `0` at compact and inward above that.
  Before the band is measured, the travel is `0`. An earlier version assumed one
  padding outward everywhere. It pushed the Selection tab's verbs past the panel
  edge, and its negative-margin sub-row made pages scroll sideways.
- **Check it in a real browser.** `npm run check:dock` walks the demo panel at 360px
  and 600px with classic scrollbars. It asserts that the docked verbs sit on the
  header's content edges and that nothing scrolls sideways. jsdom and the story
  runner cannot see any of this.

### Four things to know before adding another one

- **`@supports` is not optional**, and gate on the sentinel too. A browser that drops
  the unknown `animation-timeline` runs the keyframes on the _document_ timeline at
  `0s` with `fill: both` — permanently stuck at the end state; an unresolvable name
  fails the same way, and a non-sticky strip renders no sentinel.
- **Only a `to` block.** `dock-band`'s implicit `from` is the element's own computed
  value, so the resting card is described once — in `::before` — instead of being
  duplicated in a `from` block that then drifts out of sync with it.
- **Reduced motion needs an explicit rule.** Duration plays no part in a
  progress-based timeline, so the blanket reduced-motion block in
  [motion.md](./motion.md#reduced-motion) cannot reach it: `tailwind.css` clears
  `animation-name` for `.dock-band::before` and the verbs' travel in both the
  media-query and the `data-motion="off"` block instead. Any new one must add itself
  to both — and must be
  safe at rest, which for this one means the unconditional `::after` bleed plate
  covering the gutters ([surfaces.md](./surfaces.md)).
- **Animate a positioned pseudo-element, not the element.** These are not compositable
  properties, so every frame of scroll is style work; on an absolutely positioned
  `::before` it never reflows the real content — which is what lets the chrome bleed
  past the column while the band keeps the constant layout width its `ResizeObserver`
  depends on. Animating the element itself risks a feedback loop: the size change
  alters `scrollHeight`, which alters the progress. Relatedly, the scroll root sets
  `overflow-anchor: none`.

Stories default to `data-motion="off"`, so a scroll-driven animation renders inert
there. A story that showcases one opts back in with `parameters: { motion: 'on' }`.

## The sticky stack

The merge happens between two sticky layers — the band's `z-30` and `PageHeader`'s
`z-20` — and anything that creates a stacking context between them breaks it.

**Push in, pop in and pop fill `backwards`; the skeleton sweep has no fill (it loops);
drop out fills `forwards`; every other `animate-*` primitive fills `both`.** The
`backwards` fill on push in and pop in is deliberate and it is not a motion choice. Those two run on a whole rung
wrapper — an ancestor of every sticky band on the page — and a forwards fill keeps the
animation applying after it finishes, which keeps its element a stacking context:
Chrome reports a settled `animate-push-in` wrapper as `transform: matrix(1, 0, 0, 1, 0, 0)`,
not `none`. That trapped `ActionBar`'s `z-30` inside the rung, below `PageHeader`'s
sticky layer, and left a hairline above the docked strip on the Groups detail rung.

Both keyframe sets end at `opacity: 1; transform: none` — the element's own resting
values — so dropping the forwards half changes nothing you can see and releases the
trap. The `*-out` primitives (`collapse-out`, `overlay-out`, `panel-out`, `drop-out`) hold
their end state, `both` for the first three and `forwards` for `drop-out`: they end
away from their resting state and need the fill to hold there.

**If you add a rung-level or page-level animation, check it the same way.** Anything
that animates `opacity`, `transform`, `filter` or `backdrop-filter` with a forwards
fill, on an element between a sticky band and the header it merges into, will break
that merge in exactly this way — and it will look like a CSS-border bug, not a
paint-order one, because the merge itself still runs perfectly.

Bands out of flow publish their heights as custom properties (`--header-h`,
`--strip-h` and `--activity-h`), and the timeline inset above is computed from
`--header-h`. Never
hard-code an offset around one — a literal de-syncs the docking line from the band that
defines it.
