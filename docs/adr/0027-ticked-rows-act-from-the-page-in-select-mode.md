# 0027 — Ticked rows act from the page they were ticked on, and rows are ticked in Select mode

- **Status:** Accepted (approved by the owner in review of the in-context bulk actions proposal)
- **Date:** 2026-11-25
- **Specs it changes:** `docs/action-bars.md`, `docs/list-controls.md`, `docs/surfaces.md`,
  `docs/selection-verbs.md`, `docs/motion.md`

## Context

Acting on a set of people in a group meant ticking the group on another screen, ticking
boxes that only appeared on hover, then leaving for the Selection tab: removing 20 members
from the group you are looking at cost 28 clicks. Three questions had more than one
reasonable answer, and a future reader would otherwise re-open each of them.

## Decisions

1. **The page's action row crossfades into a selection bar** while rows ticked on that
   page exist — _× · N selected / M more elsewhere, not included · verbs · More_ —
   in the same grid cell, so nothing below moves. Rejected: a growing _N selected_
   button (the count hides in a small label and the page's own **More** sits beside a
   second one, bringing back two _Set attribute_ verbs over two different sets of
   people), and a tray rising from the bottom edge (a new kind of surface that covers the
   last rows). The cost accepted: the page's own verbs, _Add_ included, are one **×**
   away while rows are ticked.

2. **This does not break "an action lives on the ActionBar of the entity it mutates"**
   (`docs/product.md`, rule 2). Removing members from a group mutates the group; the
   selection bar _is_ the group's `ActionBar`, in a mode. What the rule forbids — a verb
   reachable only from a context-detected surface — is not what this is: the verb is on
   the entity's own strip, scoped by the reader's ticks on that entity's own list.

3. **A group-page action changes only the rows ticked in this group's list.** People
   ticked on other pages are counted and stated, never acted on, and running the action
   neither consumes nor alters the reader's wider selection: the run gets a basket built
   as a value (`cohortBasket.groupMembersBasket`), the same move ADR-0008 made for a
   filter.

4. **A row is ticked in Select mode.** A labelled **Select** control on the list's count
   row enters it; in the mode a tap anywhere on a row ticks it, and leaving returns rows
   to "tap opens". Rejected: a folded corner (best density, weaker as a signifier until
   seen once), an always-visible checkbox column (36px of every row at 360px), and an
   avatar that flips to a check (an initials circle the rows do not have). The owner
   chose Select mode knowing it is the weakest of the four for discovering that a row can
   be ticked; the mitigation is that **Select** is a labelled button at every width, never
   an icon. It is one mechanism — `ListRow`'s `selection` — so every list behaves alike.

5. **Select all adds and Deselect removes only what is shown.** The old Select all
   replaced the whole partition, throwing away a cohort ticked on another screen.

## Consequences

- The hover-reveal checkbox is gone; `revealOnHover` remains for non-checkbox furniture.
- While the selection bar shows, the page's filter-scoped _Set attribute on N shown_
  (ADR-0008) is out of sight — it lives in the row the bar replaces — so the two
  _Set attribute_ verbs are never on screen together.
- Wiring the bar into `GroupActionBar`, its Remove and Set attribute runs, and Selection
  in Go to land after the write-flow and navigation branches they depend on.
