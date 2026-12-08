# 0034 — The panel's scroll root draws its own scrollbar

Status: Accepted — 2026-12-08

## Context

Where the platform draws classic scrollbars (Windows, Linux, and macOS set to show them
always), Chrome's side panel gives the scroll root one 15px wide, and a classic
scrollbar takes its width out of the scroller. Everything inside the
scroller (`PageHeader`, a docked `ActionBar`) is therefore 15px narrower than the
panel top above it, which sits outside the scroller. A docked strip's trailing
verb stopped 15px short of the Menu button, and the header's white band stopped
short of the panel edge with a stripe of scrollbar beside it.

Nothing inside a scroller can paint over its native scrollbar, so no amount of
bleed on the strip could close the gap. `scrollbar-gutter: stable both-edges` only
moves the problem to both sides.

## Decision

**The scroll root hides its native scrollbar and draws one over its content**
(`components/shared/OverlayScrollbar.tsx`).

- Mounting `OverlayScrollbar` sets `scrollbar-width: none` on the scroller, and
  unmounting restores it, so the scroller never shows both or neither.
- The thumb is a 6px pill in a 12px hit strip on the scroller's right edge, the
  look of `.scrollable-list`'s scrollbar. Its track runs below the pinned header
  and strip and above the activity bar (`app/scrollInsets.ts` reads the heights
  those bands publish), so it never crosses a band.
- It is `aria-hidden` and never focusable. Wheel, touch, keyboard and assistive
  tech still scroll the scroller itself; the thumb adds pointer drag only.
- Inner `.scrollable-list` scrollers keep their native 6px scrollbars.

`npm run check:dock` asserts that a docked strip's last control ends where the
Menu button does, and fails with the native scrollbar back.

## Consequences

- The thumb is ours to keep correct: it redraws on scroll, on a size change of the
  scroller or its content, and when a band publishes a new height. A missed
  trigger shows as a thumb in the wrong place, never as lost scrolling.
- There is no track to click for page-up and page-down; the thumb drags, and the
  keyboard pages.
- The thumb is always shown while there is something to scroll. It does not fade
  when idle, as macOS's overlay scrollbars do.
- A track shorter than two minimum thumbs (48px, a very short window under tall
  pinned bands) hides the thumb. The scroller still scrolls.
- `forced-colors` draws the thumb in `CanvasText`, and in `Highlight` while hovered
  or dragged.

## Rejected

- **Align the docked verbs to the content column only.** That leaves the strip
  15px short of the panel top's Menu button, the mismatch this record exists for.
- **Shrink the panel top by the scrollbar's width.** It moves the gap from the
  strip to the panel top and depends on the platform's scrollbar width.
