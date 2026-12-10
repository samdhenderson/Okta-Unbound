# Activity

Activity answers what happened around one entity, and who or what did it. App, User and Group
pages carry an Activity pane, and any event opens an investigation: everything by one actor, in
one request, or in one session. Each view opens on a **picture** that joins the System Log (Okta's record of events, kept 90 days) with
what the panel holds about the org today.

Unfamiliar word? See the [glossary](./README.md#glossary).

## Where the code is

- `src/sidepanel/activity/`: scopes, read plans, sentences, attribution, outcome and tiers, the
  filter model, saved views, histogram and instrument arithmetic, and `digest/` (one pure module per folded fact).
- `src/sidepanel/hooks/useOktaApi/activityOperations.ts`: reads, on the scheduler path.
- `src/sidepanel/components/entityActivity/`: the pane, filter bar, list, detail sheet, histogram,
  instrument and pictures. `EntityActivitySection.tsx` wires one entity's pane for the User, Group
  and App rungs. The org report is `trouble/`, mounted by `users/UsersReportRung.tsx`.

`components/activity/` is the rate-limit Activity bar (the pinned band for running Okta requests), a different feature.

## Reads

- **Every read is bounded.** `since` and `until` are always sent, sorted `DESCENDING`, with
  `limit=1000`. The log's polling mode, where `next` never ends, is never used.
- **The opening read walks the range, up to 3 pages.** When the pane is first on screen
  (`useOwedLoad`, gated on `isActive`), `readActivity`
  reads until the range is read to its start or 3 pages (3,000 events, `ACTIVITY_READ_PAGES`) are
  read. It is one walk declared with `coreApi.withPlan` (_Read the System Log_) and stoppable from the activity bar. It reads again only when the scope, range or kind changes
  ([the reads decision](./adr/0032-activity-reads-what-the-range-and-kind-name.md), an architecture decision record).
- **Past the cap, one press.** _Read 3 more pages_, its cost in the title, walks on from where the
  last walk stopped. It is the only read-older press.
- **A walk ends one of five ways** (`ActivityReadEnd`): `end`, `cap`, `cancelled` (stopped from
  the activity bar, never shown as a failure), `failed` (a later page failed; what was read
  stays), and `paused` (the pane went off screen; the owed pages are read when it is back). A stop
  before any page lands is `stopped`.
- **Two choices read again: the range, and exactly one included kind** (`categoryOf`). The kind
  is sent as its event types (`kindClause`, a superset; the panel applies the exact kind after).
  A refused clause falls down the ladder to a read without it, and
  `CategoryRead` records who applied the kind (`okta` or `panel`, with `no-clause` or `refused`).
  Every other choice (a second or excluded kind, any other facet, the lenses, the search and the
  selected window) narrows what was read and never reads again. A control that reads again
  carries the refresh glyph and its cost in its `title`.
- **How far back is a typed fact.** `readFrom` is the oldest moment to which every event was read. Pictures and the histogram hatch before it.
- **A read answers `read`, `forbidden`, `failed`, or `rejected`** (Okta's 400 on the filter,
  answered by re-sending). A 403 is an `EmptyState` naming the admin role, never an error banner.
- **Counts follow [claims.md](./claims.md).** While a `next` page exists, the status line says how
  far back the read reaches or which page is being read. The facet panel, the Kind toggles and
  the histogram's `refused` toggle show a number only when the whole range was read; before that
  they show the name alone.
- **Noise is left out at the source.** `activityReadPlan` sends a refined filter per view (`ne`
  on single-valued fields only), so token-endpoint traffic, a person's own sign-ins, rule
  evaluations and routine provisioning (unless it failed) stay out of the views they would drown. A person's About
  is folded, not filtered ([the less-reading decision](./adr/0031-activity-reads-less-and-joins-the-org.md)).
- **What the org's filter accepts is learned from evidence** (`systemLogCapabilities.ts`). The
  `requestUri` clause is tried first, and a 400 re-sends without it. A 200 is checked: an org
  authorization server's token event in it teaches `ignored`, other events teach `accepted`, an
  empty answer teaches nothing. The store is per origin, memory only, and a read that left
  background traffic out says so (`leftOut: 'background'`).
- **Small reads are presses.** Every picture read beyond the main read is one press with its cost
  stated, through `readLogQueries` (one page per query, one `runOperation`) or a declared walk. An
  app's assignees cost 1 request per 200 people (`listAppAssignees`).

## Scopes

| Scope          | Filter                                                                     | Viewpoint                             |
| -------------- | -------------------------------------------------------------------------- | ------------------------------------- |
| `app`          | `target.id eq` + `application.` / `group.application_assignment.` families | app                                   |
| `user-about`   | `target.id eq` + membership, app membership, lifecycle, account, factors   | user                                  |
| `user-signins` | `actor.id eq` + `user.session.`, `user.authentication.`, account lock      | user                                  |
| `user-doneby`  | `actor.id eq`, the person's own sign-ins left out                          | actor                                 |
| `actor`        | `actor.id eq`                                                              | actor                                 |
| `group`        | `target.id eq`                                                             | group                                 |
| `transaction`  | `transaction.id eq`                                                        | actor                                 |
| `session`      | `authenticationContext.externalSessionId eq`                               | actor                                 |
| `ip`           | `client.ipAddress eq`                                                      | no surface (place on screen) opens it |

Entity ids must match `^[A-Za-z0-9]+$`, and transaction and session ids must match
`^[A-Za-z0-9._@:-]+$`. An `ip` value must be hex digits, dots and colons with at least one dot
or colon. An id that fails its pattern is refused before it is interpolated.

## Who did it

`attributeActor` returns an `ActorClass` and the evidence for it, a reason code that the detail
sheet states in words. A row names the class by glyph and word on its second line. The first
rule that matches wins:

1. **Unbound**: the event's `transaction.id` is a request id this panel recorded for its own
   write this session.
2. **Okta Workflows**: `client.userAgent.rawUserAgent` is `Azuqua`. The actor is the account that
   authorized the connection
   ([the attribution decision](./adr/0030-activity-attribution-reads-evidence-fields.md)).
3. **API token**: `transaction.detail.requestApiTokenId` is set.
4. **Rule**: the actor is a `SystemPrincipal` and
   `debugContext.debugData.triggeredByGroupRuleId` is a valid rule id.
5. **Okta**: any other `SystemPrincipal`.
6. **Self**: the actor is the subject of the page. An actor scope has no subject, so nothing in
   it is "self".
7. **Person**: a `User` actor.
8. **Unclassified**: anything else. The type is stated, never guessed.

Attribution never reads `displayMessage` or any other text written for a human.

## Outcome, rank and sentences

`outcomeClassOf` reads `outcome.result` once: **Refused** is `FAILURE` or `DENY`, **Succeeded** is
`SUCCESS` or `ALLOW`, any other value is `other` (printed as Okta's word), and no result is absent,
which counts as landed. Every surface asks that one function, so a denied event is refused in the
list, folds, filters and pictures alike. Background-client checks are the exception: a denial
there is the policy's answer, carried separately.

`eventTiers.ts` ranks an event type: tier 1 is what an admin reads first (lockouts, factor resets,
privilege changes), tier 3 is routine (token grants, rule evaluations), tier 2 the rest. A refused event is always tier 1. A row's rank
follows: **Refused**, **Notable** for a landed tier-1 event, routine for tier 3. Rank is also spoken (the accessible name begins `Refused.` or `Notable.`), never paint alone.

A sentence is written from the page's viewpoint and leaves the page's own entity out; the actor
is on the row's second line. A refused row says what was attempted (`Adding Priya to Finance`) where a template states it. Entities render as `EntityLink`s. An app is named by `target.alternateId` (its label), never `displayName` (its
catalog type). A fact the log did not carry reads _Not logged_.

## Folds

Changes fold by what the events share, not by adjacency (`digest/changes.ts`). The first match
wins:

1. **Request**: two or more events with one `transaction.id`. A `JOB` transaction is an import.
2. **Rule**: two or more events of one type driven by one group rule, on one day.
3. **Sync**: two or more profile updates by Okta itself on one day.
4. **Repeat**: three or more events of one type, actor, outcome class and reason on one day.

The row says what the fold shares: _Same request_, _Same import job_, _Same rule, same day_, _Okta,
same day_, _Repeated, same day_. Folds are built over everything the filters let through, then revealed fifty entries at a time.

A fold's headline is the first that applies (`digest/foldHeadline.ts`):

1. The newest refused tier-1 event, else the newest tier-1 event (the row then wears the Notable
   mark), each followed by `, and N more`.
2. A count of the most-refused type, written from the attempt.
3. For a sync, `Profile updated by Okta N times`.
4. A count of the type holding a strict majority of the landed events.
5. `N changes` and what they share (`in one request`, `in one import job`, `in one rule on one
day`, `in one day`).

A count states only events that share the group or app the sentence names. It is the events read,
never a job's size, and a fold never says one event caused another. Its second line gives what it
shares, a shared actor, `N events read`, the refused count (unless the headline says it) and
Okta's reason when every refusal gives one.

Sign-ins fold into facts (`digest/signIns.ts`): events sharing a root session, a session or a
request id (joined transitively) are one sign-in. Background clients are shown by exception: a
check breaks out only when it failed, was refused by policy, or came from an address, place or
device that is not the client's most common one.

## Filters and saved views

The bar holds the search field, the range, a Filters toggle and the view pills.

- **Search** is a trimmed, case-insensitive substring match over the events read: the sentence,
  the actor's and targets' names, logins and ids, the type, Okta's reason, and the address, city
  and country. It never reaches Okta and is never stored.
- **Facets** are Actor, Person, Group, App, Kind, Event type, Outcome, Source IP and Country. A
  value is included or excluded; facets combine with AND, values within one with OR, and exclude
  wins. An event with no value on a facet fails an include and passes an exclude. Chips under the
  bar show and remove what is in force.
- **Views**: three built-in pills, _Refused_, _Admin changes_ (people's changes of access,
  lifecycle, account, factors, settings, rules and policies, leaving out routine events) and
  _Sign-in trouble_ (refused sign-ins, lockouts, denied pushes, MFA bypass attempts), then the
  reader's saved views. _Sign-in trouble_ sets the kind, so it reads again.
- **Saved views** keep a filter set and a range under the org: enums, the range, and entity ids
  and event types that pass the id patterns, never a name, the search, an address, a country, the
  window or an event. A view's name is built from its chips when drawn. Each surface also
  remembers its last range, lens, kind, outcome and actor-class choices, with no ids, for 30 days.
  Caps and reasoning: [the saved views decision](./adr/0036-activity-saved-views-store-enums-and-ids.md)
  and [security.md](./security.md) §7.
- **`/`** inside the pane focuses search.

## The status line and the list

One line above the list says what was read: `1,204 events since Dec 2` when the range is read to
its start, `1,000 events · reading page 2` during a walk, `3,000 events read · back to Dec 6,
09:02` with _Read 3 more pages_ when it stopped short. A filter makes it `12 of 3,000 events`. A
separate screen-reader line speaks the read's count, so typing in search announces nothing.

A row has the mark, the sentence and time, then the actor, the place and, for an event no template
states, the raw type. The list is one tab stop: arrows or `j`/`k` move, `Home`/`End` jump, `→`/`←`
open and close a fold.

## The detail sheet

An opened event docks a sheet at the pane's foot, a section named by its sentence and not a dialog, so the list
stays usable and the arrow keys step it. It states what happened and when, the outcome and
reason, the actor and the evidence for its class, the targets, the source, Okta's verdicts and,
collapsed, the ids, pivots and raw type; a section the event did not carry is left out. A pressed value offers _Only this_, _Exclude_, _Open_ or _Open in Okta_ (where the id and the validated org origin allow), then _Copy_. A fold opens on its lead event.

The pivots are _This request's events_, _This session's events_ and the actor's events, never the
one the pane already is. An investigation opens at the range of the pane it came from.

## The histogram

Investigations, which have no picture, draw a histogram over the list. User, Group and App panes keep their pictures; the instrument is unchanged.

Events are binned on a ladder of sizes, five minutes to a day, from the window's start. Bars stack
landed and refused, and a diamond marks a tier-1 event. The scale is on the axis (`40 per hour`). The unread part is hatched, and a bucket that touches it has no bar and no number. It
draws what the other filters let through.

Pressing or dragging a range, or choosing one by key, sets the **Window** filter and narrows the
list. _Zoom to selection_ re-bins a range already read and reads nothing; a range touching the
unread part offers _Read 3 more pages_. The plot is one slider, with a table of every bucket for a
screen reader.

## The instrument

One shared plot over lanes of marks (span, point, tick, change).

- **The selection** answers "what happened here". It is a **stop**: one mark, or a
  **cluster** of marks on one lane too close to tell apart. A cluster starts at its oldest mark
  and takes every later mark whose centre is within 8px of the anchor's
  (`INSTRUMENT_CLUSTER_PX`); a span is always a stop of its own. `StopReadout` shows the stop in
  full, a cluster's events first eight, then _Show N more_.
- **The playhead** answers "what was true then". Selecting a stop puts it on the stop's newest
  mark. A press in empty plot moves it, snapped to five minutes, and clears the selection
  (**free time**); the readout offers the nearest stop either side and, inside the unread part,
  _Read 3 more pages_.

A press reaches 12px by mouse and 20px by touch (`INSTRUMENT_HIT_PX`); the nearest stop wins, a
tie to the newer. The plot is one slider and one tab stop (←/→ previous or next stop, Shift+←/→ an
hour, Page Up/Down a day), and a screen reader gets a table of every mark.

**Every picture opens with a selection**, pinned per window, so a read from the readout never
moves it. While the opening walk lands pages, it follows each page (`settling`) until the
reader selects something.

**Picture and list stay in step** (`ActivityFocus`). The list marks the selected row
(`aria-current`), and opening a row selects it on the picture. Neither scrolls on its own:
_Show in list_ and _Show on picture_ do, and _Only this day in the list_ sets the Window to the
selection's day.

## Pictures

Each states only what was read, and withholds (names the absence and its reason) where it cannot.

| View                | Picture                                                                                                                                                                                                     | Opens on                                                                                                                                  |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| A person, Sign-ins  | Devices and sign-ins: background clients as stretches. "No checks between" only inside a stretch whose checks were read; "two places within minutes" as a finding.                                          | A "two places" sign-in, else one needing attention, else the latest                                                                       |
| A person, About     | Access rewind: _Groups at_ and _Apps at_ lists around the selected change. Withheld when today's list has not loaded, the moment is older than the read reaches, or the changes disagree with today's list. | The latest group or app change, else the latest account change; _Before the latest change_ jumps a minute before it with nothing selected |
| A person, Done by   | What they changed, in _People_, _Groups_, _Apps_ and _Rules, policies and settings_ lists. A group's member count comes from the org snapshot, with when it was read.                                       | The latest action                                                                                                                         |
| A group             | Who came in and who left, by cause, per five minutes, and who was added and removed three or more times (`IN_AND_OUT_MIN`). Counts are moves read, never the group's size.                                  | The latest move                                                                                                                           |
| An app              | Who has it and who uses it: the window's sign-ins against the assignee list. "Not seen opening it" is stated against the stretch the sign-ins covered, never as "never used".                               | The latest refusal once sign-ins are read, else the latest sign-in, else the latest change                                                |
| Users tab (the org) | Who was refused or locked out today, per fifteen minutes, and what two or more share (address, reason, device, a password change in the hour before). Never a cause.                                        | The busiest fifteen minutes                                                                                                               |

A moment is a stretch of time, and every list around it reads that one stretch: held before it,
held after it, changed inside it.

A history list (`HistoryList`) shows eight rows then _Show N more_, with pills only where one narrows it (above six rows, and for a moment's own change however short). A history row
(`HistoryRow`) states one fact from the events read, in order: the net change made here (_Removed
here_ or _Added here_), else _Changed back here_, else the next change after the moment, else the
last one before it, else _No change read since_ the oldest moment read. It never says why the
person had the group or whether a rule would place someone else.

**The new-hire job.** About's _Latest group removals_ selects the **newest run of group
removals** (`latestRemovalRun`): the newest removal read and every earlier one with no quiet
longer than an hour (`REMOVAL_RUN_GAP_MS`) between removals. A group added in the middle neither
ends nor joins the run. Every removed group in the run reads _Removed here_ however many stops the
plot draws them as, and the _Removed here_ pill then _Select all shown_ puts exactly those groups
in the selection for _Add to groups_. When the oldest removal is within the hour of the oldest
change read, the readout says the run is listed only from there and offers _Read 3 more pages_.
With no group removal read, the jump is not offered. Home has no row for this job; the row it had
is in `features-plan.md`.

A person's three views stay mounted once chosen, so switching back reads nothing, and only the
view on screen is active. The App rung mounts the same section as the Group and User rungs and
keeps it mounted while hidden, so a read survives a move between Access and Activity, and Refresh
reads an opened pane again.

## Data handling

Events stay in memory for the session only, never persisted, cached, exported or logged. Each is
turned into an item once: a new page derives only its own events, an event repeated across a page
boundary is kept once (by `uuid`), and items are derived again only when the viewpoint or subject
changes or a request id's recorded status flips. Only the saved views reach disk, and they hold no
event and nothing typed. Details are in [security.md](./security.md) §7.
