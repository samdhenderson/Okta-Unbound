# Rule builder

The rule builder is the Rules-tab rung where an admin writes a group-rule condition, as text or as
expression blocks, and its name and target groups. It lints Okta's quirks while they type, previews who
the condition catches, and saves through deactivate → update → reactivate. **Status: shipped,
behind sixteen facts that wait on a live-org check** ([below](#facts-pending-live-verification)): a
pending fact keeps the feature it gates withheld, and the builder says so.

Code: the rung is `src/sidepanel/components/rules/builder/` (entered through `RuleBuilderRung`);
the pure engine is `src/shared/rules/` (`ruleParser.ts`, `clauseShape.ts`, `dialect/`, `builder/`).
The user guide shows it in the Rules chapter (`src/guide/chapters/parts/ruleBuilder.tsx`).

Read with [claims.md](./claims.md): every number and consequence the builder shows follows its
assert-or-withhold rule.

## Entry and drafts

- **Ways in.** The rules strip's **New rule** (`newRuleEntry`); a rule's _When_ card, which reads
  **Edit condition** only where a changed condition could save and **Draft condition** otherwise
  (`conditionEntryLabel`: the fact is verified and the rule is not Broken); a group's **Create
  feeding rule**; and Home's **Build**. The builder's crumb uses the same label.
- **Seeding from another tab.** Create feeding rule and Build send a
  `{ type: 'rule', draft: RuleBuilderSeed }` intent through `NavigationContext` (handler
  `ruleDraft`). The seed is `{ groupId, expression?, name? }` and carries established values only:
  the group is the page the reader was on, and an expression is one the reader built. Nothing is
  guessed. `useRuleSeedRequest` writes it as a fresh `new:<n>` draft, one-shot: the group as the one
  target (`seedEnvelope`) and the trimmed expression as its text. The group rung reloads its feeding
  rules on the first return after a hand-off (`useFeedingRuleHandoff`). With no `ruleDraft`
  handler, both surfaces omit the control.
- **Drafts** live in `useRuleDrafts`, held by `RulesTab`: in memory only, keyed `rule:<id>` or
  `new:<n>`, kept across popping the rung and switching tabs, never persisted. A draft edited back
  to its starting text is dropped, so the rule rung's _Unsaved draft_ notice means the text
  differs. A new rule's starting text is empty, so **Discard** and a landed create both empty the
  slot.
- **The starting text is the rule as Okta holds it.** The listed rule's `conditionExpression` is
  the raw text, except that a rule with no expression gets the display sentinel, and a list
  restored from storage may carry none. So the rung reads the raw rule once per rule version
  (`useLoadedRawRule`, gated on `isActive`) and edits against its expression and exclusions. A
  failed read falls back to the listed rule.

## The condition

- **One parser, with spans.** The builder parses with the evaluator's own jsep configuration
  (`src/shared/rules/ruleParser.ts`), extended with source spans. A second parser would let the
  builder's reading of a condition drift from the evaluator's verdict on it.
- **Text is the source of truth** ([ADR-0014](./adr/0014-rule-condition-edited-as-text-patches.md)).
  A draft is its source string plus that string's parse. Every edit, whether a visual block, a lint
  fix or an envelope change, is a text patch followed by a re-parse. Bytes nobody touched never
  change, so switching between visual and text mode loses nothing.
- **Islands.** A subtree the expression tree does not model renders as an island: shown as
  written, with its reason, edited as text. Text that does not parse becomes one island covering the whole
  source. It can be copied, but it never saves.
- **Visual and Text** are one section (`ConditionEditor`) with a toggle. The mode lives in the
  draft store (`RuleDrafts.modeOf`/`setMode`), apart from the text, so switching editors is not an
  edit. Visual mode is the sentence editor (`sentence/SentenceEditor`;
  [rule-expression.md](./rule-expression.md#the-sentence-editor)): `useSentenceEditing` runs each
  sentence-lens intent and writes the patched text. A value that does not fit is refused, never
  coerced. A refused edit changes nothing and states why under its row (`sentenceCopy`).
  A kept row's **Edit in Text**, and a lint finding's location, open the text editor with the span
  selected. Rows are keyed by position, so a value field keeps its caret while its span moves.
  Focus follows an edit to the moved, new or neighbouring row, and to **+ Add condition** when the
  only row goes; **Back to edit** lands on the first row (`useConditionMode.focus`).
  **+ Add condition** is a search over four icon tabs — Attributes, Groups, Tests, Structure
  (`ADD_TABS`); a typed query reads every tab at once and the strip steps aside. The Groups tab
  lists groups to add only with the org's group search wired, which is the scheduler-routed
  `searchGroups` of a connected tab; without it the tab says so rather than going empty.
- **Draft undo is the editor's, in both modes.** `useDraftHistory` holds condition-text snapshots
  per draft key in memory, at most `DRAFT_HISTORY_LIMIT`, owned by `RuleBuilderRung` so each key
  keeps its own across remounts. A discrete edit (visual intent, lint fix, accepted suggestion,
  paste) is one entry; keystrokes, in the text area or a block's value field, fold into one entry
  per word, broken by a pause of `TYPING_PAUSE_MS` or a switch to deleting. A write may pass the lens's
  `StatusMessage`; the entry keeps it and undo/redo report it as `lastStep`, worded by
  `undoText` ("Undid: …"), with a plain "Undid the last edit" when none was passed. Cmd/Ctrl+Z,
  Shift+Cmd/Ctrl+Z and Ctrl+Y (`useUndoShortcuts`) replace the browser's undo in the controlled
  text area, whose own stack never saw the programmatic edits; the attribute and function pickers'
  searches keep native undo (`data-native-undo`). The Undo, Redo and Discard verbs belong to the
  rung's action bar, not the Condition card. Discard and a landed save clear the history. The
  envelope (name, targets) is not in it.
- **The Condition card's header** is `Eyebrow as="h3"` "Condition" on the left and the shared `Tabs`
  (Visual | Text) on the right; the mode lives in the draft store (`useConditionMode`).
- **Text mode is the `Textarea` alone** (8 rows), with its completions and the lint list. There is no
  read-back and no length line; a parse status shows only on failure, as the field's error with a
  line and character ("A quote opens here and never closes. Line 1, character 14."). The sentence
  is keyed by `ParseErrorKind` (`shared/rules/parseErrorKind.ts`, classified once at the parse
  boundary by `parseFailureDetail`), worded in `ruleBuilderCopy.parseFailureText`; no gate reads a
  message string. Kinds: `unclosed-quote`, `unclosed-paren`, `unclosed-call`, `unclosed-brace`,
  `unclosed-bracket`, `unknown-character`, `ended-early`, `unexpected-token`, `missing-colon` (on a
  mapping surface: "A mapping needs “? value : otherwise value” after the condition."), `unreadable`.
- **Text that does not parse blocks Visual.** The Visual tab stays focusable with
  `TabItem.unavailableReason` ("Fix the text first. Visual can only show text that parses."), and
  `useConditionMode.setMode` refuses `visual` while the text is `invalid`. Under the field:
  **Restore the last version that parsed** (the draft's last parsing text, held in memory only,
  written back as one undo entry) and "Visual comes back once the text parses." Save is withheld by
  `builderSaveGate`, unchanged.

## Expression catalog and tree

`dialect/catalog.ts` types every Okta EL function and declares each surface an expression is
written for (`groupRule`; `profileMapping`, declared and not built): its sources, its result type,
and which functions it allows or refuses with a reason code. `builder/tree/` projects a parse into
a typed tree, prints any node with a proved round-trip, and edits by node path as text patches. Visual
mode's blocks and every lint fix are built on them; the tree is the builder's only projection.
The sentence editor is a lens over the same tree, driven by the surface and printed by its
dialect ([ADR-0016](./adr/0016-the-sentence-lens-is-the-cross-surface-editing-model.md)).
Detail: [rule-expression.md](./rule-expression.md).

## Lint

The engine is `src/shared/rules/builder/lint/`: `lint(doc, ctx)` returns findings with a code, a
severity, a span and an optional fix (text patches); the words are `lintCopy`. The context is what
the panel already holds (`useRuleLintContext`): the schema, the loaded rules, and the snapshot's
groups **only when its walk completed**, because pinning a name-based reference to ids is exact only
over every group. A field the context lacks makes its lints silent, never clean. Envelope findings
(`name-*`, `targets-*`) show beside the envelope's fields; the rest under the condition
(`RuleLintList`).

**Type and surface lints read the typed tree** (`lint/tree.ts` projects it once per draft on
`groupRule`). A type the tree leaves `unknown` never fires. `arg-count` is a catalog call whose
argument count its signature does not accept; it supersedes `unevaluable-here`'s `fn-arity` for the
same clause. `arg-type-mismatch` is a known argument type in a slot of another type (`any` slots
accept all). `refused-function` is the tree's `CallNode.refused`, plus any refused call inside an
island. `not-a-boolean` is a root or clause the tree infers to a string, number or list.
`source-outside-surface` is an `outside-sources` island (`app.*`, `session.*`).
`compare-type-mismatch` is any comparison whose sides have known, different types, except where
`number-string-mismatch`, `boolean-string-mismatch` or `list-attribute-equality` already reports it.

**Data-backed lints read only what the preview holds.** `useBuilderPreview` hands its
`population` (a finished preview's candidates, tied to the text that read them, or a held group
scope) through `onPopulationChange` into the lint context. Nothing is read to fill it
(`shared/rules/builder/lint/population.ts`). `case-variants`: a bare `user.x == "Literal"` whose
value is held in other cases, with exact counts and their scope; its fix is the Aa edit
(`String.toLowerCase(user.x) == "literal"`), built over the typed tree and printed by `printNode`,
offered on a comparison reached from the root through groups alone, at most two groups deep.
`zero-matches`: a clause no user matches, stated only from a finished group walk (as a count of
that group), or from complete candidates for a clause reached from the root through `or` alone.
Custom user-type info is not a lint: `type` is not read (I-058).

## Preview

Who the condition places, exact or absent: a candidate search the evaluator decides, or the
members of a group the reader picks when no search bounds the condition. The narrowing table, the
group scope's states and what it holds are in [rule-preview.md](./rule-preview.md).

## Saving

**The rule: a condition is edited as patches to its text and saved only through
`editRuleConditionVerb` / `createRuleVerb`** (`src/sidepanel/selection/verbs/ruleCondition.ts`), run
by `useRuleConditionRun` through the house `VerbRunner` ([selection-verbs.md](./selection-verbs.md)).
Nothing else writes a condition.

- **The gate is `builderSaveGate`** (`components/rules/builder/ruleBuilderSave.ts`). It reads codes
  only: whether a tab is connected, the rule's status, `putAcceptsExpressionChange`, the parse
  state, whether the draft differs from what Okta holds, and the admin-group preflight's findings.
  The fact gates only a changed condition: a draft that changes only the name or targets saves
  while it is pending. A new rule rests on no pending fact, and needs a name and at least one
  target group.
- **A withheld verb is omitted, never disabled.** The Condition section's description states the
  first reason that holds (`saveWithheldText`), once. The exception is `not-connected`: with no Okta
  tab the rung says so in **one** warning `AlertMessage` at its top (`DISCONNECTED_NOTICE`: what
  still works, what does not, open an Okta tab), and no field, description or card repeats it. The
  alert reads the gate's `not-connected` code, never its text. **Copy expression** is always on the
  strip and copies unparseable text exactly as written.
- **Unparseable text never saves. A condition the evaluator cannot answer may.** Its confirm then
  says who it adds is not predicted, and why.
- **Ranking.** Save or Create is the `primary`; Copy is `secondary`. **Undo edit** and **Redo edit**
  are reversible row verbs (each undoes the other, so no confirm), each omitted while it has no
  entry to step to. **Save & activate** (inactive rule), **Create & activate** and **Discard
  draft** have no symmetric undo, so they sit behind **More**. Every write opens the verb's confirm
  first; **Discard draft** opens a `Modal` saying it drops the condition, name, targets and edit
  history, and cannot be undone.
- **Order.** Envelope, then **Condition**, then **Who this catches**, with nothing between the last
  two: the lint list belongs to the condition and renders inside it.
- **The envelope is one white card.** Regions are `Eyebrow`s, the name is an `Input` whose hint is
  the live `n/50` count, and findings and excluded users are flat rows, not cards. There is no **Applies to** line; the status
  scope is stated in the preview's step-down.
- **Group pickers search through `useRuleGroupSearch`.** Every `RuleTargetPicker` gets its search
  from this hook: the builder's targets, membership blocks and preview scope, and the detail page's
  target editor. Once the org snapshot's groups walk has finished for the connected org
  (`OrgEntityIndex.origin` equals `oktaOrigin`, and `groups.complete` is set), it matches anywhere
  in the name, case-insensitively, from one character, ranked prefix, then word start, then the
  rest, capped at 20, at zero requests. Until then it uses Okta's `q=` search, which matches only
  the start of a name and needs two characters. The searcher carries its own minimum
  (`GroupSearch.minQuery`), so the minimum reaches every picker through the props that already pass
  the searcher down.
- **The envelope is edited in the rung** (`RuleEnvelopeSection`, above Condition). **Name** is an
  `Input` with a live `n/50` counter. **Assign to** holds the targets
  as removable chips with an `n/100` counter, and adds through `RuleTargetPicker`. **Except** counts
  the rule's excluded users and lists them on **Review**, read-only, warning from 90 of Okta's 100.
  Staged values live in the draft's `envelope` (`useRuleEnvelope`); a field edited back to where it
  started is dropped. The same values feed the lint context, the gate and the verbs' `next.name` /
  `next.groupIds`. Removing a target states its consequence beside the chips and in the confirm
  (`removalConsequence`).
- **Admin-group preflight.** Only targets the draft **adds** are read, and only at the verb's
  preflight, never per pick: `GET /api/v1/groups/{id}/roles`, one per added group, in one
  `runOperation` (`useAdminTargetCheck`, `hooks/groupAdminRoles`). A group with admin roles refuses
  the confirm, shows beside the target with **Remove target**, and withholds Save until it is
  removed. A `403` or a failed read is stated as **not checked**, never as clear. Okta's own
  response is the pending `adminGroupTargetRejected` fact, worded by `adminTargetNote`.
- **The write.** `planRuleEdit` (`src/shared/rules/ruleEdit.ts`; `planTargetEdit` is a wrapper)
  plans it and `executeRuleEdit` (`src/sidepanel/hooks/ruleEditRun.ts`) runs it;
  `executeRuleTargetWrite` is a target-only view. It re-reads the rule and refuses if the rule
  changed since the draft began, comparing the expression byte for byte, then runs
  pause/save/resume through `runOperation`. A new rule is `executeRuleCreate`.
- **The confirm quotes a preview only for the exact text being saved.** `useBuilderPreview`
  exposes its finished answer as a `PreviewSummary`; the rung passes it only when its `expression`
  equals the draft byte for byte, and the verb checks again.
- **After a run.** Anything sent re-reads the rules. A landed save drops the draft, and the editor's
  baseline holds the saved text until the reloaded rule replaces it (`useSavedBaseline`). A save
  records an undo entry (`UPDATE_RULE_CONDITION` when the expression changed, `UPDATE_RULE_TARGETS`
  for a name or target edit) and an audit record; a create records an audit record only. **Undo**
  opens the History tab's own confirm (`AuditLogUndoModal`) through `useUndoAction`, writes the
  previous definition forward, and refuses on drift; what it means for memberships already granted
  is `conditionRestoreConsequence`, withheld while `conditionEditRemovesNonMatching` is pending.
  **Resume** and **Activate** use the tab's rule lifecycle; **Review** and **Open rule** open the
  rule's rung; **Back to edit** returns focus to the editor.
- **Facts override for tests.** `RuleConditionFactsProvider` swaps the facts for a subtree, so a
  test or story can render the builder as it will behave once a fact is verified. Production mounts
  none.

## Facts pending live verification

The facts live in
[`src/shared/rules/ruleConditionFacts.ts`](../src/shared/rules/ruleConditionFacts.ts), one entry
per fact. Each entry holds the question, the feature it gates, the copy for each state, and
`howToVerify`, the exact steps. **Sixteen of the seventeen facts are pending; `defaultStatusScope` is verified.** A pending fact
keeps its feature withheld. Only a live-org check by the maintainer moves a fact to verified: run the steps, then set its `state` to
`{ status: 'verified', value, verifiedOn }`. Use a test org and fake placeholders (`00gFAKE…`,
`user@example.com`), and delete the probe rules afterwards. Copy everywhere (the panel and the
guide) branches on the fact's state, so recording one moves no sentence.

- [ ] `conditionEditRemovesNonMatching`: after a condition PUT and reactivation, does Okta remove
      people the rule added who no longer match? Check at reactivation, at their next profile
      update, and never. This gates the "would leave" tile and the undo's membership line.
- [x] `defaultStatusScope`: which user statuses does a rule with no status clause add? Recorded
      2026-10-06 on the maintainer's instruction from Okta's support article "Group Rule Restrictions", **not a
      live check**: every status except DEPROVISIONED (the article names Locked Out, Staged,
      Suspended, Password Reset and Pending User Action as reached, and Deactivated and Deleted as
      not; ACTIVE and PASSWORD_EXPIRED are not named). This opens the step-down's status row, the
      "would be members" total.
- [ ] `getInternalPropertyStatus`: does Okta accept `user.getInternalProperty("status")`, and which
      strings does it return? Also record whether Okta accepts `user.status`. This gates the
      status-scope picker and evaluator support (the evaluator does not support the call today).
- [ ] `putAcceptsExpressionChange`: does `PUT /api/v1/groups/rules/{id}` on an inactive rule store
      a changed `conditions.expression.value` byte for byte? This gates Save of a changed condition
      on an existing rule, and the **Edit condition** label.
- [ ] `expressionLengthLimit`: what is Okta's maximum expression length, and is it counted in
      characters or bytes? This gates the length lint as a blocker.
- [ ] `adminGroupTargetRejected`: does Okta reject a rule that targets a group holding admin roles,
      and what is the error shape? This gates the admin-group save preflight's consequence line.
- [ ] `userSearchEqCaseSensitivity`: is `search=profile.x eq "v"` case-sensitive? This gates
      candidate search for case-folded clauses.
- [ ] `userSearchEqMatchesArrayElement`: does `search=profile.arr eq "v"` return every user whose
      array holds `"v"` as any element? Gates candidate search for `Arrays.contains`. Verify: add a
      string-array attribute `fakeRoles`; create A `["FakeRoleA", "FakeRoleB"]`, B `["FakeRoleB"]`,
      C unset; search `eq "FakeRoleA"` (A missing: false, stop), then `eq "FakeRoleB"` (A and B:
      true; A missing: only the first element is searched, false).
- [ ] `userSearchPresentEmptyString`: does `search=profile.x pr` return a user whose string is
      `""`, or does Okta never store `""`? Gates candidate search for a string "is set" clause.
      Verify: set a user's `nickName` to `"FakeNick"`, then `""`; read the user (absent or null:
      stored-as-absent, stop); else search `profile.nickName pr` (returned: present-matches-empty;
      not: present-skips-empty).
- [ ] `userSearchPresentZeroFalse`: does `pr` return a number attribute of `0` or a boolean of
      `false`? Gates candidate search for a number, integer or boolean "is set" clause. Verify: add
      `fakeCount` (integer) and `fakeFlag` (boolean); create A with `0` and `false` (read back to
      confirm), B with neither; search `profile.fakeCount pr` and `profile.fakeFlag pr` (A in both:
      true; A missing from either: false; B returned: file an issue).
- [ ] `groupSearchCoversEveryType`: does `GET /api/v1/groups?search=profile.name eq "n"` return
      `OKTA_GROUP`, `APP_GROUP` and `BUILT_IN` groups alike? Gates the rosters and group context
      for every name-based membership function. Verify: pick one group of each type (create "FAKE
      Scope Okta"; an app group; Everyone); search each by exact name with `eq`, then `sw` on its
      first four characters, then `co` on three middle characters (every group returned by all
      three: true; any type missing: false).

- [ ] `stringEndsWithAccepted`: does Okta accept `String.endsWith(user.x, "suffix")` in a group rule,
      and does a rule using it add exactly the users whose value ends with the suffix? Okta's
      reference does not list the function. Gates offering **ends with** / **does not end with** in
      the sentence editor; a condition already written with it is read, never offered. Verify: the
      steps in the fact's `howToVerify`.
- [ ] `anyGroupNameAccepted`: does Okta accept `isMemberOfAnyGroupName("a", "b")` in a group rule,
      adding exactly the users in a group of one of those names? Okta's reference does not list it.
      Its own fact, apart from `stringEndsWithAccepted`, because the two are accepted or refused
      independently. Gates offering membership of any group by name in the sentence editor.
- [ ] `signInDeviceProfileAccepted`: does Okta accept `device.profile.*` in an app sign-in policy
      rule's custom expression? Okta's Identity Engine reference says device attributes work with
      federated claims only, and its help center uses them in app sign-in rules. Gates offering
      device attributes in the custom-expression editor; one already written is read and shown.
- [ ] `signInNullOutcome`: when an app sign-in rule's custom expression reads a property with no
      value or a method throws, does the rule not match, is sign-in denied, or does Okta report an
      error? Gates any line stating what a missing attribute does to a sign-in rule.
- [ ] `signInExpressionLengthLimit`: what is the longest custom expression Okta accepts in an app
      sign-in rule, and in what unit (characters or bytes)? Gates a length check in the
      custom-expression editor.
- [ ] `oieListReceiverAccepted`: does Okta accept a list literal as a method receiver in an app
      sign-in rule, as in `{"Sales", "Ops"}.contains(user.profile.department)`? Gates offering
      **is one of** and **is not one of** in the custom-expression editor; an expression already
      written that way is read and shown.

## Not built

These are not part of the builder, each for a stated reason:

- **Read-only mode.** The panel cannot detect admin roles, so it cannot tell which admins are
  read-only. A 403 shows up as a rejected step.
- **Exclusion editing, fragment recovery, a status-scope picker.** Each is parked with its reason in [features-plan.md](./features-plan.md), or waits on a fact above.
- **Value picker, mover simulator, rule from a group's members, rule health.** Each is its own
  feature with its own entry in [features-plan.md](./features-plan.md).
