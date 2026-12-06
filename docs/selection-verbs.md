# Selection verbs

What the selection basket (the users, groups and rules you tick as you browse) can be made
to do, and the contract every one of those things is declared through. Read this when you
are adding a verb (an action the panel offers), changing what a pane (one labelled part of a
screen's body) offers, or wondering why a confirm quotes the number it quotes. The basket
itself is `docs/adr/0005-session-chrome.md` and `docs/adr/0006-saved-collections.md`; the
cost contract is `docs/adr/0007-verb-cost-in-two-quotes.md`. Those are architecture decision
records (ADRs), short notes on why a choice was made.

Unfamiliar word? See the [glossary](./README.md#glossary).

## The shape

One interface, `BasketVerb` in `src/sidepanel/selection/verbs/types.ts`, whose field
comments are the reference. A verb is data, never children, the same rule an
`ActionDescriptor` follows (`docs/action-bars.md`): the panes render from the descriptor (plain
data telling the UI what to draw) and the run surface (the confirm-and-run flow) executes from it, and neither knows which verb it holds. Adding a verb is
adding one module under `selection/verbs/definitions/`, which the registry picks up through
`import.meta.glob`.

## `needs` decides when a verb appears

A verb names the partitions it acts on (the basket's lists by kind) and does not appear until every one is non-empty.
That makes a combination verb free: `add-users-to-groups` declares
`needs: ['user', 'group']` and is absent until both are ticked, with no cross-kind section
and no verb rendered disabled for want of an object (`docs/claims.md`).

`isAvailable` is the rare extra condition (_an overlap of one group is not a question_). A
verb that declares one must also declare `unavailableReason`, and `registry.test.ts` fails
otherwise: an empty partition explains itself, but an extra condition cannot be inferred
from the basket, so the verb states it.

## `path` routes the verb to its pane

| `path`    | Pane      | What it may touch                           |
| --------- | --------- | ------------------------------------------- |
| `convert` | Selection | the basket only, beside the roster it edits |
| `write`   | Actions   | Okta                                        |
| `read`    | Reports   | nothing; it answers a question              |

A converter can only add. `VerbContext` hands it `addMany` and has no `clearKind`, so no
verb can discard what the reader ticked. A pane with no verbs stays, and says which of the
two absences it is in.

## Naming

Name the object, then the effect, from the reader's side. `title` is the full sentence and
the control's accessible name (what a screen reader announces) (_Add these groups' members to the user selection_), and must
be strictly longer than `label`, which the registry test pins. `label` is what fits at
400px and must still say what the verb acts on. Name what the thing is:
`remove-inactive-members` removes deactivated, suspended and locked-out members, and says
all three.

## Cost is quoted twice, and both quotes are exact

`VerbCost` is `requests` (arithmetic over the basket), optional `walks` (paginated walks, reads that
follow Okta's pages to the end of a list, named by `WalkKind` rather than guessed at) and `writes` (entities changed, `0` for read
and convert).

- **`verb.cost(basket)`** prices reaching the verb's answer. For a verb with a preflight (the
  read it makes before it writes, so the confirm can quote what the write will change),
  that is the cost of the preflight.
- **`preflight.cost`** prices the run the preflight authorises.

Never one number for both. How many of a group's members are deactivated is not a fact the
basket holds, so pricing that write from the selection alone would be a projection
(ADR-0007, `docs/claims.md`). A walk's length is decided by Okta's data, so _"3 requests
and 3 membership walks"_ is a true statement and an invented page count in `requests` is
not. `costSentence` owns the words, and costs are counts, never durations.

## The run surface: one flow for every write

`components/selection/run/useVerbRun.ts` drives every verb through the same stages and
`VerbRunner.tsx` renders them:

```
idle → [preparing → compose] → [measuring] → confirm → running → results
                                     ↓                    ↕
                          read failed: Retry       minimised to the bar
```

Every write in the panel runs this flow: the Selection tab's verbs, the rule rung's, the
Duplicates merge, the group page's filter-scoped profile write and its **Remove
deprovisioned**. A surface (a place on screen) does not grow its own confirm-then-close modal for a bulk write
(`docs/adr/0026-one-write-flow.md`). The `useVerbRun` header has the stage-by-stage
contract. These are the rules a verb author needs.

- **compose.** A verb declaring `prepareFields` gets its options from the org, and the
  confirm is withheld until every `required` field is non-blank. There is no checkbox field:
  a two-state control cannot say _unanswered_, so a boolean is a two-option picker. Typed
  values go through the single-user editor's `coerceDraftValue`, and a value the attribute
  cannot hold is refused (`invalid-value`) before a user is read.
- **A stop before measuring is a refusal.** When there is nothing to offer, `prepareFields`
  throws a `VerbRefusal` and the run renders a refusal, not a failure, because "nothing here
  to do" and "the inputs could not be loaded" have different remedies. A refusal that
  measured nothing quotes no cost.
- **measuring.** Nothing is offered while the preflight is out. A preflight that throws
  blocks the write, states the error and offers **Retry**. A run that throws offers no
  retry, since it may already have written.
- **confirm.** The preflight's `lines` and `sections` above the exact cost of the run they
  authorise. A preflight may return `confirm: { title, label }` so the title and control are
  scoped by the measurement (_Remove 2 members from Engineering - All_); before a
  measurement the static `title` and `label` stand and no count is shown. Confirm copy is
  plain admin language with no internal words ("run", "entities", "walk").
- **running.** Progress lines only, identifiers and counts. The footer offers **Run in
  background** and **Stop run**, never a Close that would discard the run. Every confirmed
  run is registered with the run dock (`runDock.ts`, the activity bar's list of background writes) and every async continuation checks its
  run token, so a run whose dialog moved on never reports into the next verb's dialog.
- **results.** The outcome, the CSV when the run produced rows, and the outcome's follow-ups.
  A run that settled while minimised stays in the activity bar, with **Open**.

**The outcome is kept with its History run.** A write that records membership entries
records them under one `runId`, returned as `VerbOutcome.runId` with a `tally`. When the run
settles, `keepOutcome` stores the outcome on that run's newest entry as ids and reason codes
only, bounded and validated on write and read (`keptOutcomeSchema`, `attachRunOutcome`), and
the History row's **Outcome** reopens it (`history/KeptOutcomeModal`).

**Tone and reversal follow from the type.** Every `write` verb declares
`write: { effect, records }`: what the write does (`adds`, `changes`, `removes`, `stops`)
and the History entry it records (an `ActionType`, or `CREATE_RULE`). The confirm control is
`writeTone(effect, records)` and its one reversibility sentence is
`reversibilityLine(records)`, both from `shared/reversibility`. `danger` marks the press
that writes something away (a removal, a stop, a write with nothing to put back) and nothing
else. A verb never chooses its own colour, writes its own "cannot be undone", or restates
reversibility in its preflight `lines`; `registry.test.ts` fails a write verb that declares
nothing. Every `VerbList` button is `secondary`, since it opens a confirm and writes nothing.

**Steps, misses and follow-ups.**

- `context.report(message, steps?)` takes a `StepLine[]` for a short fixed sequence. Each
  report replaces the list, and `unknown` is not `rejected`: a write Okta did not confirm
  is not a write Okta refused.
- `VerbOutcome.misses` lists every item the run did not change, with a typed `MissReason`
  decided from the status code and the batch's `cancelled` flag in
  `selection/verbs/misses`, never from Okta's sentence. The CSV has one row per miss.
- `retryNotSent` is the run again over only the items never sent (`stopped`, or
  `signed-out` when the scheduler held them), offered as **Retry N not sent** through its
  own preflight and confirm. It is the only generic retry: a 403 or 404 would get the same
  answer, and an item with no answer may already have landed. `status: 'failed'` is a run
  that tried and changed nothing; `refused` is a run that chose not to try.
- `followUps` are the next steps the results offer (Undo, Retry retiring, Resume rule). Only
  the run knows whether there is one, so one that does not apply is absent, never disabled.
  A `primary` follow-up drops `Close` to `secondary`.

**One read of the selection, not one per stage.** `VerbContext.memo` is scratch space for
one run, made on `start` and dropped on `close`, so a verb that reads its cohort (the set of entities one run acts on together) spends it
once. It is deliberately not the entity cache: what a verb parks there seeds an undo
capture, so it must be what Okta said during this run.

**The write cap lives in the machine.** `RUN_WRITE_CAP` is 1,000, enforced once on the
preflight's measured `writes`, so every write verb inherits it. Over the cap the run refuses
whole and never truncates, because truncating would leave Okta holding a change nobody chose
while every count on screen read as complete. Whenever a run cannot proceed, the control
that would proceed is omitted, never disabled.

## A verb may be run from outside the Selection tab

A `SelectionBasket` is `{ picked: SelectionRef[] }`, a plain value and not a handle on the
store, so a surface that knows its cohort can build one and run a verb over it. The group
rung does this for the bulk profile write over the Members pane's filtered roster
(the people it lists, `docs/adr/0008`), and the rule rung's _Edit groups_ runs over `cohortBasket.ruleBasket`.

- **Factory verbs.** The rule verbs (`selection/verbs/ruleTargets`, `ruleTargetMove`,
  `ruleCondition`, the last for the rule builder, `docs/rule-builder.md`) live outside
  `definitions/`, which the registry globs, because what they save is a draft no basket
  holds. The rung builds each verb from its draft, so they never appear in the Actions pane,
  and their preflights re-read the rule and refuse as `changed-since` when it moved. A move
  between rules adds to the destination first and removes from the source only once Okta
  confirmed that, so the group is always on at least one rule. The app rung's Profiles pane
  runs **Add N users to {group}** (`selection/verbs/addFitUsersToGroup`) the same way, over
  `EMPTY_BASKET` (ADR-0023).
- **Build the basket as a value** (`selection/cohortBasket.userCohortBasket`). Never write
  to `selectionStore` to stage a run, because ticking the reader's cohort away as a side
  effect of an unrelated button is the bug this rule prevents.
- **Derive `counts` with `countsByKind`**, so an empty partition stays absent and not `0`.
- **Pass the real `addMany`.** A no-op stub (a stand-in that does nothing) would silently swallow the ticks of a verb that
  did call it.
- **Share the rung's one `useOktaApi` instance.** A second is a second `wrapOperation`
  island, and the `ActivityBar`'s single cancel control could target the wrong operation.
  The rule covers operations only. A client's own state is its cancellation token and its
  progress and result callbacks, and a plain read uses none of them, so a hook that only reads
  may call `useOktaApi` itself. The group page has ten such callers, listed on
  `GroupDetailView`; one of them, `useMemberMfaScan`, does run an operation on its own client.
- **A one-off verb needs no basket.** The Duplicates rung's merge (`hooks/useRuleMerge`)
  builds a `BasketVerb` per set and runs it against `EMPTY_BASKET`, with the set in the
  verb's closure (the variables its function captures). The group page's **Remove deprovisioned**
  (`selection/verbs/groupCleanupVerb`) is the same shape.
- **Let the verb's own refusals speak.** A surface does not re-derive `MAX_CAPTURED_COHORT`
  or `RUN_WRITE_CAP` to pre-empt a refusal, since that collapses distinct facts into one
  absence. It may state a standing bound beside the control by importing the constant.

## Undo, and what a confirm may not say

Most of these writes are recorded in History and cannot be undone from it. None of them writes
to the audit trail (`shared/storage/auditStore.ts`), which holds rule edits, merges, lifecycle
changes, exports and cleanup runs only. `NOT_UNDOABLE_TYPE` in
`shared/reversibility.ts`, read by `hooks/useUndoAction.ts` and the History rows, says so
with a typed code, and no confirm may imply otherwise. Four action types are undoable
(`UPDATE_USER_PROFILE`, `BULK_UPDATE_USER_PROFILE`, `UPDATE_RULE_TARGETS`,
`UPDATE_RULE_CONDITION`), and every other `ActionType` must appear in `NOT_UNDOABLE_TYPE` or
the build fails.

- **A rule-fed removal cannot be reversed from this client.** Okta writes the removed
  member onto the rule's exclusion list. The rule updates this client sends
  (`updateGroupRule`, used by the target, condition and merge runs) return the exclusions
  to Okta as Okta sent them, and no run clears one. The preflight states this and counts the
  exclusions per rule.
- **Turning a rule back on is not an undo.** It re-evaluates the rule against every user,
  and turning one off does not recall the memberships it granted.

## A write that feeds a rule names the rule

`docs/product.md` states the rule: never write an attribute a feeding rule reads without
naming the rule and the membership change it would cause. The preflight answers it with
`shared/membership/cohortRuleImpact`, the cohort-wide counterpart to the per-user
`blastRadius` behind the single-user save.

- **A rule is named only when its answer moves.** Referencing the attribute is not enough:
  relevance is a before/after difference evaluated per user, so a rule that fails before and
  after stays unnamed.
- **Group membership is never assumed.** A condition asking `isMemberOfGroup` needs the
  user's complete group list, which costs a request per user and which this verb does not
  buy. Those rules are reported as undetermined, with the reason, never as "no change",
  because an empty list passed to the evaluator invents a confident `false`
  (`docs/claims.md`).
- **An unreadable inventory is not an empty one.** A failed listing says so.

Only `ACTIVE` rules count, and only the users the run actually writes to. The one cost is
the org-wide rule listing, quoted as a `group-rule` walk.

## Mastering, for a cohort

Okta stamps `master: { type: 'PROFILE_MASTER' }` on nearly every base attribute, and
`components/users/profileEditability` unlocks one only for a user no profile source reaches,
which is a per-user fact. The bulk editor (`selection/verbs/definitions/profile`) asks it per
user, as the single-user editor does: it reads every ticked user once (`getUserRaw` and
`getUserApps`, parked in `VerbContext.memo`), `profileMastering` turns each app list into
that user's profile sources, and `attributeEditability` judges every attribute.

- **An attribute is offered when it is writable on at least one ticked user.** The users it
  is not writable on are left out of the run and counted in the confirm.
- **An app list that did not finish proves nothing.** `profileMastering` returns no profile
  sources for it, and that user's mastered attributes stay locked.
- **An attribute no ticked user can write is omitted**, and the field names how many it
  withheld and the source.

## Exporting a selection

Three export descriptors (each defines one export's fields and filter) are scoped to the basket (`users-selected`, `groups-selected`,
`group-memberships-selected`) through a third `EntityContextMode`,
`{ kind: 'from-selection', ... }`. Each is listed only while its partition is non-empty.

- **Exactly the ticks, one request each, in pick order.** No filter box is appended, since
  a filter over a chosen set can only remove rows the reader chose.
- **A shortfall is stated, not inferred.** Only a 404/410, or a row that fails the
  descriptor's zod schema (zod validates Okta responses), counts a tick as missing. An expired session or a 429 fails the
  whole export. The missing count is shown before the download and stamped into the
  filename.
- **The count shown is the tick count**, never a whole-org match count.

## Adding a verb

1. Write `selection/verbs/definitions/<concern>.ts`, default-exporting the verb or an array
   of them. `cleanup.ts` is the reference for a `write` verb with a preflight.
2. Make `cost` exact arithmetic. If you cannot state it exactly, narrow the question until
   you can (`docs/claims.md`).
3. Multi-call work goes through `context.api.runOperation`, never a hand-rolled
   `Promise.all` or `for await` (`docs/scheduler.md`).
4. A `write` verb declares a `preflight`, and a confirm may only quote what something
   measured. `status` is the gate (the field the code decides on) and `summary` is the copy; nothing branches on a sentence.
5. Add a unit test beside it. `registry.test.ts` already enforces the descriptor's
   invariants against every registered verb.

Apps and policies get no verbs, since this client only reads them. Destructive lifecycle
(deactivate a user, delete a group, delete a rule, clear sessions, reset factors) and set
arithmetic against saved collections are later cuts.
