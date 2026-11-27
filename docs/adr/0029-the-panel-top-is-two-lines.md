# 0029 — The panel top is two lines: the session and the Okta tab, then the path

Status: Accepted — 2026-11-25 (Sam, on the navigation proposal, with nine choices
recorded below)

## Context

The panel top was one 48px band in 64px of fixed chrome:
`[mark] [address bar] [Selection] [Refresh]`. Three things were wrong with it, and
none of them was a styling problem.

- **The only door to the other sections looked disabled.** The eight sections sat
  behind the 48px Unbound mark, named "Open the menu" in its accessible name and
  nowhere on screen. The same mark carried the Okta tab's state in colour and
  formation, so whenever the Okta tab was gone it turned into a grey dot — the one
  control that reached every section looked switched off while still working.
- **There was no way back across sections.** `docs/ux-guidelines.md` stated it as a
  rule: the section label and the crumbs are the way back, "there is no separate
  back button". That held inside a section. A cross-section drill — a user, then one
  of their groups — reset the destination's stack and left no trace of where the
  reader came from. The section label pops to the group list, not back to the user.
  Getting back took the menu, the right tile, and knowing it was there.
- **The Okta-tab offer covered the address.** When the Okta tab moved, the offer
  folded down over the address field for five seconds — hiding the one thing that
  said where the panel was — then shrank to a 24px icon chip whose name showed only on
  hover. Sync failure and Okta pushing back (throttle, cooldown) were stated by the
  mark's colour alone.

The single-row layout was itself the constraint. At 480px the address field got
roughly 240px after the mark, the session word, Selection and Refresh; at 360px about
150px. Nothing else could fit on the row, so every new fact had to be either a colour
on the mark or an overlay on the address.

## Decision

**The panel top is two lines on one white surface, 84px in all.**

- **The chrome bar** (48px): `[Menu] [Okta context] [Selection] [Refresh]`. The
  session's controls and the live Okta tab. It never names what the panel is browsing
  (Refresh names it in its accessible label only, as before).
- **The path line** (36px): `[Back] [section › crumbs › entity] [id]`. What the panel
  is browsing and the way back. Nothing about the Okta tab.

The page-shell rule "the address names what you browse; the mark and the offer
describe the live Okta tab; the two never converge" becomes a rule about lines. Each
subject has its own line, and the two cannot overlap.

The owner's nine choices, as decided:

1. **Sections are reached through a Menu button** that opens the existing launchpad
   (Go to, search, Jump back). There is no section rail: eight labelled tiles need
   about 448px, so a rail cannot share the chrome bar and would cost a third line.
2. **The Menu button is glyph only, at every width** — the Unbound mark and a chevron
   on a bordered button, named "Menu", with a tooltip carrying the chord. The glyph
   stops encoding the Okta tab: it rests, opens and plays the first-run intro, nothing
   else.
3. **The Okta tab's status sits in the chrome bar beside its offer**, on a blue pill
   (`primary-light`, ruled `primary-highlight`) distinct from the grey path field.
   Every state is a word: Live, Connecting, No Okta tab, Not connected · Reconnect,
   Signed out · Sign in, Rate limited, Throttled, Sync failed.
4. **The offer has no countdown.** It stays until Show here or dismiss is pressed,
   or the Okta tab moves on — to another entity (which replaces it), to no entity, or
   back to what the panel is browsing. The countdown, its fold, its chip and the
   mark's lit-key animation are deleted.
5. **Back leads the path line**, named for its destination ("Back to Amara
   Okonkwo"), driven by one panel-wide history held in memory and never persisted. It
   is omitted when there is nowhere to go back to.
6. **Back has no keyboard shortcut.** Escape already closes menus, modals and the
   intro, and a stray Backspace that navigates is a known browser hazard.
7. **The crumb collapse keeps today's rule** — more than two intermediate crumbs fold
   — but the fold is now a shared `Menu` of the hidden levels, each going back to its
   level. It was inert text with a tooltip.
8. **A section root's path line shows the section name only.** Blurbs stay in the
   body, where they were.
9. **A cross-section drill into Rules resets the stack**, as Groups and Users already
   did.

The launchpad's search hint prints the chord for the reader's keyboard: ⌘K on macOS,
Ctrl+K elsewhere.

## Why the no-back-button rule is lifted

The rule existed to stop two controls competing to name the same move: a back button
and a crumb both meaning "up one level". That reason still holds for movement **within
a section** — the section label and the crumbs remain the only way up, and Back does
not duplicate them.

Back is a different move. It returns to the **previous place**, across sections, and a
crumb cannot express that: the place a reader came from is often in another tab
entirely. Naming it for its destination ("Back to Engineering", never a bare "Back")
keeps the two from competing — a crumb names a level, Back names a place.

How the history records a place is part of the decision, because the obvious version
is wrong. A cross-section link passes through the destination tab's old rung for a
render or two before the deep link lands; recording every published address would
make Back stop at pages the reader never saw. So a place is recorded only if the
reader acted in it (a pointer-down or key-down inside the shell arms it), and Back
pops without pushing. The history keeps each place's `restore` closure — the view
stack put back exactly as it was — never the entries themselves, and lives in React
state only.

## Consequences

**The cost is 20px of fixed chrome**, 64px to 84px, permanently — a band that never
scrolls away spends its height on every rung. That is the number to argue with. It
buys: a labelled door to every section, a way back across sections, the Okta tab's
state in words, an offer that never covers the address, and a path line that has the
whole width — the panel less 16px of padding, 464px at 480 and 344px at 360 — where
the address field had roughly 240 and 150. The
first draft's alternative — one 48px row with the path squeezed beside the chrome —
was 4px cheaper and could not show a Rules trail without folding it.

**The panel top stays fixed, not sticky.** It sits outside the scroller and publishes
no height; nothing below it parks against it, so `--header-h` and the sticky stack are
untouched. A sticky path line was considered and refused: Back would scroll out of
reach, and a second sticky band would have to publish a height and re-offset
`PageHeader` and `ActionBar`.

**The glyph-only Menu button is the weakest point,** and was chosen knowingly. A
glyph is a weaker affordance than a word; the bordered face and the chevron are what
make it read as a control, and its name and tooltip carry the rest.

**The intro gathers into the Menu button** rather than into a mark that also
reported the Okta tab; ADR-0012's licence is unchanged.

**ADR-0005's closed list is unchanged.** The Okta context is a statement about the
Okta tab, not a session control, and Back acts on what the panel is browsing, so it
lives on the path line. Neither is a third member of the session chrome.
