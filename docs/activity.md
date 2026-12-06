# Activity

Activity answers what happened around one entity, and who or what did it. App, User and Group
pages carry an Activity pane (one labelled part of the page's body), and any event opens an investigation: everything by one actor, in
one request, or in one session. Each view opens on a **picture** that joins the System Log (Okta's record of events, kept 90 days) with
what the panel holds about the org today.

Unfamiliar word? See the [glossary](./README.md#glossary).

## Where the code is

- `src/sidepanel/activity/`: scopes, read plans, sentences, attribution, instrument arithmetic,
  and `digest/` (one pure module per folded fact, meaning related events merged into one entry).
- `src/sidepanel/hooks/useOktaApi/activityOperations.ts`: reads, on the scheduler path (the rate-limited route every Okta call takes).
- `src/sidepanel/components/entityActivity/`: panes, instrument and pictures. The org report is
  `trouble/`, mounted by `users/UsersReportRung.tsx`.

`components/activity/` is the rate-limit Activity bar (the pinned band for running Okta requests,
where a run can be stopped), which is a different feature.

## Reads

- **Every read is bounded.** `since` and `until` are always sent, sorted `DESCENDING`, with
  `limit=1000`. The log's polling mode, where `next` never ends, is never used.
- **The opening read walks the range, up to 3 pages.** When the pane is first on screen
  (`useOwedLoad`, gated on `isActive`, so it does nothing while the tab is hidden), `readActivity`
  reads until the range is read to its
  start or 3 pages (3,000 events, `ACTIVITY_READ_PAGES`) are read. It is one walk (a read that follows Okta's pages to the end of a list) declared with
  `coreApi.withPlan` (the request budget an operation declares before spending it; _Read the System Log_) and stoppable from the activity bar. It reads again
  only when the scope, range or kind changes
  ([ADR-0032](./adr/0032-activity-reads-what-the-range-and-kind-name.md), an architecture decision
  record).
- **Past the cap, one press.** _Read 3 more pages_, cost stated beside it, walks on from the
  cursor where the last walk stopped. It is the only read-older press.
- **A walk ends one of five ways** (`ActivityReadEnd`): `end`, `cap`, `cancelled` (stopped from
  the activity bar, read with `wasCancelled`, never shown as a failure), `failed` (a later page
  failed; what was read stays), and `paused` (the pane went off screen; the owed pages are read
  when it is back). A stop before any page lands is `stopped`.
- **The kind is part of the read.** A chosen kind is sent as its event types (`kindClause`, a
  superset; the panel applies the exact kind after), and choosing one reads again. A refused
  clause falls down the ladder (a fixed order of fallbacks) to a read without it, and `CategoryRead` records who applied the
  kind (`okta` or `panel`, with `no-clause` or `refused`). Who acted,
  _Failed only_ and the brushed window (the time range the reader drags out on the plot) are panel-side and never read again.
- **How far back is a typed fact.** `readFrom` is the oldest moment back to which every event was
  read. Pictures hatch (shade with diagonal lines) before it.
- **A read answers `read`, `forbidden`, `failed`, or `rejected`.** `rejected` is Okta's 400 on
  the filter, which the read ladder answers by re-sending. A 403 is an `EmptyState` that names
  the admin role, never an error banner.
- **Counts follow [claims.md](./claims.md).** While a `next` page exists, the count line says how
  far back the read reaches or which page is being read, and the filter pills (small rounded filter buttons) show no counts.
- **Noise is left out at the source.** `activityReadPlan` sends a refined filter per view (`ne`
  on single-valued fields only), so token-endpoint traffic, a person's own sign-ins, rule
  evaluations and routine provisioning (unless it failed) stay out of the views they would
  drown. A person's About
  is folded, not filtered ([ADR-0031](./adr/0031-activity-reads-less-and-joins-the-org.md)).
- **What the org's filter accepts is learned from evidence** (`systemLogCapabilities.ts`). The
  `requestUri` clause is tried first, and a 400 re-sends without it. A 200 is checked: an org
  authorization server's token event in it teaches `ignored`, other events with none teach
  `accepted`, an empty answer teaches nothing. The store is per origin, memory only, and a read
  that left background traffic out says so (`leftOut: 'background'`).
- **Small reads are presses.** Every picture read beyond the main read is one press with its cost
  stated, through `readLogQueries` (one page per query, one `runOperation`) or a declared walk. An app's assignees cost 1 request per 200 people
  (`listAppAssignees`).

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

`attributeActor` returns an `ActorClass` and the evidence for it, a reason code that the chip's
(the small label naming the actor) tooltip states in words. The first rule that matches wins:

1. **Unbound**: the event's `transaction.id` is a request id this panel recorded for its own
   write this session.
2. **Okta Workflows**: `client.userAgent.rawUserAgent` is `Azuqua`, which Okta Support documents
   for the Okta connector. The actor is the account that authorized the connection
   ([ADR-0030](./adr/0030-activity-attribution-reads-evidence-fields.md)).
3. **API token**: `transaction.detail.requestApiTokenId` is set.
4. **Group rule**: the actor is a `SystemPrincipal` and
   `debugContext.debugData.triggeredByGroupRuleId` is a valid rule id.
5. **Okta**: any other `SystemPrincipal`.
6. **Self**: the actor is the subject of the page. An actor scope has no subject, so nothing in
   it is "self".
7. **Person**: a `User` actor.
8. **Unclassified**: anything else. The type is stated, never guessed.

Attribution never reads `displayMessage` or any other text written for a human.

## Sentences and folds

A sentence is written from the page's viewpoint. It leaves the page's own entity out and keeps
the actor out of the text, since the actor is the chip. Entities are `EntityRef`s and render as
`EntityLink`s. An app is named by `target.alternateId` (its label), never `displayName` (its
catalog type).

Changes fold by what the events share across everything read, not by adjacency
(`digest/changes.ts`). The first match wins:

1. **Request**: two or more events with one `transaction.id`. A `JOB` transaction is an import.
2. **Rule**: two or more events of one type driven by one group rule, on one day.
3. **Sync**: two or more profile updates by Okta itself on one day.
4. **Repeat**: three or more events of one type, actor, outcome and reason on one day.

A fold's count is the events read, never a job's size, and a fold never says one event caused
another.

Sign-ins fold into facts (`digest/signIns.ts`): events sharing a root session, a session or a
request id (joined transitively) are one sign-in. Background clients (`digest/background.ts`)
are shown by exception: a check breaks out only when it failed, was refused by policy, or came
from an address, place or device that is not the client's most common one.

## The instrument

One shared plot over lanes of marks (span, point, tick, change).

- **The selection** answers "what happened here". It is a **stop**: one mark, or a
  **cluster** of marks on one lane too close to tell apart. A cluster starts at its oldest mark
  and takes every later mark whose centre is within 8px of the anchor's
  (`INSTRUMENT_CLUSTER_PX`); a span is always a stop of its own. `StopReadout` shows the stop in
  full, a cluster's events first eight, then _Show N more_.
- **The playhead** answers "what was true then". Selecting a stop puts it on the stop's newest
  mark. A press in empty plot moves it, snapped to five minutes, and clears the selection
  (**free time**), where the readout offers the nearest stop either side and, inside the unread part, _Read 3 more pages_.

A press reaches 12px by mouse and 20px by touch (`INSTRUMENT_HIT_PX`). The nearest stop wins,
a tie to the newer. The plot is one slider and one tab stop (one point the Tab key lands on; ←/→ previous or next stop,
Shift+←/→ an hour, Page Up/Down a day), and a screen reader gets a table of every mark.

**Every picture opens with a selection**, pinned per window, so a read made from the readout
never moves it. While the opening walk lands pages, the opening follows each page
(`usePictureSelection`'s `settling`) until the reader selects something.

**Picture and list stay in step** (`ActivityFocus`). The list marks the selected row
(`aria-current`), and opening a row selects it on the picture. Neither scrolls on its own:
_Show in list_ and _Show on picture_ do, and _Only this day in the list_ narrows the list to
the selection's day. The scroll margin is `--header-h` plus `--strip-h`.

## Pictures

Each states only what was read, and withholds (declines to claim, naming the absence and its reason) where it cannot.

| View                | Picture                                                                                                                                                                                                                                 | Opens on                                                                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| A person, Sign-ins  | Devices and sign-ins: background clients as stretches. "No checks between" only inside a stretch whose checks were read; "two places within minutes" as a finding.                                                                      | A "two places" sign-in, else one needing attention, else the latest                                                                       |
| A person, About     | Access rewind: _Groups at_ and _Apps at_ lists around the selected change. Withheld when today's list has not loaded, the moment is older than the read reaches, or the changes disagree with today's list.                             | The latest group or app change, else the latest account change; _Before the latest change_ jumps a minute before it with nothing selected |
| A person, Done by   | What they changed, in _People_, _Groups_, _Apps_ and _Rules, policies and settings_ lists. A group's member count comes from the org snapshot (the background's saved copy of the org's groups, apps and rules), with when it was read. | The latest action                                                                                                                         |
| A group             | Who came in and who left, by cause, per five minutes, and who was added and removed three or more times (`IN_AND_OUT_MIN`). Counts are moves read, never the group's size.                                                              | The latest move                                                                                                                           |
| An app              | Who has it and who uses it: the window's sign-ins against the assignee list. "Not seen opening it" is stated against the stretch the sign-ins covered, never as "never used".                                                           | The latest refusal once sign-ins are read, else the latest sign-in, else the latest change                                                |
| Users tab (the org) | Who was refused or locked out today, per fifteen minutes, and what two or more share (address, reason, device, a password change in the hour before). Never a cause.                                                                    | The busiest fifteen minutes                                                                                                               |

A moment is a stretch of time, and every list around it reads that one stretch: held before it,
held after it, changed inside it.

A history list (`HistoryList`) shows eight rows then _Show N more_, with pills only where one
narrows the list (above six rows, and for a moment's own change however short). A
history row (`HistoryRow`) states one fact from the events read, in order: the net change made here (_Removed here_ or _Added here_), else _Changed back here_, else the next change after
the moment, else the last one before it, else _No change read since_ the oldest moment read. It
never says why the person had the group or whether a rule would place someone else in it.

**The new-hire job.** About's _Latest group removals_ selects the **newest run of group
removals** (`latestRemovalRun`): the newest group removal read and every earlier one with no
quiet longer than an hour (`REMOVAL_RUN_GAP_MS`) between removals. A group added in the middle
neither ends nor joins the run. Every removed group in the run reads _Removed here_ however many
stops the plot draws them as, and the _Removed here_ pill then _Select all shown_ puts exactly
those groups in the selection for _Add to groups_. When the oldest removal is within the hour of
the oldest change read, the readout says the run is listed only from there and offers _Read 3
more pages_. With no group removal read, the jump is not offered. Home has no row for this job;
the row it had is in `features-plan.md`.

A person's three views stay mounted once chosen, so switching back reads nothing, and only the
view on screen is active. Investigations (pivots) keep the lanes-by-actor timeline, whose brush
narrows the list.

## Data handling

Events stay in memory for the session only. They are never persisted, cached, exported or
logged. Details are in `docs/security.md` §7.
