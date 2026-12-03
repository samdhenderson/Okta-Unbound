# 0012 — The concierge greeting is the one decorative motion

Status: Accepted — 2026-10-02. Amended the same day: the welcome screen is
removed, so the greeting plays on the first open, and the ⌘K command replays
the whole welcome. Amended 2026-10-02 again: the licence covers **the first-run
show** — the panel top's mark intro, then the greeting — as one piece (see
[Amendment: the first-run show](#amendment-2026-10-02-the-first-run-show)). Amended
2026-11-28: Home's greeting and orb are retired, and the licence covers the panel
top's intro alone (see
[Amendment: Home retires the greeting](#amendment-2026-11-28-home-retires-the-greeting)).

## Context

`docs/motion.md` has held one rule above the others: **motion explains
causality, never decorates.** Expressive motion is allowed only in the response
layer, "precisely because the user's own input caused it"; anything that
animates without the user having done something "does not get to borrow its
permission."

The Home overhaul (concierge, Ask, Pinned) comes from a design handoff whose
centrepiece is a greeting nobody asked for: a breathing orb with expanding halo
rings, then a time-of-day line and a page-aware sentence typed out a character
at a time, then three cards cascading in. Measured against the rule, all of it
is decoration. The handoff wants it on every open.

Most of the rest of the handoff passes the rule untouched. A sentence's words
rising as you switch verbs, a slot popping as you fill it, a pin flying to where
it landed — each answers something the reader just did. The greeting is the one
piece that cannot be argued into the response layer.

Three options were on the table:

**Refuse it.** Keep the rule absolute; the greeting's text and cards rise in
with `animate-rise-in` like everything else. Cheapest, and loses the one moment
the handoff exists to create: the first open of a freshly installed extension,
when the reader has no habit yet and the panel has to introduce itself.

**Allow it on every open, skippable.** What the handoff asked for. It turns a
first impression into a toll: by the tenth open the reader is pressing Escape
to get to work, and a rule that admits a loop on every open has stopped being a
rule.

**Allow it once.** The typed show plays the first time Home is active, and
never again unless the reader asks for it.

## Decision

> **Amended 2026-11-28.** Home no longer shows a greeting or an orb: Home is a
> search, a list of tasks by kind and one sentence, and nothing on it is
> decorative motion. The licence below now covers one thing, the panel top's
> first-run intro, under the same five conditions. The greeting's own terms —
> the typed show, the orb, `--dur-presence` — are retired with it. See the
> [amendment](#amendment-2026-11-28-home-retires-the-greeting).

**The concierge's first-run greeting is the single place decorative motion is
allowed.** Its licence is narrow:

- **Once.** It plays the first time Home is active. A persisted flag records
  that it has played. Every later open
  shows the same line and cards at once, arriving with the ordinary primitives.
- **Skippable.** Escape, or a tap on the greeting, finishes it immediately.
- **Silent to assistive tech.** The typed text reaches a screen reader as the
  whole string, once (see `useTypewriter`).
- **Off under reduced motion.** The greeting is instant; the orb is still.
- **Replayable only on request.** The ⌘K command "Replay the welcome" plays it
  again, and offers the guide invitation again with it. Nothing else resets
  the flag.

There is no separate welcome screen. The greeting is the welcome: its
invitation to the user guide stays on Home until the reader answers it, under
a flag of its own (`docs/guide.md`), because declining the guide and having
seen the show are different acts.

The licence does not extend to anything else. `--dur-presence` and the orb's
loops exist for this greeting; reusing them anywhere else needs its own record.

Everything else Home adds is held to the existing rule and filed with the
other primitives in `docs/motion.md`: word-rise, assemble, pop, draw, unfurl,
caret, scan, and the fly.

## Consequences

**The rule gains a named exception rather than a softer wording.** `docs/motion.md`
keeps "motion explains causality, never decorates" verbatim and points here for
the one place it does not hold. A second decorative piece is a second record,
which is the friction intended.

**JavaScript now drives two kinds of motion in the side panel.** Before this,
`useCountUp` held the only frame clock. The greeting adds a character clock
(`useTypewriter`) and the fly adds a Web Animations API flight (`useFly`). Both
read their timing from the token scale through `sidepanel/theme/motion`, so
neither writes a duration or a curve down, and both have an instant path that
lands on the final state.

**The cost we accept.** A reader who installs the extension, glances at the
greeting while doing something else, and misses it has missed it for good unless
they find the ⌘K command. That is deliberate: a greeting that plays again
whenever it might have been missed is a greeting on every open by another name.

## Amendment (2026-10-02): the first-run show

The panel top (`docs/page-shell.md`) arrives with an intro of its own from the
same design handoff: the panel's sections fan out of the mark across the address
field, gather back into it, the mark rolls, and the row is revealed — about 3.5s.
Measured against the rule it is decoration, exactly as the greeting is.

**"The first-run show" — the mark intro followed by the greeting — is the one
decorative motion.** It is one piece under one licence, not a second exception:

- **Once.** The intro plays on the first open, and the greeting follows the
  moment it ends (on Home; on another tab, the first time Home is active). One
  persisted flag covers both: the greeting's, written when the greeting has
  played or been skipped. A panel closed between the two halves plays the show
  again from the intro next time.
- **Skippable.** Escape, or a tap on the chrome, finishes the intro at once — the
  tap does nothing else, so it never also opens the launchpad. The greeting then
  starts, and is skippable as before.
- **Silent to assistive tech.** The intro's strip is `aria-hidden` and `inert`;
  the chrome's controls stay in the accessibility tree throughout.
- **Off under reduced motion.** The intro lands on its resting state at once, as
  does the greeting. So does `[data-motion='off']`, and so does a page with no
  stylesheet.
- **Replayable only on request.** "Replay the welcome" plays the intro, then the
  greeting, and offers the guide invitation again.

The launchpad stays shut until the intro has finished: a menu opening over a
row that is still arriving is two motions competing for one surface.

The intro's phase clock (`usePanelTopIntro`) is a set of timers, so its offsets
are named constants; everything that moves inside a phase is CSS keyed on
`data-intro` and timed by the motion tokens.

## Amendment (2026-11-25): the intro gathers into the Menu button

The panel top became two lines ([ADR-0029](0029-the-panel-top-is-two-lines.md)), and
the mark that opened the launchpad became the Menu button — the same Unbound mark,
on a bordered button with a chevron, that no longer reports the Okta tab. The intro's
sections now fan out of the Menu button across the chrome bar and gather back into
it; the reveal brings in the Okta context, the path line and Refresh. Nothing else in
the licence changes: once, skippable, silent to assistive tech, off under reduced
motion, replayable only on request, and the launchpad stays shut until it is done.

## Amendment (2026-11-28): Home retires the greeting

Home was rebuilt as a search, Spine (the panel's tasks by kind, with the Okta tab's
user or group offered as Home's subject) and one sentence stating what every task
does. The concierge — the typed greeting, the orb, the page line and its three
cards — is retired, and with it every part of this licence that was Home's.

**What the licence covers now: the panel top's first-run intro, and nothing else.**
The intro still plays on the first open — the sections fan out of the Menu button
across the chrome bar, gather back into it, the ring rolls, and the Okta context,
path line and Refresh are revealed — and keeps every term it had:

- **Once.** One persisted flag records that the show has played. It is the key the
  greeting used to write, kept so a reader who has seen the show is not shown it
  again, and it is now written when the intro reaches rest — played through,
  skipped, or at rest from the start under reduced motion. A panel closed mid-intro
  plays it again next time.
- **Skippable.** Escape, or a tap on the chrome, finishes it; the tap does nothing
  else. The launchpad stays shut until it is done.
- **Silent to assistive tech.** The intro's strip is `aria-hidden` and `inert`.
- **Off under reduced motion**, `[data-motion='off']` and with no stylesheet.
- **Replayable only on request.** "Replay the welcome" plays the intro again and
  reopens Home's invitation to the user guide, which is the one part of the old
  welcome that remains: a strip above Home's tasks, under its own flag, until the
  reader opens the guide or dismisses it. It does not move.

**Nothing on Home is decorative motion any more.** Spine moves only by the shared
colour transition (`--dur-instant`); its chip appears without motion and takes no
layout space. The Ask card, which Home now opens only from a task row, keeps the
primitives `docs/motion.md` files under Home's — word-rise, pop, draw, unfurl,
caret, scan and the fly — each of which answers something the reader just did, so
each is held to the ordinary rule, not to this licence.

Retired with the greeting: `useTypewriter`, its character clock (so `useFly` is the
one JavaScript-driven motion beside `useCountUp`'s frame clock), the `assemble` and
`orb-*` keyframes and classes, and the `--dur-presence`, `--stagger-char` and
`--stagger-card` tokens. A second decorative piece anywhere in the panel still
needs a record of its own.
