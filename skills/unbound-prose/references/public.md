# README and PRIVACY

These are the two files a stranger reads. The README is read by an Okta admin
deciding whether to install, and by a security reviewer deciding whether to
allow it. PRIVACY is read by the same reviewer, and by anyone who wants to know
what happens to their org's data.

## README

### The voice

A plain description. Say what the extension is, what it does, and where it
runs, in the order a newcomer would ask. Every adjective should be a fact
someone could check. "Rate-limited" passes that test and "advanced" does not.

The README already has a section in the right register. `README.md:55-56`
opens the Home tab with: "The panel's landing tab. Every fact on it either
arrives free, arrives in one list request, or is a button". That tells an admin
what they will see and what it costs them.

Use the panel's own vocabulary. The words for each concept are in the "One word
per concept" table in `docs/claims.md`, and the README should match the screen.

If a term would be new to an Okta admin who has never seen the panel, define it
in passing.

### The tells that show up here

Marketing adjectives ("advanced", "comprehensive", "intelligent", "complete"),
speed words with no figure ("real-time", "instant"), feature bullets that are
only a noun phrase, and the em dash holding a tagline together.

### Before and after

Before, `README.md:15`:

> **Advanced group, user, and rule management for Okta administrators —
> delivered as a browser-local Chrome extension that never stores or transmits
> your credentials.**

After:

> **Group, user, and rule management for Okta administrators. It is a Chrome
> extension that runs in your browser and never stores or transmits your
> credentials.**

Before, `README.md:17-22`:

> Unbound for Okta is a Chrome Manifest V3 side-panel extension that gives Okta
> administrators bulk operations, intelligent filtering, rule-impact analysis,
> and audit logging directly alongside the Okta admin console. It operates
> **entirely within the administrator's own browser session** — no backend, no
> external servers, no stored secrets.

After:

> Unbound for Okta is a Chrome Manifest V3 side-panel extension that sits
> alongside the Okta admin console. It gives Okta administrators bulk
> operations, filtering, rule-impact analysis, and audit logging. It runs
> **entirely within the administrator's own browser session**, with no backend,
> no external servers and no stored secrets.

Before, `README.md:75`:

> Comprehensive user profile display

After:

> User profile display

If you know which parts of the profile are shown, the better fix is to name
them. If you do not, ask the owner.

Before, `README.md:86`:

> **Live mode**: real-time API search with instant results

After:

> **Live mode**: search through the Okta API

"Instant" is a speed claim with no figure. Report it as removed, and let the
owner decide whether to state a measured one.

Before, `README.md:63`:

> paused rules, deactivated apps

After:

> inactive rules, deactivated apps

The vocabulary table in `docs/claims.md` gives the word for a rule in that
state.

## PRIVACY

### How to work on it

Every sentence in `PRIVACY.md` is a commitment to the people who install the
extension. So the default is to propose wording to the owner and change
nothing.

The exception is a factual correction the session was asked to make, such as a
feature that now reads data the policy says it does not. Apply that, keep the
change as small as the fact allows, and report the old sentence and the new one
side by side.

### The voice

The policy already sounds right, and new sections should match it.
`PRIVACY.md:14-16` is the model: "The extension does store a meaningful amount
of your org's data on your own machine, and some of that data is personal. This
policy describes exactly what, where, for how long, and how to get rid of it."
It speaks to "you", it admits the thing a reader is worried about, and it says
what the reader can do.

`PRIVACY.md:64-67` does the same for writes: "The extension is not read-only.
When you take an action in the panel, it writes to your Okta org."

Lists of what is read, written and stored should be complete and literal. This
is the one surface where a long list is the kind thing to do.

### What to report

- **A hedge.** `PRIVACY.md:167` says the inventory refreshes "roughly every 15
  minutes". Do not reword it. Report it, so the owner can check whether the
  interval is exact and state it flat if it is.
- **A sentence the code may have outgrown.** If a feature you are working on
  reads, writes or stores something the policy does not list, tell the owner in
  the same session.
- **An em dash.** New sentences have none. Existing ones stay until the owner
  approves a rewrite of that passage.
