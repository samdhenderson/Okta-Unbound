# Selection verbs

What the selection basket can be made to **do**, and the contract every one of
those things is declared through.

Read this when you are adding a verb, changing what a pane offers, or wondering
why a confirm quotes the number it quotes. The basket itself — what it holds,
how it is keyed, why it is never persisted — is `docs/adr/0005-session-chrome.md`
and `docs/adr/0006-saved-collections.md`. The reasoning behind the cost contract
is `docs/adr/0007-verb-cost-in-two-quotes.md`.

## The shape

One interface, `src/sidepanel/selection/verbs/types.ts`:

```ts
interface BasketVerb {
  id: string;
  label: string; // what fits a control at 400px
  title: string; // the full sentence; also the accessible name
  path: 'convert' | 'write' | 'read';
  write?: { effect: WriteEffect; records: ReversibleAs }; // every `write` declares it
  needs: readonly SelectionKind[];
  isAvailable?(basket): boolean;
  unavailableReason?: string;
  cost(basket): VerbCost;
  prepareFields?(context): Promise<readonly VerbField[]>;
  preflight?(context): Promise<VerbPreflight>;
  run(context, preflight?): Promise<VerbOutcome>;
}
```

A verb is **data**, never children — the same rule an `ActionDescriptor` follows
(`docs/action-bars.md`). The panes render from the descriptor, the run surface
executes from the same descriptor, and neither knows which verb it is holding.
Adding a verb is adding one module under `selection/verbs/definitions/`; the
registry picks it up through `import.meta.glob` and nothing else changes.

## `needs` is the whole gating story

A verb names the partitions it acts on. It does not appear until every one of
them is non-empty.

That is what makes a **combination verb** free. `add-users-to-groups` declares
`needs: ['user', 'group']` and simply is not there until both are ticked — no
cross-kind section, no strip that recomposes itself as rows are ticked, no verb
rendered disabled for want of an object. A verb with no object is omitted
(`docs/claims.md`).

`isAvailable` is the rare extra condition — _an overlap of one group is not a
question_. A verb that declares one **must** also declare `unavailableReason`,
and `registry.test.ts` fails the build otherwise. The reason is that the two
absences are different facts and are reported differently: an empty partition
explains itself, so the pane names the kind; an extra condition cannot be
inferred from the basket, so the verb states it. Collapsing both into "nothing
here" loses the reader's next action.

## `path` routes the verb to its pane

| `path`    | Pane      | What it may touch                            |
| --------- | --------- | -------------------------------------------- |
| `convert` | Selection | the basket only — beside the roster it edits |
| `write`   | Actions   | Okta                                         |
| `read`    | Reports   | nothing; it answers a question               |

A converter is additive **by construction**, not by convention: `VerbContext`
hands it `addMany` and there is deliberately no `clearKind` on it, so no verb
can discard what the reader ticked.

A pane with no verbs stays, and says which of the two absences it is in. A tab
strip that grew a seat as each verb landed would be chrome reshuffling under the
reader, which is the thing the panes exist to prevent.

## Naming

Object then effect, from the reader's side.

- `title` is the full sentence and carries the object — _Add these groups'
  members to the user selection_. It is also the control's accessible name.
- `label` is what fits at 400px. Short, never shortened into ambiguity: if the
  label cannot say what the verb acts on, the verb is misnamed rather than the
  panel narrow.
- `title` must be strictly longer than `label`; the registry test pins it,
  because a title that is merely the label again means the verb never said what
  it acts on.

Name what the thing **is**. `remove-inactive-members` removes deactivated,
suspended _and_ locked-out members, and says all three — a reader who confirms
"remove deactivated members" and finds suspended colleagues gone was misled by a
label.

## Cost is quoted twice, and both quotes are exact

```ts
interface VerbCost {
  requests: number; // arithmetic over the basket
  walks?: readonly VerbWalk[]; // paginated walks, named rather than guessed at
  writes: number; // entities changed; 0 for read and convert
}

interface VerbWalk {
  count: number;
  kind: WalkKind; // 'membership' | 'app-assignment' | 'group-rule' | 'user-membership' | 'app-group-assignment' | 'group-app' | 'user-search' | 'group-name-search'
}
```

- **`verb.cost(basket)`** prices reaching the verb's answer. For a verb with a
  preflight, that is the cost of the **preflight**.
- **`preflight.cost`** prices the **run** the preflight authorises.

Never one number for both. How many of a group's members are deactivated is not
a fact the basket holds, so pricing that write from the selection alone would be
a projection, and a confirm quoting a projection is the confidently-wrong number
`docs/claims.md` forbids. See ADR-0007.

`walks` exists for the same reason. A membership walk's length is decided by
Okta's data, not by our arithmetic. _"3 requests and 3 membership walks"_ is a
complete true statement; folding an invented page count into `requests` is not.
Each walk declares its own per-page estimate to the scheduler, which is how
every other walk in this app is priced (`docs/scheduler.md`).

It is a **list**, because one run can walk two different things and a single
total would name neither: the bulk profile verb reads an app-assignment list per
ticked user _and_ the org's group-rule listing, and says so —
_"Takes 5 requests, 4 app-assignment walks and 1 group-rule walk."_ One entry per
kind. The kind is a code; `costSentence` owns the words.

Counts, never durations. How many requests a run issues is a fact this app can
state; how long they will take is one it would be guessing at.

## The run surface — one flow for every write

`components/selection/run/useVerbRun.ts` drives every verb through the same
stages, and `VerbRunner.tsx` renders them:

```
idle → [preparing → compose] → [measuring] → confirm → running → results
                                     ↓                    ↕
                          read failed: Retry       minimised to the bar
```

Every write in the panel runs this flow — the Selection tab's verbs, the rule
rung's, the Duplicates merge, the group page's filter-scoped profile write and
its **Remove deprovisioned** (`selection/verbs/groupCleanupVerb`). A surface does
not grow its own confirm-then-close modal for a bulk write. The reasoning is
`docs/adr/0026-one-write-flow.md`.

- **preparing / compose** — only for a verb declaring `prepareFields`. The
  options come from the org (which profile attributes exist is a schema read,
  not a constant). The confirm is withheld until every `required` field holds a
  non-blank value, so no verb re-validates its own inputs.

  One answer can decide what the next question _is_: which profile attribute you
  picked decides whether its value is free text, a number, or one of a fixed
  set. A field marked `refreshesFields` re-runs `prepareFields` with the answers
  so far, so the dependent fields are built knowing it. Answers to fields that do
  not drive the refresh are dropped — the question they answered is not the
  question now being asked — and `Continue` stays withheld while the list is
  rebuilt, rather than being offered against a stale form.

  **The options may carry what the selection holds now.** A `VerbFieldOption`
  can bring a `distribution` — the same `memberAnalytics` breakdown the group
  Insights tab draws — and a field whose options do renders as
  `optionLayout: 'list'`: a row per option, with its spread, instead of a
  dropdown. A `<select>` shows a label and nothing else, and choosing which
  attribute to overwrite across a cohort is a decision about the values already
  there. A field's own `distribution` renders above its control and is **inert**:
  it states what is there, and a set of rows where `(none)` cannot be chosen
  would ship an affordance that does nothing.

  A field is free text, a number (`control: 'number'`), or a picker (`options`).
  There is deliberately no checkbox: a two-state control cannot say
  _unanswered_, so a boolean attribute is offered as a two-option picker, and a
  bulk write never defaults silently to `false`. Whatever is typed is turned back
  into the schema's own type by the same `coerceDraftValue` the single-user
  editor uses, so the two surfaces cannot write one attribute as two types; a
  value the attribute cannot hold is refused (`invalid-value`) before a single
  user is read.

  **A stop before the measurement is still a refusal.** `prepareFields` may find
  there is nothing to offer — an org defining no attribute this app may write, a
  cohort already past the capture cap. It throws a `VerbRefusal` (code plus
  sentence) for that, and the machine renders the refusal rather than a failure.
  "There is nothing here to do" and "the inputs could not be loaded" are
  different facts with different remedies, and a reader told the second when the
  first is true goes looking for a fault that is not there. A refusal that
  measured nothing quotes no cost: it is not a run that would be expensive, it
  is one that is not happening.

  Two refusal codes belong to a run that re-reads before it writes:
  `changed-since` (what the confirm showed has changed in Okta since, so the
  run re-measures rather than writing over it) and `not-allowed` (one of Okta's
  limits or an entity's state forbids the run as stated: a rule's 100 target
  groups, a 50-character name, a Broken rule).

- **measuring** — the preflight. Nothing is offered while it is out. A
  preflight that **throws** blocks the write: the error is stated, the confirm
  control is absent, and **Retry** asks for the measurement again (`retry()`;
  `failedAt` is `measuring`, or `preparing` for the inputs). A run that throws
  offers no retry — it may already have written.
- **confirm** — the preflight's own `lines` and `sections` above the exact cost
  of the run those lines authorise, or, for a verb with no preflight, the cost it
  derived from the basket. Nothing else.

  **The title and the control are scoped by the measurement.** A preflight may
  return `confirm: { title, label }`: one group in scope is named (_Remove 2
  members from Engineering - All_ / _Remove 2 members_), several are counted
  (_Remove 6 memberships from 3 groups_). The counts are measured, never guessed;
  before a measurement the verb's static `title` and `label` stand, and no count
  is shown. Confirm copy is plain admin language — what will be removed, what
  cannot be determined and why, what it sends — with no internal words ("run",
  "entities", "walk" in a body line), and an entity's name is never restyled: a
  line starts `Engineering - All:`, never `Engineering — All —`.

  `sections` (`PreflightSection[]`: `id`, `heading`, `rows`, `note?`) carry what a
  sentence list cannot: a titled list of named entities and the change each one
  undergoes. Each `PreflightRow` is an `id`, an optional `label` (absent when the
  view has no name; the id then shows in mono, and is never dressed up as a
  name), an optional `ListRow` `tone` (`added` | `removed`) and an optional
  `badge` word, so the change is said in words as well as colour. The merge
  confirm lists the kept rule's target groups this way, with the new ones marked
  `New`, and then the rules it retires. `PreflightSections` renders them.

- **running** — progress lines only, identifiers and counts. The footer offers
  **Run in background** and **Stop run**, never a Close that would discard the
  run; Escape, the overlay and × minimise too. Every confirmed run is registered
  with the run dock (`components/selection/run/runDock.ts`) under its own id, and
  every async continuation checks the run token it started under, so a run whose
  dialog moved on reports to the dock and never into the next verb's dialog.
  **Stop run** asks the activity bar's one stop question; with no bar mounted it
  is withheld.
- **results** — the outcome, plus the CSV when the run produced rows, plus any
  follow-ups the outcome declares. A run that settled while minimised stays in
  the activity bar, with **Open**, until it is opened or dismissed; one whose
  dialog has since moved on is shown by the bar itself, without follow-ups.

### The outcome is kept with its History run

A write that records membership entries records them under one `runId`, so
History shows the run as one row, and returns it as `VerbOutcome.runId` with a
`tally`. When the run settles — dialog open, minimised, or detached —
`keepOutcome` stores it on that run's newest entry as ids and reason codes only,
bounded, validated on write and read (`shared/undoTypes` `keptOutcomeSchema`,
`shared/undoManager` `attachRunOutcome`). The History row's **Outcome** reopens
it (`history/KeptOutcomeModal`). See `docs/adr/0026-one-write-flow.md`.

### Tone, reversal, steps and follow-ups

- **Tone and reversal follow from the type.** Every `write` verb declares
  `write: { effect, records }` — what the write does (`adds`, `changes`,
  `removes`, `stops`) and the History entry it records (an `ActionType`, or
  `CREATE_RULE` for the one write History does not record). The confirm control
  is `writeTone(effect, records)` and its one reversibility sentence is
  `reversibilityLine(records)`, both from `shared/reversibility`, beside the
  `NOT_UNDOABLE_TYPE` codes History reads. `danger` marks the press that writes
  something away — a removal, a stop, a write with nothing to put back (a
  password, a merge) — and nothing else. A verb never chooses its own colour or
  writes its own "cannot be undone", and its preflight `lines` never restate
  reversibility: the confirm says it once. `registry.test.ts` fails a write verb
  that declares nothing; `selection/verbs/writeConfirm` is what the dialog and
  the tests both read.
- **Every list button is `secondary`.** A `VerbList` row's control opens a
  confirm and writes nothing, so it is never red; the same holds for a strip
  descriptor that opens a write flow (`docs/action-bars.md`).
- **Step lines** — `context.report(message, steps?)`. A run that is a short
  fixed sequence (pause, save, resume) reports its `StepLine[]` — `id`, `label`,
  `status: 'waiting' | 'active' | 'done' | 'unknown' | 'rejected'` — and the
  running stage draws one text line per step (`RunSteps`), not a stepper. Each
  report **replaces** the list, so a late report can never leave two steps
  `active`; a report with no `steps` leaves the list as it stands. `unknown` is
  not `rejected`: a write Okta did not confirm is not a write Okta refused. Each
  line speaks its status, because the glyph is paint. A run with no steps keeps
  the plain progress readout.
- **`VerbOutcome.misses` and `retryNotSent`** — every item the run did not
  change, as `{ subject, target?, reason }` with a typed `MissReason`
  (`forbidden`, `not-found`, `session-expired`, `rate-limited`, `okta-error`,
  `no-answer`, `signed-out`, `stopped`, `halted`), decided from the status code and the batch's
  `cancelled` flag in `selection/verbs/misses` — never from Okta's sentence. The
  results group them by reason (`OutcomeMisses`), and the CSV has one row per
  item, so the count and the file agree. `retryNotSent` is the run again over
  only the items the reader's own stop left unsent; the dialog offers it as
  **Retry N not sent**, through its own preflight and confirm — items the
  reader's stop left unstarted (`stopped`) or the scheduler held because the
  session had ended (`signed-out`, `wasNotSent`). It is the only
  retry: a 403 or 404 would get the same answer, and an item with no answer may
  already have landed. `status: 'failed'` is a run that tried and changed
  nothing; `refused` stays a run that chose not to try.
- **`VerbOutcome.lines` and `followUps`** — `lines` are further past-tense facts
  listed under the summary. `followUps` (`id`, `label`, `tone`, `icon?`, `run`)
  are the next steps the results offer — Undo, Retry retiring, Retry removal,
  Resume rule. Only the run knows whether there is one, so it is declared on the
  outcome: an outcome with nothing to undo carries none, and the control is
  absent rather than disabled. A `primary` follow-up drops `Close` to
  `secondary`, so the strip keeps one primary. A follow-up owns what happens
  next — normally it calls the run's `start` with a new verb, which goes through
  its own confirm.

### One read of the selection, not one per stage

A verb's stages are separate calls over the same basket, and a `refreshesFields`
answer re-enters `prepareFields` every time it changes. `VerbContext.memo` is
scratch space belonging to **one run** — made on `start`, dropped on `close` — so
a verb that reads its cohort spends it once and measures, re-composes and runs
against that read.

It is deliberately not the entity cache. What a verb parks there seeds an undo
capture and decides which entities a write skips, so it must be what Okta said
during _this_ run, not an entry another surface left minutes ago. Its lifetime is
the dialog's, which is exactly the window over which that holds.

### The write cap lives in the machine

`RUN_WRITE_CAP` is 1,000 and is enforced once, on the preflight's **measured**
`writes`, so every present and future write verb inherits it and none can forget
it. Over the cap the run **refuses whole** — it never truncates to fit.
Truncating would leave Okta holding a change nobody chose while every count on
screen still read as complete. The reader's answer is to narrow the selection,
which is a thing they can do; doing it for them silently is not.

Whenever a run cannot proceed — refused, nothing to do, or a verb whose object is
not ticked — the control that would proceed is **omitted**, never disabled.

## A verb may be run from outside the Selection tab

A `SelectionBasket` is `{ picked: SelectionRef[] }` — a plain value, not a handle on
the store. So a surface that already knows its cohort may build one and run a verb
over it, and the verb cannot tell the difference, because there is none to tell. The
group detail rung does this to offer the bulk profile write over the Members pane's
filtered roster (`docs/adr/0008`, and the tier carve-out in `docs/action-bars.md`).
The rule detail rung does it too: _Edit groups_ runs over a basket of exactly the
rule on screen (`cohortBasket.ruleBasket`, wired in `rules/useRuleTargetRun`).

The rule verbs (`selection/verbs/ruleTargets`, `selection/verbs/ruleTargetMove`, deliberately outside `definitions/`, whose every module the registry globs) are **factories**, not registry
entries: what they save is a draft staged in the rule card, which no basket holds,
so the rung builds each verb from its draft and imports it by name. They never
appear in the Actions pane. Their preflight re-reads the rule, refuses as
`changed-since` when its groups moved since the card loaded them, and quotes the
plan's cost; the results' follow-ups (_Undo_, _Resume rule_, _Review groups_, _Back
to edit_) are codes the rung acts on.

A target group's **Move to another rule…** runs the same way, on the same run
(`selection/verbs/ruleTargetMove`, wired in `rules/useRuleTargetMove`). The move is
two in-place edits in a fixed order — add to the destination, then, only once Okta
confirmed that, remove from the source — so the group is always on at least one
rule. Its preflight re-reads both rules in one `runOperation`, refuses as
`changed-since` if either moved, and returns both diffs as `sections`, destination
first. A removal that did not land is named, with **Retry removal**: a second
factory verb that re-reads the source and removes the group only if it is still
there. A clean move offers **Move it back**, a move of its own in the other
direction.

The rule builder's **Save** and **Create** run the same way (`selection/verbs/ruleCondition`,
wired in `rules/builder/useRuleConditionRun`): a one-rule basket for an edit, `EMPTY_BASKET` for a
create. The edit's preflight refuses as `changed-since` when the rule's name, groups or condition
moved — the condition compared byte for byte. Its _Undo_ follow-up opens the History tab's
`AuditLogUndoModal` over the recorded entry rather than a second undo verb (`docs/rule-builder.md`).

The app rung's Profiles pane runs one more factory the same way:
**Add N users to {group}** (`selection/verbs/addFitUsersToGroup`, wired in
`apps/profiles/useProfileAddRun`), over `EMPTY_BASKET`, built from the users one
completed assignment scan found to fit that group. Its preflight reads the group
first and refuses `not-allowed` unless its type code is `OKTA_GROUP` (a type Okta
did not send refuses too), then walks its members — dropping, and counting, anyone
who joined since the scan — and the apps it assigns (a `group-app` walk), naming
every other one because joining grants it. It declares `{ effect: 'adds', records: 'BULK_ADD_USERS_TO_GROUP' }`, so its
tone and reversibility sentence come from the type, and its preflight states that the
app profile does not move until the Admin Console's Convert.
Why an app rung may write to a group: ADR-0023.

The group page does it twice more. The Add dialog's **Paste a list** runs
`add-users-to-groups` over a basket of the group and the people the paste resolved
(`groups/detail/useGroupPasteAdd`), and the selection bar's verbs run over the group and
the rows ticked in its Members list (`selection/useRosterTicks` +
`cohortBasket.groupMembersBasket`). Either way, a person ticked on another page is never
in the basket, and the reader's selection is not written to. The paste's roster fold-in
follows the membership writes Okta confirmed, recorded from the client the verb is
handed — never from the outcome's sentences.

The contract, if you add a second one:

- **Build the basket as a value** — `selection/cohortBasket.userCohortBasket`. Never
  write to `selectionStore` to stage a run. The reader's basket is not your surface's
  business, and ticking their cohort away as a side effect of an unrelated button is
  the bug this rule exists to prevent.
- **Derive `counts` with `countsByKind`**, so an empty partition stays absent rather
  than becoming a `0`.
- **Pass the real `addMany`.** This verb never calls it, but a no-op stub would
  silently swallow the ticks of one that did — a lie told in the type.
- **Share the rung's one `useOktaApi` instance.** A second is a second
  `wrapOperation` island, and the `ActivityBar`'s single cancel control could then
  target the wrong operation.
- **A one-off verb needs no basket at all.** The Duplicates rung's merge
  (`hooks/useRuleMerge`) builds a `BasketVerb` per set and runs it against
  `EMPTY_BASKET`: the set is in the verb's closure, not in a selection. Its
  preflight re-reads the rules, it records `CONSOLIDATE_RULE` (so its confirm is
  `danger`), and a partial result's **Retry retiring** follow-up starts a second
  one-off verb over only the rules that did not retire. The group page's
  **Remove deprovisioned** is the same shape (`selection/verbs/groupCleanupVerb`,
  wired by `groups/detail/useRemoveDeprovisioned`): it refuses an `APP_GROUP`,
  quotes what its measurement counted, stops at the first 403 and lists the
  members after it as not sent — without a retry, since they would hit the same
  wall.
- **Let the verb's own refusals speak.** A surface does not re-derive
  `MAX_CAPTURED_COHORT` or `RUN_WRITE_CAP` to pre-empt a refusal: it would collapse
  several distinct facts into one absence and drop the remedy the refusal carries. It
  may _state_ a standing bound beside the control, by importing the constant.

## Undo, and what a confirm may not say

Most of these writes are **audited, not undoable**, and `NOT_UNDOABLE_TYPE` in
`shared/reversibility.ts` (read by `hooks/useUndoAction.ts` and the History rows)
says so with a typed reason code and its sentences. `BULK_ADD_USERS_TO_GROUP`,
`BULK_REMOVE_USERS_FROM_GROUP`, `ACTIVATE_RULE` and `DEACTIVATE_RULE` all sit
there: _"Removing every user again is a new bulk operation with its own cost and
confirmation, not a restore."_ No confirm may imply otherwise.

Two asymmetries worth knowing before writing copy:

- **A rule-fed removal cannot be reversed from this client at all.** Okta writes
  the removed member onto the rule's exclusion list; clearing it needs a rule
  update, and the rule updates this client sends (`updateGroupRule`, used by the
  target, condition and merge runs) return the exclusions to Okta exactly as Okta
  sent them; no run clears one. The preflight states this outright, and counts the exclusions per rule — a
  removal run does not just remove people, it mutates the rules that fed them.
- **Turning a rule back on is not an undo.** It re-evaluates the rule against
  every user. Turning one off does not recall the memberships it granted. The
  two sentences are deliberately not mirror images.

Four action types are undoable: `UPDATE_USER_PROFILE`, `BULK_UPDATE_USER_PROFILE`,
`UPDATE_RULE_TARGETS` and `UPDATE_RULE_CONDITION`; every other `ActionType` must
appear in `NOT_UNDOABLE_TYPE`, or the build fails. Among the basket's verbs the
bulk attribute editor is the undoable one, and it records
`BULK_UPDATE_USER_PROFILE`. `UPDATE_USER_PROFILE` is the single-user save, and the
two rule types are the rule-groups and rule-condition edits whose _Undo_ follow-ups
are described above.

## A write that feeds a rule names the rule

`docs/product.md` states the rule this section implements: **never write an
attribute a feeding rule reads without naming the rule and the membership change
it would cause.** A group rule is _"if a profile looks like this, put them in
that group"_, so a bulk profile write is silently an access change.

The preflight answers it with `shared/membership/cohortRuleImpact` — the
cohort-wide counterpart to the per-user `blastRadius` behind the single-user
save. Three properties decide what the confirm says:

- **A rule is named only when its answer moves.** Referencing the attribute is
  not enough. A rule testing `user.department == "Marketing"` is silent when
  nobody in the cohort holds `"Marketing"` and nobody is being given it: it fails
  before, fails after, and places no one differently. Naming it would train the
  reader to skim the one line that matters. Relevance is a **before/after
  difference**, evaluated per user.
- **Group membership is never assumed.** A condition asking `isMemberOfGroup`
  needs the user's complete group list, which costs one request per user and
  which this verb deliberately does not buy. Those rules are reported as
  undetermined **with the reason**, never as "no change" — the evaluator answers
  group clauses two-valued over the list it is given, so passing an empty one
  invents a confident `false` (the defect `docs/claims.md` names).
- **An unreadable inventory is not an empty one.** A failed listing says so.
  Silence there would present "we could not look" as "we looked and nothing
  moves".

Only `ACTIVE` rules count — an inactive rule places nobody — and only the users
the run actually writes to, since a user already holding the value cannot be
moved by the write. Both filters are why the analysis is cheap: a handful of
candidate rules, evaluated twice each, with no per-user request at all. The one
cost is the org-wide rule listing, quoted as a `group-rule` walk.

## Mastering, for a cohort

Okta stamps `master: { type: 'PROFILE_MASTER' }` on nearly every base attribute a
real org defines, and `components/users/profileEditability` only unlocks one of
those for a user **no profile source reaches**. That is a per-user fact.

The bulk editor (`selection/verbs/definitions/profile`) asks it per user, the way
the single-user editor does. As the dialog opens it reads every ticked user once:
the profile (`getUserRaw`) and the app assignments (`getUserApps`, through the
`userApps` cache key). `profileMastering` turns each app list into that user's
profile sources, and `attributeEditability` judges every attribute against each
user. An org-wide check (does any app here master profiles) was tried and
dropped: one profile-source app withheld the attribute for every user, including
the many it never reaches.

- **An attribute is offered when it is writable on at least one ticked user.**
  The row says so when that is not all of them. The users it is not writable on
  are left out of the run and counted in the confirm.
- **An app list that did not finish proves nothing.** `profileMastering` returns
  no profile sources for it, and that user's mastered attributes stay locked.
- **An attribute no ticked user can write is omitted.** When a profile source
  outside Okta owns it for every ticked user, the field says how many attributes
  that withheld and names the source.

The read is parked in the run's `VerbContext.memo`, so trying another attribute
costs no request.

## Exporting a selection

Three export descriptors are scoped to the basket rather than to the org —
`users-selected`, `groups-selected`, `group-memberships-selected` — through a
third `EntityContextMode`, `{ kind: 'from-selection', ... }`. Each is **listed
only while its partition is non-empty**, so an export with nothing to export is
absent rather than disabled, and the Export tab returns to the hub if the last
tick of a configured descriptor's kind is removed.

Three rules hold there for the same reasons they hold for a verb:

- **Exactly the ticks, one request each, in pick order.** 128 ticks are 128
  requests through the scheduler. The filter box is deliberately not appended —
  a filter over a chosen set can only remove rows the reader chose, which is not
  a filter, it is a quiet truncation.
- **A shortfall is stated, not inferred.** Only a 404/410, or a row that fails
  the descriptor's zod schema, counts a tick as missing; an expired session or a
  429 fails the whole export, because a CSV silently shaped by a dead session is
  a wrong answer rather than a short one. The missing count is shown before the
  download **and stamped into the filename**, so the reader knows what they are
  holding after the file leaves the screen.
- **No count the mode cannot support.** A from-selection export shows the tick
  count, which is exact and free. It never shows a whole-org match count.

## Adding a verb

1. Write `selection/verbs/definitions/<concern>.ts`, default-exporting the verb
   or an array of them. `cleanup.ts` is the reference for a `write` verb with a
   preflight.
2. Name it object-then-effect. `title` longer than `label`.
3. Make `cost` exact arithmetic. If you cannot state it exactly, narrow the
   question until you can — shipping a qualifier is not an option
   (`docs/claims.md`).
4. Multi-call work goes through `context.api.runOperation`, never a hand-rolled
   `Promise.all` or `for await` (`docs/scheduler.md`).
5. A `write` verb declares a `preflight`. A confirm may only quote what
   something measured.
6. `status` is the gate; `summary` is the copy. Nothing branches on a sentence.
7. Add a unit test beside it. `registry.test.ts` already enforces the
   descriptor's invariants against every registered verb.

## Out of scope, on purpose

**Apps and policies get no verbs.** This client only reads them, so a ticked app
has nothing here to do — stated once in the Actions pane's own copy rather than
implied by an absence.

Destructive lifecycle (deactivate a user, delete a group, delete a rule, clear
sessions, reset factors) and set arithmetic against saved collections are later
cuts, not oversights.
