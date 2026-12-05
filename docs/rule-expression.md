# Rule expression catalog and tree

The foundations of the expression editor, which is the rule builder's visual mode
([rule-builder.md](./rule-builder.md)). Text stays the source of truth
([ADR-0014](./adr/0014-rule-condition-edited-as-text-patches.md)).

## Catalog and surfaces

[`src/shared/rules/dialect/catalog.ts`](../src/shared/rules/dialect/catalog.ts) holds
`FUNCTION_CATALOG`: every Okta EL function the panel knows, with typed parameters (variadic and
optional slots, a label code), a return type and a category. `SURFACES` declares, per place an
expression is written, the sources it reads, whether it must produce a boolean or a value, and
which catalog entries it allows or refuses, each refusal with a reason code.

- **`groupRule`** reads `user` only and must produce a boolean. It refuses:
  - `Time.*` and `Convert.*`, because Okta rejects them there;
  - `Instant` and `DateTime`, because the org time zone is unreadable;
  - `String.replaceFirst`;
  - `Arrays.add`, `Arrays.remove`, `Arrays.clear` and `Arrays.flatten`, which return
    collections;
  - `Groups.*`, which is for group claims only.

  Its refusals mirror the permanent-refusal list in [claims.md](./claims.md).

- **`profileMapping`** is declared and not built. It reads `user`, `appuser`, `app` and
  `source`, produces a value, allows every catalog entry except `Groups.*`, and refuses
  `Groups.*` as `group-claims-only`. Its other constraints are pinned when the mapping
  editor is built ([features-plan.md](./features-plan.md), item K).
- **Evaluability is the evaluator's.** The catalog does not declare it; `evaluabilityOf` and
  `isEvaluable` read `SUPPORTED_FUNCTIONS` and `GROUP_MEMBERSHIP_FUNCTIONS` from
  `shared/ruleEvaluator`, and the co-located test pins the catalog's arity against the evaluator's.
- `dialect/groupRule.ts` is a view over the `groupRule` surface that adds the retired visual rows'
  grammar; the text editor's completions, the exclusions limit and the lint still read it. Labels
  and refusals are codes; copy lives in the UI.

## The expression tree

- **Projection.** `projectTree(doc, surface, schema?)` (`builder/tree/project.ts`) reads the parse
  into typed nodes (group, not, compare, call, attribute, literal, list, conditional, concat, island), each
  with its span and a type from the catalog, the schema or the literal, `unknown` when nothing pins
  it. Groups and calls nest to any depth. Nothing in it is rule-specific: the surface decides the
  sources, the functions, and whether the root is a boolean group. An island is only text that
  does not parse, an unknown identifier or function, a read outside the surface's sources, or
  another syntax shape, and it carries a reason code. It is the only projection: the visual rows'
  model, its edits and its printer are deleted, and nothing reads a row.
- **Concatenation.** On a surface that offers it (`SurfaceSpec.operators: ['concat']`, both
  surfaces), a `+` chain is a `concat` node typed string: its parts flattened within one
  parenthesis level, with the `+` tokens' spans. A part may be an attribute of unknown type,
  because the schema often has no type for it and the evaluator declines a non-string at run time
  (`concat-non-string`). A null, number or boolean literal, a list, a part whose known type is not
  string, or a `+` mixed with other arithmetic keeps the whole chain an `arithmetic` island. No
  source says Okta rejects `+` in a group rule, so it is offered there and carries no pending
  fact. `String.join(separator, ...strings)` is variadic, with at least one string.
- **Printing.** `printNode(draft, surface)` writes any node canonically, with parentheses only
  where precedence needs them, and proves the text by parsing it back to the draft, or refuses
  with a code.
- **Edits.** `tree/edits`, `tree/groupEdits`, `tree/joinEdits`, `tree/moveEdits` and
  `tree/concatEdits` (insert, remove and move a part) take a node path and return text
  patches or a coded refusal: replace a node, set an argument, change a function (keeping
  arguments that fit by position and type), insert a child, a group or a membership by id, wrap
  and unwrap, toggle NOT, switch ALL/ANY, move up/down/into/out, and delete. A new group is
  inserted with its children, because a group of one has no text. A deletion takes one connective
  token with it, and a group left with one child collapses, its parentheses going too when the
  survivor fits the slot alone. `tree/caseEdits` is "ignore case": `ignoreCaseOf` reads whether
  an equality of text with a string, or a `String.startsWith`/`stringContains`/`endsWith` test
  against a string, is in the folded shape `String.toLowerCase(x) == "lowercase"`, and
  `setIgnoreCase` wraps the text and lowercases the literal (an attribute re-printed canonically,
  a computed key kept computed), or unwraps it and keeps the literal as written. The population
  lint's Aa fix (`lint/population`) calls the same edit.

## Sentence lens

`builder/sentence/` reads the tree as sentences for the redesigned builder ("all of: department
is “Sales”, title starts with “VP”"). **It is a view, not a second model:** every element carries
the `NodePath` it came from, and every intent compiles to the tree edits above, so it returns text
patches and bytes it does not touch never change. Codes only; the words are
`components/rules/builder/sentence/sentenceCopy`, whose test bans hedges.

- **Projection.** `projectSentence(tree, source, surface, lookup?)` returns a `Sentence`: a root
  `SentenceGroup` on a boolean surface; `conditional-value` (condition, use, otherwise) or `value`
  on a value surface; `unparseable` for text that does not parse. A row is a condition, a
  membership (by ids, name, any name, or a name pattern; negated or not), a generic boolean
  function, a value standing where a condition goes, a kept island, or a group. A value is an
  attribute (with `known`/`unknown`/`unchecked` standing against the schema), a literal, a list,
  a chain (a base and its steps, innermost first), joined text (`+` or `String.join`), a fallback
  (`?:`), a choice (a ternary), a function, a condition in a value slot, empty, or kept.
- **Groups and `!`.** `&&`/`||` read as **all**/**any**. A `!` reads, in order, as the inverse
  operator of the condition under it (`!(a == b)` is **is not**); a negated membership; **none**
  of an `||` group's rows; else a **none** group of one. So `!(a && b)` is none of [all of
  [a, b]] ("not both"), never none of [a, b] ("neither"). `!` around an ordering is not read as
  its opposite. Writing **none** is `!` around an `||` group.
- **Operators** (`sentence/operators`, writers in `operatorWriters`, keyed by `Dialect`; `classic`
  and `oie` share one writer table, and the printer spells each meaning per dialect, with the
  `appSignIn` and `accountManagement` surfaces declared `oie`, below). Text: is, is not, is one of
  (`Arrays.contains({…}, L)`), contains / starts with / ends with (`String.stringContains`,
  `startsWith`, `endsWith`) and their negations (`!call`), is set / is not set (`!= null` /
  `== null`). Number: is, is not, `>`, `>=`, `<`, `<=`, set. Boolean: is true / is false
  (`== true` / `== false`), set. List: includes (`Arrays.contains(L, R)`), is empty
  (`Arrays.isEmpty`), their negations, set. Reads are tolerant: the subject may sit on the
  right (`null == L`, `5 < L` reads **more than**), and the side is kept on a rewrite.
  `L != true` is **is not**, never **is false**: a user with no value matches only the first.
- **Steps** (`sentence/steps`): a pinned catalog function is a step when its first parameter is
  its subject (labelled `text`, `list` or `input`, not variadic) and it returns a value; its other
  parameters are the step's own, editable slots. A test pins the rule against the catalog. **item**
  reads `L[n]` and `Arrays.get(L, n)` and writes `L[n]`; the lens keeps the position as written
  (from 0) and the copy counts from 1.
- **Offering** (`sentence/availability`) reads `SURFACES` allowed/refused and the facts. Reading is
  never gated: a function Okta's reference does not list (`String.endsWith`,
  `isMemberOfAnyGroupName`) is read and shown, and offered only once its own fact
  (`stringEndsWithAccepted`, `anyGroupNameAccepted`) is verified true.
- **Intents** return patches with a status (code plus plain summaries) or a coded refusal:
  `setOperator`, `setIgnoreCase`, `deleteRow`, `duplicate`, `setGroupMode`, `insertRow`,
  `groupWithNext` (the opposite mode: all → any, any or none → all; when the two are the group's
  only rows its own connective changes instead, never a group of one), `ungroup` (refused
  `ungroup-none`), `setValue`, `setValueKind`, `addStep`, `removeStep`, `moveStepEarlier`,
  `setStepArg`, `addMembership`, `addGroupId`, `removeGroupId`, `relocateRow` and `moveRow`.
  A value edit that leaves a condition's subject a type its operator does not fit resets the
  operator to the type's first offered one in the same patch: an operator with no right side
  drops it, **is one of** makes it a list, leaving **is one of** keeps the first item.
- **Moves.** `tree/relocateEdits`' `relocate(doc, ctx, from, toGroup, index)` is the drag's tree
  edit: within a group the children's texts are re-ordered in place, otherwise the node is
  inserted and then deleted, so a group it leaves collapses as `deleteNode` collapses it; a drop
  inside the node itself is refused `into-itself`. `moveTargets` is Alt+↑/↓: swap with the
  neighbour; into a neighbouring group (its end moving up, its start moving down); out of the
  group at its edge. `foldSummary` gives a folded group's mode, count, first two rows and the rest.
- **Proof.** `sentence.corpus.test` and `sentence.edits.corpus.test` run every intent over the
  rule corpus: every row read once, each result re-read as promised, every patch inside the
  edited region, and the evaluator's verdict kept for the meaning-preserving intents.

## Surfaces and dialects

One editor serves every surface; the argument is
[ADR-0016](./adr/0016-the-sentence-lens-is-the-cross-surface-editing-model.md).

- **A new expression surface is a `SURFACES` entry, not a new editor.** The entry declares its
  `dialect`, sources, result, operators, and its allowed and refused functions with reason
  codes; `sentence/availability` and the facts decide what is offered. Surface-specific chrome
  (a mapping's Use and Otherwise rows) is presentation over the same `Sentence`.
- **A dialect is a spelling.** Operator and step ids are meanings; a draft names catalog
  meanings (`String.stringContains`), never spellings. The printer spells a draft for its
  surface's dialect, so one writer table serves every dialect. An intent on a dialect with no
  writers is refused `dialect-not-written`.
- **`oie` is taught at the two edges only.** `dialect/oie.ts` maps Identity Engine EL onto the
  catalog's meanings. `tree/projectOie` reads it into the same nodes Classic text of the same
  meaning produces, and `tree/print` spells it back. Everything between is dialect-neutral.
  - `user.profile.x` is the attribute `user` · `x`. `user.status` and the other top-level
    properties are member-form internal properties.
  - Context attributes are typed from the reference: `security.risk.level`,
    `device.profile.managed`, `session.amr`, and on the account management policy
    `accessRequest.operation`. An unlisted path is an `unknown-context-attribute` island.
    `device.provider.*` and custom `device.profile.*` properties (Okta: "including
    custom-defined properties") read untyped.
  - `x.m(a)` is the catalog call with the receiver first (`form: 'method'`), its receiver slot
    an atom. `contains` reads by its receiver's type: text contains, a list includes. On an
    untyped receiver it is a `receiver-type-unknown` island, which is why the Policies tab
    reads the user schema. An unreadable receiver passes its own reason up.
  - `user.created.withinDays(n)` and its hours, minutes and seconds siblings are the `Within.*`
    tests (Okta: `$zoned_date_time_object.withinDays(int)` → Boolean).
  - `user.isMemberOf(…)` criteria (`form: 'criteria'`), per Okta: values for one key are any
    of them, and several criteria mean **one group meeting all of them**.
    - A single criterion with a Classic meaning reads as that meaning. A name with no
      operator is **starts with**, never exact.
    - Any other documented shape (`group.type`, `group.source.id`, several criteria, several
      prefixes) reads as `isMemberOfCriteria`, carrying its criteria (`CallNode.criteria`).
    - `user.getGroups(…)` reads as `getGroupsCriteria`, a list, so `.size()` and
      `.isEmpty()` read on it.
    - Both are `read-only-shape`: stated, never offered for writing.
    - A starts-with name that reads as a pattern (`'Engineering.*'`) is withheld as
      `membership-criteria`. Okta's own reference describes it as a prefix match, which
      contradicts a literal prefix.
  - `{a, b}.contains(L)` reads as **is one of** only when `L` is one value. On a list `L` it
    asks whether the list itself is an element, which no operator states.
  - `<`, `>`, `<=`, `>=` with a text side are `string-ordering` islands. Okta: "Avoid `<` and
    `>`, which compare as literal strings."
  - The JavaScript-only syntax jsep reads but SpEL lacks (`===`, `!==`, a `[…]` list) is a
    `not-spel` island, and text after the expression (a trailing `;`) is unparseable, so a
    draft never offers Copy for something Okta rejects. `?.` is a `safe-navigation` island.
  - The printer parenthesises every mix of `&&` and `||`, since Okta documents no precedence.
  - The `item` step (`[i]`) is never offered, since the reference does not document indexing.
- **Where Okta's docs are silent, SpEL is the grammar authority.** Okta EL is built on SpEL, so
  its reference, parser and tokenizer settle grammar Okta leaves open. The shared parser, and
  so the Classic evaluator too, reads:
  - `||` binds looser than `&&`, which jsep already matches;
  - `{k: v}` is an inline map, with keys quoted only when they hold a `.`;
  - word operators (`and or not eq ne gt ge lt le`) and the literals `true`, `false` and
    `null` in any letter case. One table (`WORD_OPERATOR_SYMBOL`) maps every spelling to its
    symbol, and every operator set derives from it;
  - a doubled quote inside a string is one quote (`'O''Brien'`). The printer writes every
    string this way when it holds both quote kinds, so no value is unprintable;
  - collection projection, selection, first and last (`.![…]`, `.?[…]`, `.^[…]`, `.$[…]`)
    parse as one `CollectionExpression`. Its bracket is kept as written, and it is a local
    `collection-operation` island. This needs a verbatim copy of jsep 1.4.0's member-chain
    loop with one added branch, so a jsep bump must re-copy it;
  - a method on `null` throws.

  What Okta _does_ with a throw stays an Okta fact (`signInNullOutcome`). SpEL settles
  grammar, never Okta's runtime behaviour.

- **The `appSignIn` and `accountManagement` surfaces** are an `ACCESS_POLICY` rule's
  `conditions.elCondition.condition`.
  - The Policies tab picks the surface by the policy's `_embedded.resourceType`: `APP`, or
    `END_USER_ACCOUNT_MANAGEMENT`. Both are `oie` and boolean over `user`, `security`,
    `device` and `session`; account management adds `accessRequest`.
  - A policy that does not state its kind is read neutrally over both and offers no draft.
  - They share one table. It allows what the Identity Engine reference lists with a
    spelling, and refuses `not-in-oie-reference` (`startsWith`, `endsWith`, `stringSwitch`,
    `append`, `join`, `Arrays.get`, `toCsvString`): read, never offered.
  - It refuses `no-oie-spelling` for the name-contains and name-regex memberships.
  - Both classic surfaces refuse the Identity-Engine-only meanings as `oie-only`
    (`Version.*`, `Within.*`, `isMemberOfCriteria`, `getGroupsCriteria`).
  - Four pending facts gate offering: `signInDeviceProfileAccepted` (device.profile
    attributes), `oieListReceiverAccepted` (**is one of**, written `{…}.contains(x)`),
    `signInNullOutcome` and `signInExpressionLengthLimit`. Reading is never gated.
  - `sentence.oie.corpus.test` is the proof. Every documented example, from the Identity
    Engine reference and the account management guide, projects with no island, reads with
    nothing kept, and prints back to the same tree.
- **Callee names stay in the lens's tables.** The UI and the copy branch on operator ids,
  step ids, group modes and membership kinds, never on a function's name.

## The sentence editor

`components/rules/builder/sentence/` is the builder's visual mode, mounted by `ConditionEditor`.
`SentenceEditor` takes a `doc`, a `surface`, the schema's types, the attribute lists per source,
`onPatch` (and `onTypePatch` for a value's keystroke), `searchGroups` and `resolveGroupName`.
`useSentenceEditing` runs each lens intent and writes the patched text through the setter; a
refused intent changes nothing and leaves a notice under the row it was refused on (dismissing it
returns focus there), and each applied intent sets the status line. `sentenceActions` is the verb
set the components call, each with its focus rule (`sentenceFocus`): a moved row or a copy is
found again by its text, a deleted row hands focus to the row that took its place or the one
above, and the only row going lands on the empty group's **+ Add condition**.

- **Rows.** A condition is its subject, an operator select that offers what fits the subject's
  type (`offeredOperators`) and its value; **is set** and **is not set** take no value. A
  membership is "Member of" with a kind select and its groups as badges with ×, or a name field;
  a second group turns `isMemberOfGroup` into `isMemberOfAnyGroup`, and removing back to one turns
  it back. A row's ⋯ menu holds Ignore case (a check, disabled with its reason on anything but a
  text comparison), Change to "is not" or Negate, Group with next, the moves, Duplicate and
  Delete. A row with a test and no subject yet (**Text starts with…**) lives in the editor, not
  the text, until its subject is picked.
- **Values.** A value is tokens: a field as wide as its value with a ▾ picker, a chip per
  function step, a field per list item with × and **+ value**, joined text as its parts with
  **+ part**, a fallback as "first if not set, use then". The picker offers what was typed, the
  attributes that fit, the function steps the value takes, **Combine** and **Remove**. A number
  field writes only once it reads as a finite number; a value the printer cannot write (both
  quote kinds) is refused under the row.
- **Adding.** **+ Add condition** opens one search over attributes, the org's groups (only with
  `searchGroups` wired), a group-name test while typing, the Tests, and **Group: none of…**. What
  the surface or a pending fact withholds is listed under **Not offered here** with its reason.
  There is no And/Or choice: the group's mode is its connective, and Group with next nests.
- **Depth.** Groups indent `MAX_INDENT_DEPTH` (3) levels; a deeper group folds to one tile and
  opens as a focused view (`useFocusedView`) with a breadcrumb back out: it stays open only across
  an edit inside that group, otherwise it returns to the whole condition, and focus moves to the
  crumb on open and the folded tile on return.
- **Keyboard.** Alt+↑/↓ moves the focused row; Delete or Backspace on the row itself (never in a
  field) deletes it.
- **Words.** `sentenceCopy` (the lens's status and refusals), `sentenceLabels` (the editor's own)
  and `expression/expressionCopy` (the tree edits' refusals and the unset notes), keyed by code;
  their tests ban hedges.
