# 0033 — The guide scrolls natively; its motion follows the scroll and never drives it

Status: Proposed — 2026-11-04

## Context

The user guide (`docs/guide.md`) was built as a stack of one-screen sections,
with `scroll-snap-type: y mandatory` and a hook (`useSectionStepping`) that took
every wheel, touch and key event and moved exactly one section per gesture. The
hook existed because mandatory snapping picks the _nearest_ point, which on a
page of screen-tall sections pulled small gestures back to where they started.

Measured in Chromium against the dev build (Users chapter) before this change:

- One trackpad flick (a ramp and a decaying momentum tail) carried the page
  about three sections and left it **between** two, at 1280x720, 1440x900 and
  1920x1080. The tail outlived the hook's 1.2s lock ceiling, so the same
  gesture stepped again.
- Five steady mouse-wheel clicks 300ms apart moved two or three sections, not
  five: clicks during the smooth scroll were swallowed by the lock.
- Three wheel clicks 700ms apart at 1440x900 left the page resting at y=219,
  neither stepped nor snapped.
- The snap applied only at `width >= 64rem and height >= 44rem`, so a portrait
  tablet and a phone scrolled freely and a 1024x768 laptop snapped: three
  behaviours for one page.
- Bands whose frame could not be fitted ran past one screen (1,555px in a
  900px window), so the snap and the hook disagreed about where a section ended.

The reader's report matched the measurements: a scroll "zooms" unless it is a
single careful click, and wheel and trackpad behave differently.

Separately, each chapter's opening show played on a timer once half its stage
was visible: about five seconds for five beats, never replayed, finished
before many readers had read the headline.

## Decision

**The page scrolls natively, and nothing in the guide takes a scroll gesture.**
No non-passive wheel, touch or key listener, and no `scroll-snap-type`. The
guide's motion reads the scroll position and follows it:

- **A show is scrubbed.** Its headline and lit stage are pinned (`sticky`) in a
  track as tall as the show has beats; the beat is where the page is in that
  track (`useShowPlayer`). Scrolling on plays it, scrolling back rewinds it, and
  stopping holds it. Where the stylesheet does not scrub (reduced motion,
  Storybook) the old timed player and the still remain.
- **A scene with several steps is told by scrolling.** The frame pins and the
  steps pass beside it (under it, narrow); the step at a reading line is lit and
  its spot in the frame is spotlit. A frame too tall to pin at a readable scale
  scrolls instead and the steps pin (`useSceneSteps`).
- **Entrances are scroll-linked** (`animation-timeline: view()`), on the page
  only, with a time-based fallback where scroll timelines are missing.

All scroll reading goes through one passive, frame-throttled reader that only
listens while its element is near the viewport (`useScrollProgress`).

## Consequences

- Wheel, trackpad, touch, keys, find in page and a scrollbar drag behave as the
  platform does, on every device. The defects above cannot recur, because
  nothing is left that could produce them.
- A reader is never stepped past a feature, but nor is the page guaranteed to
  rest on one. Pinning is what keeps a feature whole on screen while it is
  read; a chapter is longer in scroll distance than in screens.
- The "one feature per screen" layout rules (screen-tall bands, the snap query,
  `--guide-band-gap` as a snap margin) are gone. Scroll offsets come from the
  chapter bar's measured height (`--guide-top`).
- The pure stepping arithmetic and its tests are deleted with the hook. The
  new arithmetic (`trackProgress`, `beatAt`, `beatStart`) is pure and tested.

## Alternatives considered

- **Tune the hook** (a longer quiet period, momentum detection by delta
  decay). Rejected: wheel events do not say whether they are momentum, the
  heuristics differ by OS, device and browser, and every tuning trades
  overshoot on one device for swallowed input on another. It was the second
  tuning already.
- **`scroll-snap-type: y proximity`.** Measured earlier and recorded in the old
  spec: slow ticks still failed and a flick came to rest between two features.
- **No pinning, entrances only.** Simpler, and it fixes the scroll. Rejected by
  the product owner in favour of pinned, scrubbed telling, which is what makes
  the frames teach rather than decorate.
