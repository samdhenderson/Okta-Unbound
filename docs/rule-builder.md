# Rule builder

The rule builder is the Rules-tab rung (one screen inside a tab) where an admin writes a group-rule condition, as text or
as expression blocks, along with the rule's name and target groups. It lints Okta's quirks as they type, previews who the condition places, and saves through
deactivate, update, reactivate.
**Status: shipped, behind sixteen facts that wait on a live-org check**
([below](#facts-pending-live-verification)): a pending fact keeps the feature it gates
withheld, and the builder says so.

The rung is `src/sidepanel/components/rules/builder/` (entered through `RuleBuilderRung`). The
pure engine is `src/shared/rules/` (`ruleParser.ts`, `clauseShape.ts`, `dialect/`, `builder/`).
Every number and consequence the builder shows follows [claims.md](./claims.md).
Unfamiliar word? See the [glossary](./README.md#glossary).

## Entry and drafts

- **Ways in.** The rules strip's **New rule** (`newRuleEntry`), a rule's _When_ card, a group's
  **Create feeding rule**, and Home's **Build**. The _When_ card reads **Edit condition** only
  where a changed condition could save (`putAcceptsExpressionChange` is verified and the rule is
  not Broken) and **Draft condition** otherwise (`conditionEntryLabel`).
- **Seeding from another tab.** Create feeding rule and Build send a
  `{ type: 'rule', draft: RuleBuilderSeed }` intent through `NavigationContext` (handler
  `ruleDraft`). The seed is `{ groupId, expression?, name? }` and carries established values
  only: the page the reader was on, and an expression the reader built. `useRuleSeedRequest`
  writes it as a fresh `new:<n>` draft, one-shot. With no `ruleDraft` handler, both surfaces
  omit the control.
- **Drafts** live in `useRuleDrafts`, held by `RulesTab`: in memory only, keyed `rule:<id>` or
  `new:<n>`, kept across popping the rung and switching tabs, never persisted. A draft edited
  back to its starting text is dropped, so _Unsaved draft_ means the text differs.
- **The starting text is the rule as Okta holds it.** A listed rule's `conditionExpression` can
  be a display sentinel or absent, so the rung reads the raw rule once per rule version
  (`useLoadedRawRule`, gated on `isActive`) and edits against that, falling back to the listed
  rule on a failed read.

## The condition

- **One parser, with spans.** The builder parses with the evaluator's own jsep configuration
  (`ruleParser.ts`), extended with source spans, so the two cannot drift.
- **Text is the source of truth** ([ADR-0014](./adr/0014-rule-condition-edited-as-text-patches.md)).
  A draft is its source string plus that string's parse. Every edit (a visual block, a lint fix,
  an envelope change) is a text patch followed by a re-parse, so untouched bytes never change
  and switching modes loses nothing.
- **Islands.** A subtree the expression tree does not model renders as an island: shown as
  written, with its reason, edited as text. Text that does not parse is one island covering the
  whole source. It can be copied but never saves.
- **Visual and Text** are one section (`ConditionEditor`) with a toggle. The mode lives in the
  draft store (`RuleDrafts.modeOf` / `setMode`), apart from the text, so switching editors is not
  an edit. Visual mode is the sentence editor
  ([rule-expression.md](./rule-expression.md#the-sentence-editor)). **Edit in Text** on a kept row, and a lint finding's
  location, open the text editor with the span selected.
- **Draft undo is the editor's, in both modes.** `useDraftHistory` holds condition-text snapshots
  per draft key in memory, at most `DRAFT_HISTORY_LIMIT`. A discrete edit is one entry, and
  keystrokes fold into one entry per word, broken by a pause of `TYPING_PAUSE_MS` or a switch to
  deleting. Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z and Ctrl+Y (`useUndoShortcuts`) replace the browser's
  undo in the text area. Discard and a landed save clear the history. The envelope (name,
  targets) is not in it.
- **Text mode is the `Textarea` alone** (8 rows), with its completions and the lint list. A parse
  status shows only on failure, as the field's error with a line and character. The sentence is
  keyed by `ParseErrorKind` (`shared/rules/parseErrorKind.ts`, classified once by
  `parseFailureDetail`) and worded in `ruleBuilderCopy.parseFailureText`, so no gate reads a
  message string.
- **Text that does not parse blocks Visual.** `useConditionMode.setMode` refuses `visual` while the text is
  `invalid`, and the tab says why (`TabItem.unavailableReason`). **Restore the last version that parsed** writes the draft's last parsing text back
  as one undo entry. Save stays withheld by `builderSaveGate`.

The expression catalog, the typed tree and the sentence lens under visual mode are in
[rule-expression.md](./rule-expression.md).

## Lint

`lint(doc, ctx)` (`src/shared/rules/builder/lint/`) returns findings with a code, a severity, a
span and an optional fix (text patches), worded by `lintCopy`. The context is what the panel
already holds (`useRuleLintContext`): the schema, the loaded rules, and the snapshot's groups
(from the background's saved copy of the org) **only when its walk completed** (a walk reads every page
of the list), because pinning a name-based reference to ids is exact only
over every group. A field the context lacks makes its lints silent, never clean. Envelope
findings (`name-*`, `targets-*`) show beside the envelope's fields, and the rest under the
condition (`RuleLintList`).

Type and surface lints read the typed tree (`lint/tree.ts`); a type left `unknown` never fires. **Data-backed lints read only what the preview holds:** `useBuilderPreview`
hands its `population` (a finished preview's candidates, tied to the text that read them, or a
held group scope) into the lint context through `onPopulationChange`, and nothing is read to
fill it (`lint/population.ts`). `case-variants` is a bare `user.x == "Literal"` whose value is
held in other cases, with exact counts and their scope, and its fix is the Aa edit.
`zero-matches` is stated only from a finished group walk, or from complete candidates for a
clause reached from the root through `or` alone.

## Preview

The preview states who the condition places, exact or absent. The org snapshot holds no users
(PRIVACY.md promises it never will), so the preview runs over one of two populations, each read
on a press that first quotes its cost, and the evaluator (`evaluateParsedRule`) decides every
user in it. There is no sampling and no "~N" ([ADR-0015](./adr/0015-rule-preview-population.md)).

- **Preview** (`useRulePreview`) reads a candidate set that is a superset of the matches, plus
  the rosters of the rule's target and excluded groups. Its answer belongs to the text that read
  it and is dropped on the next edit.
- **Preview within a group** (`useGroupScopedPreview`) is offered when no candidate set can be
  built. The population is the members of a group the reader picks, never the org.

### Narrowing: the candidate set

`src/shared/rules/builder/preview/candidateSearch.ts` translates the condition. Its one rule is
soundness: every user the evaluator would call a match is a candidate. A clause that cannot be
argued sound adds no constraint, or refuses the whole translation with a
`CandidateWithheldReason` code.

| Condition                                                | Candidates                                                                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `a AND b`                                                | the conjuncts that translate, ANDed; every roster kept as an option                                          |
| `a OR b`                                                 | every disjunct translated: searches ORed, rosters merged, a search and a roster as a **union**               |
| `user.x == v`, `user.x` alone (boolean)                  | `profile.x eq v`                                                                                             |
| `<`, `<=`, `>`, `>=` on a number                         | `profile.x lt/le/gt/ge n`                                                                                    |
| `String.startsWith(user.x, "s")`                         | `profile.x sw "s"`                                                                                           |
| `String.stringContains(user.x, "abc")`, 3+ characters    | `profile.x co "abc"`                                                                                         |
| `user.status == "ACTIVE"`                                | `status eq "ACTIVE"`                                                                                         |
| `isMemberOfGroup`, `isMemberOfAnyGroup` (literal ids)    | those groups' rosters, used as the candidates directly                                                       |
| `user.x != null`, string                                 | `profile.x pr`, once `userSearchPresentEmptyString` is verified                                              |
| `user.x != null`, number / integer / boolean             | `profile.x pr`, once `userSearchPresentZeroFalse` is verified                                                |
| `Arrays.contains(user.arr, "v")`                         | `profile.arr eq "v"`, once `userSearchEqMatchesArrayElement` is verified                                     |
| `isMemberOfGroupName…` (eq, `StartsWith`, `Contains` 3+) | the rosters of every group `GET /api/v1/groups?search=` finds, once `groupSearchCoversEveryType` is verified |

Refused: negation, `String.endsWith`, a `co` literal under three characters, an attribute under
a transform, the other `Arrays.*` functions, `isMemberOfGroupNameRegex`, and an attribute that
shares a top-level field's name. Every user search also names every status, so a bare search's
default status set never narrows the population.

- **The smallest complete roster wins.** When the condition's groups are walked anyway for the
  evaluator's group context, the preview reads every roster option and `rulePreviewAssembly`
  keeps the smallest one that was read whole. Otherwise it reads the option naming the fewest
  groups. A union de-duplicates by user id.
- **Name-based group searches** run as their own operation before the rest
  (`useOktaApi/rulePreviewReads.ts`), each page scheduled with `logQuery: false`. A name that
  finds more than `MAX_GROUPS_PER_NAME_SEARCH` (50) groups reads none of their rosters and
  withholds its counts as `group-names-over-cap`.

### Preview within a group

- **States** (`GroupScopeState`): `unpicked`, then `sizing` (reading
  `GET /api/v1/groups/{id}?expand=stats`), then `sized` with the member count, the holding mode
  and the walk's quote. `size-failed` when the count cannot be read, and `too-large` above
  `MAX_SCOPED_MEMBERS` (100,000), refused before any walk. `walking` reports members read, and
  `held` ends in a stop code (`finished`, `capped`, `cancelled`, `failed`, `rows-dropped`). Any
  stop but `finished` withholds every total.
- **Full or projected.** At `FULL_PROFILE_CEILING` (10,000) members or fewer, each member's whole
  profile is held with id, status and the account dates. A larger group, or one with no reported
  count, keeps identity fields plus only the attributes the condition reads
  (`scopeProjection.ts`). `credentials`, `managedBy`, `_links` and `_embedded` are never held.
- **Stale attributes.** An edit that reads an attribute a projection dropped renders
  `stale-attributes` with a **Re-read**, never a count, because a dropped attribute must never
  read as unset ([ADR-0004](./adr/0004-absent-attribute-is-null.md)).
- **Reuse.** One walk per group per builder session. A held scope is re-decided on every settled
  edit at no request cost, marked `stale` while the debounce is pending.
- **Counts are the group's.** Org totals are withheld
  (`ORG_TOTALS_WITHHELD_TEXT`). A target's joiners are stated only when its whole roster is held,
  otherwise `members-not-read`. Leavers withhold as `rule-credit-not-read`, because the walk does
  not read which rule added each member.
- **Lifetime.** React state only: never `entityCache`, IndexedDB, `chrome.storage` or a log
  (codes and counts only). It is dropped on unmount or org change, and an inactive tab stops a
  walk.

### One outcome

`useBuilderPreview` folds the candidate and group-scope paths into one view, in this order: a
run in flight, a finished preview for the current text, a held group scope, then the offer.
`RulePreviewBody` renders it as one `PreviewOutcome`. `defaultStatusScope` is verified, so the rows below **matches** are not
withheld as `status-scope-unverified`.

- **"Would leave" is withheld** until `conditionEditRemovesNonMatching` is verified, Okta credits
  the membership to this rule, and no other active rule on the group matches them.
- **Impact and the pinned user.** The one-hop impact comes from the org snapshot, and its app
  list covers only Group Push apps, the only apps the snapshot walks assignments for. The pinned test user is the user open in the Okta tab, loaded on a press with
  its cost stated and read clause by clause (`PinnedUserCheck`).

## Saving

**A condition is edited as patches to its text and saved only through `editRuleConditionVerb` /
`createRuleVerb`** (`src/sidepanel/selection/verbs/ruleCondition.ts`), run by
`useRuleConditionRun` through the house `VerbRunner` ([selection-verbs.md](./selection-verbs.md)).
Nothing else writes a condition.

- **The gate is `builderSaveGate`** (`ruleBuilderSave.ts`). It reads codes only: whether a tab is
  connected, the rule's status, `putAcceptsExpressionChange`, the parse state, whether the draft
  differs from what Okta holds, and the admin-group preflight's findings (the read made before a write). The fact gates only a
  changed condition, so a draft that changes only the name or targets saves while it is pending.
  A new rule rests on no pending fact and needs a name and at least one target group.
- **A withheld verb is omitted, never disabled.** The Condition section's description states the
  first reason that holds (`saveWithheldText`), once. The exception is `not-connected`: with no
  Okta tab the rung says so in one warning `AlertMessage` at its top (`DISCONNECTED_NOTICE`). **Copy expression** is always on the strip and copies unparseable
  text exactly as written.
- **Unparseable text never saves. A condition the evaluator cannot answer may.** Its confirm then
  says who it adds is not predicted, and why.
- **Ranking.** Save or Create is the `primary` and Copy is `secondary`. **Undo edit** and **Redo
  edit** are reversible row verbs, each omitted while it has no entry to step to. **Save &
  activate**, **Create & activate** and **Discard draft** have no symmetric undo, so they sit
  behind **More**, and **Discard draft** confirms in a `Modal` that it drops the condition, name,
  targets and edit history. Every write opens the verb's confirm first.

- **Group pickers search through `useRuleGroupSearch`.** Once the org snapshot's groups walk has
  finished for the connected org (`OrgEntityIndex.origin` equals `oktaOrigin`, and
  `groups.complete` is set), it matches anywhere in the name, case-insensitively, from one
  character, capped at 20, at zero requests. Until then it uses Okta's `q=` search, which
  matches only the start of a name and needs two characters (`GroupSearch.minQuery`).
- **The envelope is edited in the rung** (`RuleEnvelopeSection`). **Name** has a live `n/50`
  counter. **Assign to** holds the targets as removable chips with an `n/100` counter. **Except**
  counts the rule's excluded users and lists them on **Review**, read-only, warning from 90 of
  Okta's 100. Staged values live in the draft's `envelope` (`useRuleEnvelope`). Removing a
  target states its consequence beside the chips and in the confirm (`removalConsequence`).
- **Admin-group preflight.** Only targets the draft **adds** are read, and only at the verb's
  preflight, never per pick: `GET /api/v1/groups/{id}/roles`, one per added group, in one
  `runOperation` (`useAdminTargetCheck`). A group with admin roles refuses the confirm, shows
  beside the target with **Remove target**, and withholds Save until it is removed. A `403` or a
  failed read is stated as **not checked**, never as clear. Okta's own response is the pending
  `adminGroupTargetRejected` fact, worded by `adminTargetNote`.
- **The write.** `planRuleEdit` (`src/shared/rules/ruleEdit.ts`) plans it and `executeRuleEdit`
  (`src/sidepanel/hooks/ruleEditRun.ts`) runs it. It re-reads the rule and refuses if the rule
  changed since the draft began, comparing the expression byte for byte, then runs
  pause/save/resume through `runOperation`. A new rule is `executeRuleCreate`.
- **The confirm quotes a preview only for the exact text being saved.** The rung passes the
  `PreviewSummary` only when its `expression` equals the draft byte for byte, and the verb checks
  again.
- **After a run.** A landed save drops the draft and records an undo entry
  (`UPDATE_RULE_CONDITION` when the expression changed, `UPDATE_RULE_TARGETS` for a name or
  target edit) and an audit record; a create records an audit record only. **Undo** opens the
  History tab's own confirm (`AuditLogUndoModal`) through `useUndoAction`, writes the previous
  definition forward, and refuses on drift. Its consequence for memberships already granted is
  `conditionRestoreConsequence`, withheld while `conditionEditRemovesNonMatching` is pending.
- **Facts override for tests.** `RuleConditionFactsProvider` swaps the facts for a subtree so a
  test or story can render a fact as verified. Production mounts none.

## Facts pending live verification

The facts live in [`src/shared/rules/ruleConditionFacts.ts`](../src/shared/rules/ruleConditionFacts.ts),
one entry per fact: the question, the feature it gates (`gates`), the copy for each state, and
`howToVerify`, the exact steps. **Sixteen of the seventeen facts are pending, and
`defaultStatusScope` is verified.** Only a live-org check by the maintainer moves a fact to
verified: run the steps against a test org with fake placeholders (`00gFAKE…`,
`user@example.com`), delete the probe rules afterwards, then set the entry's `state` to
`{ status: 'verified', value, verifiedOn }`. Copy everywhere (the panel and the guide) branches on
the fact's state, so recording one moves no sentence.

`defaultStatusScope` was recorded 2026-10-06 on the maintainer's instruction from Okta's support
article "Group Rule Restrictions", not from a live check: a rule with no status clause reaches
every status except DEPROVISIONED. It opens the step-down's status row and the "would be
members" total.

The pending facts, by what each withholds while pending (each entry's `gates` states it exactly):

- **Saving and undo:** `putAcceptsExpressionChange` (also the **Edit condition** label),
  `conditionEditRemovesNonMatching` (also the undo's membership line), `adminGroupTargetRejected`,
  `expressionLengthLimit` and `getInternalPropertyStatus`.
- **Candidate search:** `userSearchEqCaseSensitivity`, `userSearchEqMatchesArrayElement`,
  `userSearchPresentEmptyString`, `userSearchPresentZeroFalse` and `groupSearchCoversEveryType`.
  Those conditions preview only within a chosen group.
- **Sentence editor:** `stringEndsWithAccepted` and `anyGroupNameAccepted`. A condition already
  written with the function is read and shown, and not offered while the fact is pending.
- **Custom-expression editor:** `signInDeviceProfileAccepted`, `oieListReceiverAccepted`,
  `signInNullOutcome` and `signInExpressionLengthLimit`.

## Not built

- **Read-only mode.** The panel cannot detect admin roles, so it cannot tell which admins are
  read-only. A 403 shows up as a rejected step.
- **A status-scope picker** waits on `getInternalPropertyStatus`.
- **Exclusion editing, fragment recovery, a value picker, a mover simulator, a rule from a
  group's members, rule health.** Each has an entry in [features-plan.md](./features-plan.md).
