# Sentence editor: test retarget ledger

Visual mode now mounts `SentenceEditor` in place of `ExpressionEditor`. The 19
tests in `RuleBuilderView.visual.test.tsx` (14) and
`RuleBuilderView.history.test.tsx` (5) that looked up the block UI were
retargeted assertion by assertion onto the sentence editor's controls. No
assertion was deleted or loosened; each test proves the same behavior.

## `RuleBuilderView.visual.test.tsx`

| Test                                  | Old query                                                                                                                               | New query                                                                                                              |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| shows blocks, not the text field      | combobox "Comparison" has value `eq`                                                                                                    | combobox "Operator" has value `is`                                                                                     |
| writes an operator change             | select "Comparison" to `ne`                                                                                                             | select "Operator" to `isNot`                                                                                           |
| comparison with null                  | no "Compared with" textbox; text `null` shown                                                                                           | no "Compared with" textbox; operator reads `isNotSet` (see Design change)                                              |
| switches to text and back             | text "Kept as written"                                                                                                                  | button "frobnicate(user.title). Open in Text to edit" (the kept chip)                                                  |
| deletes a block                       | button "Delete Condition: …"                                                                                                            | the row's "More actions for …" button, then menuitem "Delete"                                                          |
| wraps in Lower case                   | group "Slot holds: Value" > button "Function"; searchbox "Search functions"; button "Lower case"                                        | subject chip "user.title"; combobox "Search attributes"; option "Lower case"                                           |
| switches a group between All and Any  | group "Match" > button "Any"                                                                                                            | combobox "Match" set to `any`                                                                                          |
| adds a condition                      | button "And: add a condition"; textbox "Search attributes"; button `user.department`                                                    | button "+ Add condition"; combobox "Search attributes, groups or tests"; option `user.department`                      |
| hands an island to the text editor    | button "Edit as text"                                                                                                                   | the kept chip "frobnicate(user.title). Open in Text to edit"                                                           |
| unparseable text offered only as text | text "This expression does not parse, so the editor has no blocks to show."; button "Edit as text"; no button "Delete Kept as written…" | text "This text does not parse, so Visual has nothing to show."; button "Edit in Text"; no "More actions for …" button |
| negated boolean attribute             | text "Okta's result for users where this is not set is not verified."                                                                   | same text (needed a fix, below)                                                                                        |
| focus after deleting (3 tests)        | button "Delete Condition: …"; button "Add condition"                                                                                    | the ⋯ menu's Delete; button "+ Add condition"                                                                          |

Unchanged and passing as written: the typed value, the refused edit, the
footer disclosure, the unparseable explanation, `!= true`, the dismissed
refusal, and Back to edit.

## `RuleBuilderView.history.test.tsx`

| Test                                    | Old query                             | New query                                             |
| --------------------------------------- | ------------------------------------- | ----------------------------------------------------- |
| restores the text a block edit replaced | button "Delete Condition: …"          | the row's ⋯ menu, menuitem "Delete"                   |
| Cmd+Z only while the rung is on screen  | buttons "Any" / "All", `aria-pressed` | combobox "Match" set to `any`; value `any` then `all` |
| redoes on Shift+Cmd+Z and Ctrl+Y        | button "Delete Condition: …"          | the row's ⋯ menu, menuitem "Delete"                   |
| steps with the header controls          | buttons "Any" / "All", `aria-pressed` | combobox "Match" set to `any`; value `all` then `any` |
| leaves nothing to undo after a discard  | button "Delete Condition: …"          | the row's ⋯ menu, menuitem "Delete"                   |

## Design change to review

`user.x == null` used to render a literal `null`. The sentence editor reads it
as the operator **is not set** (`operators.ts`, handoff README line 99), so
the old assertion that the text `null` appears cannot hold. The retarget
asserts what the new UI shows for the same source: no value field, operator
`isNotSet`. The row's accessible name still reads
`Condition: user.department == null`.

## Fixes in the sentence components

- `sentence/RowTile.tsx`: a row with no group around it (the whole of an
  unparseable expression) rendered a ⋯ menu whose Negate, Duplicate and Delete
  all refused with "Not applied: the expression does not parse". The old UI
  offered that row only as text, and the test pins it. The menu is now omitted
  for a row with no parent.
- `sentence/RowNotes.tsx` and `SentenceEditor.tsx`: `!user.isContractor` reads
  as a `none` group around one value, and the group's note ("Okta's result for
  users where this is not set is not verified.") had no row to show on when the
  group is the root. `RootNotes` now says it under the root line.

## Text mode

The Condition card's header is now `Eyebrow` + `Tabs` (Visual | Text); Text mode is the
`Textarea` alone, with a parse status only on failure (audit A5, D1, D2); the header's Undo edit,
Redo edit and Discard draft are gone, re-homed onto the rung's action bar by
`rule-builder/sentence-p5-rung` (`fb3d3558`). Switch tests moved from `group` + `button`
`aria-pressed` to `tablist` + `tab` `aria-selected`; the parse-failure sentence moved from
"Not a valid expression. Parsing stops at line L, column C." to a typed, plain sentence with
"Line L, character C." Retargeted, not loosened.

Removed, with what stays covered:

| Test or assertion                                                                                                         | Removed because                                                                        | What stays covered                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RulesTab.builder.test.tsx` "opens on the rule's live condition": `getByText('Parses')`                                   | the "Parses" word is deleted by design; status shows only on failure                   | the same test now asserts the field is not `aria-invalid`                                                                                                     |
| `RulesTab.builder.test.tsx` "states where unparseable text stops parsing": `getByText('Does not parse')`                  | the chars/validity line is deleted from Text mode                                      | the field's `aria-invalid` and its accessible description (the new sentence with position); `RuleBuilderView.text.test.tsx` adds the Visual tab standing down |
| `RuleBuilderView.stories.tsx` `ExistingRuleValid`: `getByText('Parses')`, `queryByRole('button', 'Discard draft')` absent | "Parses" deleted by design; Discard moved to the action bar                            | not `aria-invalid`; Discard covered on merge by RuleBuilderActionBar / RuleBuilderView.history tests in rule-builder/sentence-p5-rung                         |
| `RuleBuilderView.stories.tsx` `UnparseableText`: `getByText('Does not parse')`, `getByRole('button', 'Discard draft')`    | same                                                                                   | the field's description, `queryByText('Reads as')` still absent, Visual tab `aria-disabled`, the "Visual comes back" hint                                     |
| `RuleBuilderView.stories.tsx` `NewRuleEmpty`: `getByText('Empty')`, `'Parses'`, `'Reads as'`                              | the validity line and read-back are deleted from Text mode                             | typing a condition leaves the field not `aria-invalid`                                                                                                        |
| `RuleBuilderView.stories.tsx` `ExistingRuleValid`: button "Open group Full-time employees"                                | the "Reads as" read-back that carried the open-group buttons is deleted from Text mode | the group name still resolves where the sentence editor shows a membership row (`sentenceCopy.test.ts`)                                                       |
| `RuleBuilderView.history.test.tsx` "offers no Undo edit before the first edit"                                            | the header controls are deleted                                                        | covered on merge by RuleBuilderActionBar / RuleBuilderView.history tests in rule-builder/sentence-p5-rung                                                     |
| `RuleBuilderView.history.test.tsx` "steps with the header controls, disabling the one at its boundary"                    | same                                                                                   | covered on merge by RuleBuilderActionBar / RuleBuilderView.history tests in rule-builder/sentence-p5-rung                                                     |
| `RuleBuilderView.history.test.tsx` "leaves nothing to undo after a discard"                                               | the Discard draft button is deleted from the header                                    | covered on merge by RuleBuilderActionBar / RuleBuilderView.history tests in rule-builder/sentence-p5-rung                                                     |
| `RuleBuilderView.history.test.tsx` "undoes typing in the text editor": `Redo edit` is enabled                             | the header Redo is deleted                                                             | Shift+Cmd+Z now redoes, asserted on the field's value (stronger: the value, not an enabled button)                                                            |
| `guide/chapters/rules.stories.tsx` `BuilderEditUndone`, `BuilderLintFixed` (Undo edit / Redo edit buttons)                | same                                                                                   | Cmd+Z and Shift+Cmd+Z, asserted on the expression length and the field's text                                                                                 |

Added: `parseErrorKind.test.ts` (classification and offsets), `ruleBuilderCopy.test.ts` (sentences,
line and character), `RuleBuilderView.text.test.tsx` (field alone, error with position, Visual tab
blocked, Visual back once it parses, restore as one undo entry, no restore when nothing parsed),
and a `Tabs.test.tsx` case for `unavailableReason`.

The visual stories (`VisualTwoClauses`, `VisualWithIsland`, guide `BuilderEditUndone`) still queried the block editor's `Comparison` select and `Kept as written` well; they are retargeted to the sentence editor's `Operator` select (`eq` is now `is`) and its island copy, the same way the unit tests were in the previous retarget.

## Retired with the block editor

The block editor (`components/rules/builder/expression/`) had no mount left once
Visual mode took `SentenceEditor`, so it was deleted with its tests and stories:
63 files (36 sources, 6 test files, 21 story files), listed under "Files" below. Every deleted test case and story is
accounted for here as **(a)** retargeted onto the sentence side (file and test
named) or **(b)** a carve-out from `docs/testing.md`. The carve-outs used are:

- **(b1) subject deleted, and the behaviour belongs to UI that no longer exists:**
  kind pills (Text / Attribute / Function / List / Join text), the **+ And** /
  **+ Or** buttons and **And with…** / **Or with…**, the AND/OR badges, the
  Compare-an-attribute / Test-with-a-function toggle, the function picker, the
  per-part **Move earlier** / **Move later**, `ConditionPicker`'s chips.
- **(b2) the story renders a block that no longer exists**, and the same text now
  renders in a `SentenceEditor` story named in the row.
- **(b3) the assertion pins a static literal table** (the Tests list in the add
  picker).

Where a deleted test asserted a behaviour the sentence UI still has and nothing
covered it, a retargeted test was added in the same change (see "Added").
Sentence tests are `SentenceEditor.test.tsx` (**SE**) and
`useSentenceEditing.test.ts` (**UE**), both under
`components/rules/builder/sentence/`; lens and tree tests are under
`shared/rules/builder/sentence/` and `shared/rules/builder/tree/`.

### `ExpressionEditor.compare.test.tsx` (12)

| Deleted test                                              | Home                                                                                                                                                                                                        |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| offers both presence checks for text, numbers, true/false | (a) SE `offers both presence checks for text, numbers and true or false`                                                                                                                                    |
| writes != null for is set, with no value field            | (a) SE `writes != null for is set, with no value field`                                                                                                                                                     |
| writes == null for is not set, and moves between the two  | (a) SE `writes == null for is not set, and moves between the two`                                                                                                                                           |
| restores an empty value when a comparison is chosen again | (a) SE `restores an empty value of the attribute’s type when a comparison is chosen again`; lens `rowIntents.test` `drops the right side for an operator that takes none, and writes an empty one back`     |
| Ignore case: wraps and lowercases when turned on          | (a) SE `wraps the attribute and lowercases the value when turned on` (now a menu check)                                                                                                                     |
| Ignore case: unwraps, keeps the value as written          | (a) SE `shows the toggle as on, and unwraps the attribute keeping the value as written when turned off`                                                                                                     |
| Ignore case: folds a Starts with test, shows it on        | (a) SE `folds the text of a Starts with test`; the on state is `aria-checked` in the unwrap test                                                                                                            |
| Ignore case: not offered on a number or a presence check  | (a) SE `is disabled with its reason on a number comparison and on a presence check` (the item stays, disabled, with "Only for text comparisons"); tree `caseEdits.test` `refuses a number-typed attribute…` |
| + And: adds "title starts with" by test, then attribute   | (a) SE `offers a test on a row with no subject yet, and writes the row once its subject is picked`                                                                                                          |
| + And: offers only functions that return true or false    | (b3) the add picker's Tests are a fixed list (`addOptions.TESTS`), not a catalog filter; what the surface withholds is `availability.test` `offeredOperators` / `offeredSteps`                              |
| + And: a test whose first argument is a group             | (a) SE `adds a membership by a group-name test while typing` (writes `isMemberOfGroupNameStartsWith("Eng")`); `isMemberOfGroupName("")` itself has no entry point now, (b1) the function picker             |
| + And: still compares an attribute by default             | (b1) the Compare / Test toggle is gone; the search focuses on open: SE `focuses the search on open and returns focus to the add button on Escape`                                                           |

### `ExpressionEditor.names.test.tsx` (5)

| Deleted test                                                   | Home                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| builds `String.join(" ", first, last) == "Ann Lee"` from empty | (b1) there is no **Function** pill to start a `String.join` from; reading and editing one is SE `adds a text to a String.join and removes it again, never touching the separator`; lens `partIntents.test` `adds and removes a string of a String.join, never its separator`                                                 |
| builds a three-name join, then removes the one added last      | (a) the same SE test and `partIntents.test` (add and remove a string, separator untouched)                                                                                                                                                                                                                                   |
| builds `first + " " + last == "Ann Lee"` with Join text        | (a) SE `switches a value to joined text from its picker`, `adds a part to joined text, and removes it, leaving one part standing alone`; lens `valueIntents.test` `changes a value into text, a number, an attribute, joined text or a fallback`                                                                             |
| moves and removes parts; one part left stands alone            | (a) removal and "one left stands alone": SE `adds a part to joined text…` and `partIntents.test` `leaves the one part standing alone when one of two is removed`. (b1) **Move earlier** / **Move later**: the sentence UI has no part reorder; `tree/concatEdits.test` `swaps a part with its neighbour` still pins the edit |
| closes a part's open picker when the part moves                | (b1) with no part move there is no picker to close                                                                                                                                                                                                                                                                           |

### `ExpressionEditor.slots.test.tsx` (6)

| Deleted test                                               | Home                                                                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| shows what each side holds, pressed                        | (b1) kind pills; what each side holds is its chip or field (SE `Harness` queries throughout)                                    |
| switches a text value to an attribute in place             | (a) SE `switches a text value to an attribute in place from its picker`                                                         |
| switches an attribute to a typed value                     | (a) SE `writes what was typed in the value picker as text`                                                                      |
| closes a picker on Escape, focus returns to the opener     | (a) SE `closes a picker on Escape and returns focus to the chip that opened it`                                                 |
| a new function's empty argument has Attribute one tap away | (b1) kind pills; an argument's picker lists attributes first: SE `offers a function step on an attribute…`                      |
| names the typed kind by type; List only where a list goes  | (b1) kind pills; the type filter is `valueOptions`' `want`, exercised by SE `starts each type with an empty value of that type` |

### `ExpressionEditor.test.tsx` (19)

| Deleted test                                                      | Home                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| adds a condition reading the picked attribute                     | (a) SE `adds a condition reading the picked attribute and focuses its row`                                                                                                                                                                                                                      |
| focuses the search on open; Escape returns to the add button      | (a) SE `focuses the search on open and returns focus to the add button on Escape`                                                                                                                                                                                                               |
| + Condition alone on empty; + And / + Or once it has one          | (a) the empty half: SE `adds the first condition of an empty expression`. (b1) **+ And** / **+ Or**                                                                                                                                                                                             |
| filters attributes by title as well as name; says when none match | (a) SE `filters attributes by title as well as name` and `says when no attribute matches a subject search`                                                                                                                                                                                      |
| writes a number field only once it reads as a finite number       | (a) SE `writes a number field only once it reads as a finite number`                                                                                                                                                                                                                            |
| adds group membership by id from the group search                 | (a) SE `adds membership by id from the group search, naming the group the search returned`; lens `membershipIntents.test` `adds a membership row by one id or several…`                                                                                                                         |
| offers no Group membership choice with no group search            | (a) SE `offers no group by search when no group search is wired`                                                                                                                                                                                                                                |
| groups a block with the next, naming the word                     | (a) SE `groups a row with the next one from its menu`; lens `groupIntents.test` `groups with the opposite mode…`. The word is the status line's (`sentenceCopy.test`)                                                                                                                           |
| moves a focused block with Alt+Down, keeps focus                  | (a) SE `moves a focused row with Alt+Down and keeps focus on it`; UE `follows a moved row`                                                                                                                                                                                                      |
| deletes a focused block with Delete, focusing its neighbour       | (a) SE `deletes a focused row with Delete, focusing its neighbour`; UE `lands on the next row after a delete, else the previous`                                                                                                                                                                |
| keeps Backspace inside a value field to the field                 | (a) SE `keeps Backspace inside a value field to the field`                                                                                                                                                                                                                                      |
| states a refused move under its block; dismissing returns focus   | (a) SE `states a refused move under its row, and dismissing it returns focus there`, `keeps the notice on the row it was refused on…`; UE `returns focus to the row it was refused on when dismissed`; `RuleBuilderView.visual.test` `returns focus to the block when its refusal is dismissed` |
| opens a group past the indent limit as a focused view             | (a) SE `folds a group past the indent limit, and opens it as a focused view with a way back` (breadcrumb, current location focused, way back)                                                                                                                                                   |
| keeps the focused view open across an edit inside it              | (a) SE `keeps the focused view open across an edit inside it`                                                                                                                                                                                                                                   |
| returns to the whole expression when an edit dissolves the group  | (a) SE `returns to the whole condition when an edit dissolves the group in view`                                                                                                                                                                                                                |
| builds Doctor and Dermatology, or one of two groups               | (a) SE `builds Doctor and Dermatology, or a group, from an empty expression` (grouped with next, mode switched, membership added, evaluator verdicts kept). (b1) **+ And** / **+ Or**                                                                                                           |
| builds two nested groups joined by or, then nests under and       | (b1) **+ And** / **+ Or** / **And with…**; nesting is Group with next, `groupIntents.test` `groupWithNext` and `insertRow`, and `sentence.corpus.test` `(b, c) groupWithNext and ungroup regroup without losing a row`                                                                          |
| joins a nested group with a new condition from its More menu      | (b1) **And with…** / **Or with…**; a row is added to a group by **+ Add condition**: lens `groupIntents.test` `adds a row to a group with its own connective`                                                                                                                                   |

### `compareChoice.test.ts` (11 cases)

`compareChoiceOf` (6 rows), `compareChoices` (1) and `compareChoiceDraft` (4) pinned
the block editor's merged operator select. The lens's `operators` replaced it:
(a) `availability.test` `follows the type, and withholds ends-with while its fact is pending`;
`operators.test` `writes the handoff’s EL for every operator`, `reads every operator’s writing back as that operator, subject first`;
`rowIntents.test` `crosses between a comparison, a test call and its negation…`, `drops the right side for an operator that takes none…`, `changes nothing for the operator a row already has`.
SE covers the select through its controls (is set / is not set / restoring an empty value).

### `useExpressionEditing.test.ts` (24)

| Deleted test                                                   | Home                                                                                                                                                                                                                |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| writes a list in braces                                        | (a) `tree/print.test` `writes a list in braces, Okta’s list literal, and reads it back as one`; `partIntents.test` `appends an empty item, and removes one`; SE `adds and removes list items, keeping the last one` |
| adds a condition typed by the schema to the end of a group     | (a) UE `adds a condition typed by the schema to the end of a group`; SE `starts each type with an empty value of that type`, `starts a list attribute as an includes test`                                          |
| joins with And at the end / Or after a block / wraps a node    | (b1) `join` (the And / Or placements) has no sentence verb; `tree/joinEdits.test` keeps the tree edit pinned. Adding is UE `adds a condition typed by the schema…`                                                  |
| focuses the new block                                          | (a) UE `lands on a new row`                                                                                                                                                                                         |
| adds group membership by id, any-of for several                | (a) UE `adds group membership by id, any-of for several ids`; `membershipIntents.test` `adds a membership row by one id or several…`                                                                                |
| coded notice for a membership with no groups                   | (a) UE `refuses a membership with no groups`; `membershipIntents.test` `refuses no ids, a missing group and a position outside it`                                                                                  |
| wraps a block with the next, and unwraps it                    | (a) `groupIntents.test` `groups with the opposite mode…`, `ungroup`: `moves a group’s rows up into its parent`                                                                                                      |
| moves and deletes blocks, carrying text exactly as written     | (a) UE `carries text exactly as written when a row moves`, `writes an applied edit through setSource, and says what it did`                                                                                         |
| writes a literal keystroke through typeSource                  | (a) UE `writes a value’s keystroke through typeSource, and says nothing`; `RuleBuilderView.history.test` `undoes a typed value as one entry, not one per character`                                                 |
| nests a function inside a function                             | (a) `valueIntents.test` `wraps the value in the step, its arguments given or empty`; `project.test` `reads a chain of steps innermost first…`                                                                       |
| turns ignore case on and off                                   | (a) `rowIntents.test` `folds and unfolds a condition through the tree edit, under a ! too`; SE Ignore case tests                                                                                                    |
| coded notice for ignore case on a number comparison            | (a) UE `refuses ignore case on a number comparison`                                                                                                                                                                 |
| adds a test reading an attribute as first argument, focuses it | (a) SE `offers a test on a row with no subject yet…`; UE `lands on a new row`                                                                                                                                       |
| adds a test with no attribute as written by its signature      | (b1) function picker; membership tests are SE `adds a membership by a group-name test while typing`                                                                                                                 |
| appends and removes a variadic argument                        | (a) `membershipIntents.test` `turns one id into isMemberOfAnyGroup…`, `turns two ids into isMemberOfGroup, and drops one of several`; SE `switches one group to isMemberOfAnyGroup…`                                |
| refusals: coded notice on the refused block, nothing written   | (a) UE `leaves a notice on the refused row and writes nothing`                                                                                                                                                      |
| refusals: names the printer's reason for an unprintable value  | (a) UE `names the printer’s reason for a value it cannot write`; SE `refuses a value the printer cannot write, leaving the text as it was`                                                                          |
| refusals: retires the notice once the text changes             | (a) UE `retires the notice once the text changes from anywhere`, `retires the notice once a later edit applies`                                                                                                     |
| refusals: dismissing returns focus to the block                | (a) UE `returns focus to the row it was refused on when dismissed`                                                                                                                                                  |
| refusals: hands an island's span to Edit as text               | (a) UE `hands an island’s span to Edit in Text`; `RuleBuilderView.visual.test` `hands an island to the text editor with its span selected`                                                                          |
| focus: follows a moved block                                   | (a) UE `follows a moved row`                                                                                                                                                                                        |
| focus: next block after a delete, else the previous            | (a) UE `lands on the next row after a delete, else the previous`                                                                                                                                                    |
| focus: root when the only block is deleted                     | (a) UE `lands on the root when the only row is deleted`; `RuleBuilderView.visual.test` `moves focus to Add condition when the only block is deleted`                                                                |
| focus: a block moved out of its group; none once text moves on | (a) UE `follows a row moved out of its group`, `keeps no focus target once the text moves on`                                                                                                                       |
| edited path                                                    | (a) UE `names the path the last edit acted on, and nothing for text written elsewhere`                                                                                                                              |

### `expressionModel.test.ts`, `expressionCopy.test.ts` (kept, trimmed)

- `expressionModel.test.ts` lost `operatorsFor` (2 cases), `compareType` (4) and
  `conditionDraft` (5): (b1) their subjects were deleted, `knip:production` proved
  them unused once the block editor went. Their behaviour is the lens's:
  `availability.test` `follows the type…`, `operators.test`, and SE
  `starts each type with an empty value of that type` / `starts a list attribute as an includes test`.
  The `unsetNoteOf` cases (7) stay and are unchanged.
- `expressionCopy.test.ts` is unchanged except its `blockName` import, which now
  points at `sentence/blockName` (the same function the sentence rows use; the
  deleted `expression/blockName.ts` was a copy). Both `blockName` cases and all
  three copy cases stay as written.

### Stories (85 deleted)

Block stories drew one block in isolation; those blocks are gone. The whole-editor
stories are retargeted onto `sentence/SentenceEditor.shapes.stories.tsx` (**SS**), whose
`play` functions run in jsdom here and under the browser runner in CI.

| Deleted stories                                                                                                                                 | Home                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ExpressionEditor`: NestedThreeDeep, Membership, NestedFunctions, ConcatNames, Island, Unparseable, Empty, ProfileMapping, DeepNestingFocusView | (a) SS NestedThreeDeep, Membership, FunctionSteps, JoinedText (play adds a part), Kept, Unparseable, Empty, ProfileMapping, DeepNestingFocusView (play opens the fold) |
| `ExpressionEditor`: Ternary                                                                                                                     | (a) SS ConditionalMapping (a value surface's ternary is its condition, **Use** and **Otherwise use**)                                                                  |
| `ExpressionEditor`: JoinNames                                                                                                                   | (a) SS JoinFunction; its play (Add Text) is SE `adds a text to a String.join…`                                                                                         |
| `ExpressionEditor`: BuildsMixedAndOr, BuildsNestedGroups                                                                                        | (b1) built with **+ And** / **+ Or**; the build is SE `builds Doctor and Dermatology, or a group, from an empty expression`                                            |
| `CompareBlock`: Text, NumberValue, BooleanValue, FunctionSide, IsSet, IsNotSet, IgnoreCase, LongValue                                           | (b2) SS NestedThreeDeep (text, number), DeepNestingFocusView (true/false select), FunctionSteps, IsSetAndIsNotSet, IgnoreCase, LongValue                               |
| `GroupBlock`: All, Any, Negated, Nested, TwoGroupsJoinedByOr, Empty                                                                             | (b2) SS NestedThreeDeep, NoneOf, Empty; AND/OR badges (b1)                                                                                                             |
| `CollapsedGroup`: AnyOfTwo                                                                                                                      | (b2) SS DeepNestingFocusView (the folded tile, before its play opens it)                                                                                               |
| `FocusBreadcrumb`: FourLevels                                                                                                                   | (b2) SS DeepNestingFocusView (its play asserts the breadcrumb's current location)                                                                                      |
| `MembershipBlock`: ById, UnresolvedId, ByName, ByNamePrefix                                                                                     | (b2) SS Membership, UnresolvedGroupId                                                                                                                                  |
| `ConcatBlock`: Names, TwoParts, LongPart, AddAndRemove, MovePart                                                                                | (b2) SS JoinedText, JoinFunction, LongValue; MovePart (b1)                                                                                                             |
| `ElvisBlock`: Attributes, FixedFallback                                                                                                         | (b2) SS FallbackValue                                                                                                                                                  |
| `IndexBlock`: FromAttribute, FromList                                                                                                           | (b2) an `item` step renders as a chip: SS FunctionSteps; the read is `project.test` `reads item from an index or Arrays.get, on any base`                              |
| `ConditionalBlock`: Conditions, Values                                                                                                          | (b2) SS ConditionalMapping                                                                                                                                             |
| `IslandBlock`: Arithmetic, OutsideSources, UnknownFunction, UnsupportedMember, Unparseable                                                      | (b2) SS Kept, Unparseable; the reasons are `sentenceCopy.test` and `tree/project.test` `projectTree — islands`                                                         |
| `NotBlock`: InTernaryTest                                                                                                                       | (b2) SS NoneOf                                                                                                                                                         |
| `ListSlot`: Items, Empty                                                                                                                        | (b2) SS ListItems; the list edits are SE `adds and removes list items, keeping the last one`                                                                           |
| `LiteralField`: Text, NumberValue, BooleanValue, Null                                                                                           | (b2) SS NestedThreeDeep, DeepNestingFocusView; Null (b1): `== null` now reads as the operator **is not set** (SS IsSetAndIsNotSet)                                     |
| `ValueSlot`: Attribute, Text, NumberValue, LongAttribute, List, SlotKinds, EscapeReturnsFocus, JoinText                                         | (b1) kind pills and slot choosers; the values are SS stories above, Escape is SE `closes a picker on Escape and returns focus…`                                        |
| `SlotChooser`: TextSlot, AnySlot, AttributeSlot, FunctionSlot, ListSlot                                                                         | (b1) the slot chooser is gone; the picker is `ValuePopover`, driven by SE `switches a text value to an attribute in place…`                                            |
| `AttributePicker`: GroupRule, ProfileMapping, Searching                                                                                         | (b1) the picker is gone; its search is SE `filters attributes by title as well as name`                                                                                |
| `FunctionPicker`: ConditionSlot, TextSlot, NumberSlot                                                                                           | (b1) the function picker is gone; steps are in the value picker, SE `offers a function step on an attribute…`                                                          |
| `ConditionPicker`: CompareAttribute, StartsWithTitle, MembershipOfTwoGroups                                                                     | (b1) the new-condition panel is gone; SE `the add picker` and `group membership` describes                                                                             |
| `MembershipPicker`: Opened, PickAndRemove                                                                                                       | (b1) the chip picker is gone; SE `switches one group to isMemberOfAnyGroup on a second, and back…`                                                                     |
| `CallBlock`: Test, IgnoreCase, ValueInSlot, Variadic, Refused                                                                                   | (b1) the call block is gone; a boolean function row is `FunctionRow`, a step is `StepPopover`; Refused is UE `leaves a notice on the refused row…`                     |

### Added

- `sentence/useSentenceEditing.test.ts` (22 cases): the hook and `sentenceActions`
  over text: what an edit writes, refusals, focus targets, the edited path, a
  pending row. This is the retargeted `useExpressionEditing.test.ts`.
- `sentence/SentenceEditor.test.tsx` (42 cases): the sentence editor's rows,
  pickers, notices and focus, through its own controls.
- `sentence/SentenceEditor.shapes.stories.tsx` (18 stories) and
  `sentence/sentenceShapeFixtures.ts`, which is the old
  `expression/expressionStoryFixtures.ts` moved (its only importer was the
  deleted story harness; the sentence stories need it).

### Behaviour the block editor had that the sentence editor does not

- Reordering the parts of joined text, and building a `String.join` from nothing.
- **+ And** / **+ Or** and **And with…** / **Or with…**; a group is made by
  **Group with next** and its mode.
- The function picker's list of refused functions with their reason codes. The
  add picker's **Not offered here** lists time functions and `appuser.*` with
  why (SE `lists what Okta’s expression language has but this editor does not offer, with why`);
  the other refused functions are not listed at all (`availability.offeredSteps`).

### Files

Deleted (63), all under `components/rules/builder/expression/`:

- editor and dispatch: `ExpressionEditor`, `ExpressionNode`, `GroupBlock`, `BlockFrame`, `CollapsedGroup`
- blocks: `CompareBlock`, `CallBlock`, `CallHeader`, `NotBlock`, `ConcatBlock`, `ElvisBlock`,
  `IndexBlock`, `ConditionalBlock`, `IslandBlock`, `MembershipBlock`
- slots and pickers: `ValueSlot`, `SlotKindChoice`, `SlotChooser`, `ListSlot`, `ConditionPicker`,
  `MembershipPicker`, `AttributePicker`, `FunctionPicker`
- support: `NoticeAt`, `expressionContext`, `blockActions`, `functionOptions`, `compareChoice`,
  `useExpressionEditing`, `ExpressionStoryHarness`
- copies of what `sentence/` has its own of: `useBlockFocus`, `useFocusedView`, `FocusBreadcrumb`,
  `LiteralField`, `blockName`, `treePaths`
- 21 `.stories.tsx` and 6 `.test.ts(x)` (the six tables above)

Kept in `expression/`: `expressionCopy`, `expressionModel` (both read by `sentence/`) and their
tests. Moved: `expressionStoryFixtures.ts` is now `sentence/sentenceShapeFixtures.ts`.
`expressionModel` lost the exports `knip` proved dead once the block editor went (`paramAt` and
`paramsOf` stay). `tree/joinEdits.ts` (and its test) lost its only production caller and is now
reachable from tests only.
