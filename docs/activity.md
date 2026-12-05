# Activity

What happened around one entity: who or what did it, and when. App, User and
Group pages carry an Activity pane, and any event opens investigations: everything
by one actor, in one request, or in one session. Each view opens on a **picture**
that joins the log with what the panel holds about the org today, and the Users
tab carries an org-wide report of who was refused or locked out today, on a page
of its own opened from the search's strip. Read this
before you change a scope, a read, an attribution rule, a sentence, a fold, the
instrument or a picture.

## Where the code is

| Layer                              | Path                                                                                                 |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Scopes and filters                 | `src/sidepanel/activity/activityScope.ts`                                                            |
| Who did it                         | `src/sidepanel/activity/actorAttribution.ts`                                                         |
| Sentences per viewpoint            | `src/sidepanel/activity/activitySentences.ts`                                                        |
| Items, days                        | `src/sidepanel/activity/activityItems.ts`                                                            |
| Read plans and small queries       | `src/sidepanel/activity/activityReadPlan.ts`                                                         |
| What each org's filter accepts     | `src/sidepanel/activity/systemLogCapabilities.ts`                                                    |
| Facts folded from events           | `src/sidepanel/activity/digest/` (one module per fact; pure)                                         |
| The instrument's arithmetic        | `src/sidepanel/activity/instrument.ts`                                                               |
| Stops, hit test, keys              | `instrumentStops.ts`, `instrumentKeys.ts` (same folder)                                              |
| The instrument                     | `src/sidepanel/components/entityActivity/ActivityInstrument.tsx`                                     |
| Picture and list in step           | `ActivityFocus.ts`, `useActivityFocusValue.ts`, `StopReadout.tsx` (same folder)                      |
| History lists                      | `HistoryList.tsx`, `HistoryRow.tsx`; About's rows in `about/aboutHistory.ts`                         |
| Pictures                           | `entityActivity/{signIns,about,doneBy,groupFlow,appUse}/`                                            |
| Org report (refused or locked out) | `entityActivity/trouble/`, mounted by `users/UsersReportRung.tsx`                                    |
| Windows, filters, timeline buckets | `src/sidepanel/activity/activityWindow.ts`, `activityFilters.ts`, `activityBuckets.ts` (same folder) |
| This panel's writes                | `src/sidepanel/activity/recordedRequestIds.ts`                                                       |
| Reads (scheduler path)             | `src/sidepanel/hooks/useOktaApi/activityOperations.ts`                                               |
| Read state                         | `src/sidepanel/components/entityActivity/useEntityActivity.ts`                                       |
| Category, lessons, how far back    | `src/sidepanel/activity/activityReadState.ts`                                                        |
| A pane's filters, the read press   | `useActivityPaneFilters.ts`, `ReadMorePress.tsx` (same folder as read state)                         |
| One wired pane (User, Group)       | `src/sidepanel/components/entityActivity/EntityActivitySection.tsx`                                  |
| Investigations                     | `ActivityPivotStack.tsx`, `ActivityQueryView.tsx` (same folder)                                      |

`components/activity/` is the rate-limit Activity bar, which is a different feature.

## Reads

- **Every read is bounded.** `since` and `until` are always sent, sorted
  `DESCENDING`, with `limit=1000`. The log's polling mode, where `next` never ends,
  is never used.
- **The opening read walks the range, up to 3 pages.** When the pane is first on
  screen (`useOwedLoad`, gated on `isActive`), `readActivity` reads page after
  page until the range is read to its start or 3 pages (3,000 events,
  `ACTIVITY_READ_PAGES`) are read: one walk declared with `coreApi.withPlan`
  (_Read the System Log_), stoppable from the activity bar. Each page is drawn as
  it lands, and the count line says which page of how many. It reads again only
  when the scope, range or kind changes. See ADR
  [0032](./adr/0032-activity-reads-what-the-range-and-kind-name.md).
- **Past the cap, one press.** _Read 3 more pages_, cost stated beside it, walks
  on from the cursor where the last walk stopped. It is the only read-older press
  — the list's foot, a picture's readout and About's withheld lists all offer it.
- **A walk ends one of five ways** (`ActivityReadEnd`): `end` (read to the
  start), `cap`, `cancelled` (stopped from the activity bar — the scheduler marks
  the rejected request `cancelled`, read with `wasCancelled`, so a stop is never
  shown as a failure), `failed` (a later page failed; what was read stays), and
  `paused`. A walk checks between pages that its pane is on screen and current;
  off screen it ends `paused`, and the pages it owes are read when the pane is
  back. A stop before any page lands is its own state, `stopped`.
- **The kind is part of the read.** A chosen kind is sent as its event types
  (`kindClause`, a superset built from the sentence tables; the panel applies the
  exact kind after). Choosing one reads again, and the control says so. A
  refused clause walks the ladder down to a read without it, and the kind is
  picked out of what was read; the state says which (`CategoryRead`: `okta`, or
  `panel` with `no-clause` or `refused`), and the count line says so when it was
  the panel. _Other_ has no clause. Who acted, _Failed only_ and the brushed
  window are panel-side: they narrow what was read and never read again.
- **How far back is a typed fact.** `readFrom` is the oldest moment back to which
  every event was read: the window's start once read to it, else the oldest
  event of the last page (before any kind is applied). Pictures hatch before it.
- **The answer has three values.** A read returns `read`, `forbidden` or `failed`.
  A 403 is an `EmptyState` that names the admin role, never an error banner.
- **Counts follow `docs/claims.md`.** While a `next` page exists, the count line
  says how far back the read reaches ("N read, newest first, back to …"), or
  which page is being read, and the filter pills show no counts. The timeline hatches
  the unread span as _Not read_.
- **Noise is left out at the source.** `activityReadPlan` sends a refined filter
  per view (`ne` on single-valued fields only): Sign-ins leaves out token-endpoint
  traffic (a desktop agent's background check is five events every five minutes),
  Done by leaves out the person's own sign-ins, a group leaves out rule
  evaluations, an app leaves out routine provisioning unless it failed. A person's
  About is folded, not filtered. See ADR [0031](./adr/0031-activity-reads-less-and-joins-the-org.md).
- **What the org's filter accepts is learned from evidence.** The `requestUri`
  clause is tried first. A 400 re-sends the read without that clause; only if that
  answers is the clause learned as `rejected`, and if it is refused too the plain
  read is sent and nothing is learned. A 200 is checked, not trusted:
  an org authorization server's token event in it teaches `ignored`, other events
  with none teach `accepted`, and an empty answer teaches nothing.
  The store is per origin and memory only. A read that left background traffic
  out says so (`leftOut: 'background'`).
- **Small reads are presses.** Every picture read beyond the main read is one press
  with its cost stated, through `readLogQueries` (one page per query, one
  `runOperation`) or a declared walk: a day of background check-ins (only the
  part of the day still unread), an app's sign-ins for the window, who an app is
  assigned to (`listAppAssignees`, 1 request per 200 people), which apps a group
  grants (`listGroupApps`), and the org's refusals and lockouts today (each
  further read moves the window's end back to the oldest event read).

## Scopes

| Scope          | Filter                                                                     | Viewpoint |
| -------------- | -------------------------------------------------------------------------- | --------- |
| `app`          | `target.id eq` + `application.` / `group.application_assignment.` families | app       |
| `user-about`   | `target.id eq` + membership, app membership, lifecycle, account, factors   | user      |
| `user-signins` | `actor.id eq` + `user.session.`, `user.authentication.`, account lock      | user      |
| `user-doneby`  | `actor.id eq`, the person's own sign-ins left out                          | actor     |
| `actor`        | `actor.id eq`                                                              | actor     |
| `group`        | `target.id eq`                                                             | group     |
| `transaction`  | `transaction.id eq`                                                        | actor     |
| `session`      | `authenticationContext.externalSessionId eq`                               | actor     |

Entity ids must match `^[A-Za-z0-9]+$`, and transaction and session ids must
match `^[A-Za-z0-9._@:-]+$`. An id that fails its pattern is refused before it is
interpolated.

## Who did it

`attributeActor` returns an `ActorClass` and the evidence for it. The evidence is
a reason code, and the chip's tooltip states it in words. The first rule that
matches wins:

1. **Unbound**: the event's `transaction.id` is a request id this panel recorded
   for its own write this session.
2. **Okta Workflows**: `client.userAgent.rawUserAgent` is `Azuqua`. Okta Support
   documents this for the Okta connector. The actor is the account that
   authorized the connection. See ADR [0030](./adr/0030-activity-attribution-reads-evidence-fields.md).
3. **API token**: `transaction.detail.requestApiTokenId` is set.
4. **Group rule**: the actor is a `SystemPrincipal` and
   `debugContext.debugData.triggeredByGroupRuleId` is a valid rule id.
5. **Okta**: any other `SystemPrincipal`.
6. **Self**: the actor is the subject of the page. An actor scope has no subject,
   so nothing in it is "self".
7. **Person**: a `User` actor.
8. **Unclassified**: anything else. The type is stated, never guessed.

Attribution never reads `displayMessage` or any other text written for a human.

## Sentences and folds

A sentence is written from the page's viewpoint. It leaves the page's own entity
out and keeps the actor out of the text: the actor is the chip. Entities are
`EntityRef`s and render as `EntityLink`s. An app is named by `target.alternateId`
(its label), never `displayName` (its catalog type).

Changes fold by what the events share across everything read, not by adjacency
(`digest/changes.ts`); the first match wins:

1. **Request**: two or more events with one `transaction.id`. A `JOB`
   transaction is an import.
2. **Rule**: two or more events of one type driven by one group rule, on one day.
3. **Sync**: two or more profile updates by Okta itself on one day.
4. **Repeat**: three or more events of one type, actor, outcome and reason on one
   day.

A fold's count is the events read, never a job's size, and a fold never says one
event caused another.

Sign-ins fold into facts (`digest/signIns.ts`): one sign-in joined by
`rootSessionId`, then the session, then `transaction.id`, with its result, the
apps opened, refusals, factors, place, device and risk. Background clients
(`digest/background.ts`) are separated before the join and shown by exception:
a check breaks out only when it failed, was refused by policy, or came from an
address, place or device that is not the client's most common one.

## The instrument

One shared plot over lanes of marks (span, point, tick, change). It answers two
questions with two things:

- **The selection** answers "what happened here". What can be selected is a
  **stop**: a glyph as drawn — one mark, or a **cluster** of marks on one lane
  too close to tell apart at the plot's width. Clustering is anchored: a stop
  starts at its oldest mark and takes every later mark whose centre is within
  8px of the anchor's (`INSTRUMENT_CLUSTER_PX`); a span is always a stop of its
  own. A cluster draws as a stack with its count where it fits. The selected
  stop reads in full under the plot (`StopReadout`): one event as the list's own
  row, a cluster as a heading (_12 changes, Thu, Dec 3, 09:02 AM to 09:03 AM_)
  and its events, first eight then _Show N more_; facts the list does not hold
  as each mark's words.
- **The playhead** answers "what was true then". Selecting a stop puts it on the
  stop's newest mark; a press in empty plot moves it, snapped to five minutes,
  and clears the selection (**free time**). In free time the readout says
  nothing is marked there, or names the stretches covering it, and offers the
  nearest stop either side; inside the unread part it says that instead, with
  _Read 3 more pages_.

A press reaches 12px by mouse and 20px by touch (`INSTRUMENT_HIT_PX`), in the
lane under the pointer first; on the axis band, every lane. The nearest stop
wins; a tie goes to the newer. Hover rings a stop and names it on the peek line
— never a tooltip, never a read, and not announced.

The plot is one slider and one tab stop. ←/→ select the previous or next stop
(a cluster is one press), Shift+←/→ move an hour, Page Up/Down a day, Home/End
the ends — all in free time unless they land exactly on a stop. Enter goes into
the readout; Escape there returns to the plot with the selection kept, and
Escape on the plot clears it. The slider's value names the playhead, the
selection and its place (_Stop 14 of 31_). Each lane hatches what was not read
for it and says _Not read_; a legend names each shape and colour in words; a
screen reader gets a table of every mark. Gridlines are every three hours up to
two days, daily up to 14, weekly beyond.

**Every picture opens with a selection** (the table below), pinned per window:
a read made from the readout never moves it. While the opening walk is still
landing pages the opening follows each page (`usePictureSelection`'s
`settling`) until the reader selects something; a reader's selection is never
moved by a page. _Jump_ buttons set the selection, not just the time.

**Picture and list stay in step** (`ActivityFocus`). The list marks the row
holding the selection (`aria-current`, highlighted); a row under the pointer or
focus rings its stop with a dashed hairline; opening a row selects it on the
picture. Neither scrolls on its own: _Show in list_ reveals the row, scrolls it
below the sticky bands and focuses its header (or, when the filters hide it,
says so with _Clear filters_); _Show on picture_ in an opened row does the
reverse. _Only this day in the list_ narrows the list to the selection's day
(the _Day:_ chip clears it). A pane with a picture offers no timeline toggle:
the picture draws every fact once. The scroll margin is
`--header-h` plus `--strip-h` (0 until the docked strip publishes it).

## Pictures

Each states only what was read, and withholds with a reason where it cannot:

| View                | Picture                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Opens on                                                                                                                                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A person, Sign-ins  | Devices and sign-ins: background clients as stretches with where from; "no checks between" only inside a stretch whose checks were read; "two places within minutes" as a finding.                                                                                                                                                                                                                                                                                                                                                  | A "two places" sign-in, else one needing attention, else the latest                                                                                                                               |
| A person, About     | Access rewind: around the selected change, _Groups at_ and _Apps at_ history lists — each group or app held just before or after it, or today, marked then and today, tickable into the selection. Withheld when today's list has not loaded, the moment is older than the read reaches, or the changes disagree with today's list.                                                                                                                                                                                                 | The latest group or app change, else the latest account change; _Before the latest change_ jumps a minute before it with nothing selected; _Latest group removals_ selects the newest run of them |
| A person, Done by   | What they changed, by what it changed; under it _People_, _Groups_, _Apps_ and _Rules, policies and settings_ history lists of what the events name (each with its changes, those not completed, and the latest), what the selected stop names first under _Named here_. People, groups and apps tick; a group rule or policy opens, a policy rule (no page) is plain. A group's member count comes from the org snapshot with when it was read; the apps a group grants are one read, stated as today's, each an `EntityLink`.     | The latest action                                                                                                                                                                                 |
| A group             | Who came in and who left, by cause (rule, person, import/automation/Okta), gathered per five minutes. Under it, _Moved in or out on {day}_ lists the playhead's day one row per cause (a rule or person an `EntityLink`, a class of actor plain; not tickable; a rule the snapshot does not hold reads _Rule name not loaded_ by id), and _In and out more than once_ lists who was added and removed three or more times in all, one tickable person row each with their last move. Counts are moves read, never the group's size. | The latest move                                                                                                                                                                                   |
| An app              | Who has it and who uses it: the window's sign-ins and the assignee list, set against each other as _Assigned, not seen opening it {stretch}_ (each row saying whether it is assigned directly or through a group; an app username Okta did not send reads _Username not sent_ by id), _Opened it, not assigned today_ and _Refused, not assigned today_ history lists, one tickable person row each. "Not seen opening it" is stated against the stretch the sign-ins covered, never as "never used".                               | The latest refusal once sign-ins are read, else the latest sign-in, else the latest change                                                                                                        |
| Users tab (the org) | Who was refused or locked out today, as people per fifteen minutes, and what two or more share (address, reason, device, a password change in the hour before). Never a cause. Starts over when the tab or org changes.                                                                                                                                                                                                                                                                                                             | The busiest fifteen minutes                                                                                                                                                                       |

A moment is a stretch of time, and every list around it reads that one
stretch: held before it, held after it, changed inside it. A change is made
_here_ because of when it happened, on every list, never because of which lane
or which pixel cluster was pressed — an app unassigned inside a groups stop's
stretch reads _Unassigned here_ on the Apps list.

A history list (`HistoryList`) is the list-controls pattern: a heading, a count
row with _Select_ and _Select all shown_ where its kind ticks into the selection,
pills (only where one narrows the list: above six rows, and for a moment's own
change however short the list, so _Removed here_ is one press away whenever
other rows sit beside it), eight rows then _Show N more_. A new
moment starts it over. A list with no rows draws its heading and why. A
history row (`HistoryRow`) names the person, group, app or rule as an
`EntityLink` on the row's primary line (plain text where it has no page). On
About's lists it marks the row then and today with glyphs
keyed once above the rows and headed by the moment's day, month and time, hidden
from a screen reader (which hears one sentence instead: _A member until this
change, removed here; not a member today._), and
states one fact from the events read: the net change made here (a _Removed
here_ / _Added here_ badge word, never a row tone), else _Changed back here_
with both changes when it changed and changed back inside the moment, else the
next change after the moment, else the last one before it, else _No change read
since_ the oldest moment read. It never says why the person had the group or
whether a rule would place someone else in it.

**The new-hire job.** About's _Latest group removals_ selects the **newest run
of group removals**: the newest group removal read and every group removal
before it with no quiet longer than an hour from one removal to the next
(`latestRemovalRun`). A group added in the middle (a rule putting one back)
does not end the run and is not part of it. The selection covers the run's own
removals however many stops the plot draws them as, and nothing the pixels
cluster with them (a selection is an anchor stop, optionally the oldest stop of
its run, and optionally the events it stands for), so every removed group
reads _Removed here_ and an add read in the same cluster does not. The _Removed
here_ pill, then _Select all shown_, puts exactly those groups in the selection
for _Add to groups_. When the oldest removal is within the hour of the oldest
change read, the readout says the run is listed only from there and offers
_Read 3 more pages_; the selection follows the run as it extends. With
no group removal read, the jump is not offered. Home has no row for this job;
the row it had is in `features-plan.md`.

A person's three views stay mounted once chosen, so switching back reads
nothing; only the view on screen is active. Investigations (pivots) keep the
lanes-by-actor timeline, whose brush narrows the list.

## Data handling

Events stay in memory for the session only. They are never persisted, cached,
exported or logged. Details are in `docs/security.md` §7.
