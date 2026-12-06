# Rule expression catalog and tree

The foundations of the expression editor, which is the rule builder's visual mode
([rule-builder.md](./rule-builder.md)). Text stays the source of truth
([ADR-0014](./adr/0014-rule-condition-edited-as-text-patches.md)).
Unfamiliar word? See the [glossary](./README.md#glossary).

## Catalog and surfaces

[`src/shared/rules/dialect/catalog.ts`](../src/shared/rules/dialect/catalog.ts) holds
`FUNCTION_CATALOG`: every Okta EL (Expression Language) function the panel knows, with typed parameters, a return type
and a category. `SURFACES` declares, per place an expression is written (a `Surface`, such as a group rule's condition), its
`dialect` (Classic or Identity Engine syntax), the sources it reads, whether it must produce a boolean or a value, its operators, and
which catalog entries it allows or refuses, each refusal with a reason code (`RefusalReason`).

- **`groupRule`** reads `user` only and must produce a boolean. It refuses `Time.*` and
  `Convert.*` (Okta rejects them there), `Instant` and `DateTime` (the org time zone is
  unreadable), `String.replaceFirst`, `Arrays.add`, `Arrays.remove`, `Arrays.clear` and
  `Arrays.flatten` (they return collections), `Groups.*` (group claims only), and the
  Identity-Engine-only (OIE, as against Classic) meanings (`oie-only`: `Version.*`, `Within.*`, `isMemberOfCriteria`,
  `getGroupsCriteria`).
- **`profileMapping`** is declared and not built. It reads `user`, `appuser`, `app` and `source`,
  produces a value, and refuses `Groups.*` (`group-claims-only`) and the `oie-only` entries. Its
  other constraints wait for the mapping editor ([features-plan.md](./features-plan.md), item K).
- **Evaluability is the evaluator's** (the evaluator is the code that decides whether a condition matches a user). `evaluabilityOf` and `isEvaluable` read
  `SUPPORTED_FUNCTIONS` and `GROUP_MEMBERSHIP_FUNCTIONS` from `shared/ruleEvaluator`, and the
  co-located test pins the catalog's arity (argument counts) against the evaluator's.
- `dialect/groupRule.ts` is a view over the `groupRule` surface for completions, the exclusions
  limit and the lint. Labels and refusals are codes; copy lives in the UI.

## The expression tree

`builder/tree/` is the builder's only projection of a parse (a typed view built from the parsed text).

- **Projection.** `projectTree(doc, surface, schema?)` reads the parse into typed nodes (group,
  not, compare, call, attribute, literal, list, conditional, concat, island), each with its span
  (its start and end in the text) and a type from the catalog, the schema or the literal (`unknown` when nothing pins it). The
  surface decides the sources, the functions, and whether the root is a boolean group. An island
  is text that does not parse, an unknown identifier or function, a read outside the surface's
  sources, or another syntax shape, and it carries a reason code.
- **Concatenation.** On a surface that offers it (`SurfaceSpec.operators: ['concat']`, all four
  today), a `+` chain is a `concat` node typed string. A part may be an attribute of unknown type,
  because the evaluator declines a non-string at run time (`concat-non-string`). A null, number or
  boolean literal, a list, a part whose known type is not string, or a `+` mixed with other
  arithmetic keeps the whole chain an `arithmetic` island. No source says Okta rejects `+` in a
  group rule, so it is offered there.
- **Printing.** `printNode(draft, surface)` writes any node canonically, with parentheses only
  where precedence needs them, and proves the text by parsing it back to the draft, or refuses
  with a code.
- **Edits.** `tree/edits`, `groupEdits`, `joinEdits`, `moveEdits` and `concatEdits` take a node
  path and return text patches or a coded refusal. A new group is inserted with its children,
  because a group of one has no text. A deletion takes one connective token (the `&&` or `||` between rows) with it, and a group
  left with one child collapses. `tree/caseEdits`' `setIgnoreCase` wraps the text in
  `String.toLowerCase` and lowercases the literal, or unwraps it; the population lint's Aa fix
  calls it.

## Sentence lens

`builder/sentence/` reads the tree as sentences ("all of: department is “Sales”, title starts
with “VP”"). **It is a view, not a second model:** every element carries the `NodePath` it came
from, and every intent (an edit the reader asks for) compiles to the tree edits above, so untouched bytes never change. It speaks in codes, and the words are
`components/rules/builder/sentence/sentenceCopy`.

- **Projection.** `projectSentence(tree, source, surface, lookup?)` returns a `Sentence`: a root
  `SentenceGroup` on a boolean surface, `conditional-value` or `value` on a value surface, or
  `unparseable`. A row is a condition, a membership, a generic boolean function, a value standing
  where a condition goes, a kept island, or a group.
- **Groups and `!`.** `&&`/`||` read as **all**/**any**. A `!` reads, in order, as the inverse
  operator of the condition under it (`!(a == b)` is **is not**), a negated membership, **none**
  of an `||` group's rows, else a **none** group of one. So `!(a && b)` is none of [all of
  [a, b]] ("not both"), never none of [a, b] ("neither"). `!` around an ordering is not read as
  its opposite.
- **Operators** (`sentence/operators`; writers in `operatorWriters`, keyed by `Dialect`, with `classic`
  and `oie` sharing one table). Reads are
  tolerant: the subject may sit on the right (`null == L`, `5 < L` reads **more than**), and the
  side is kept on a rewrite. `L != true` is **is not**, never **is false**, because a user with no
  value matches only the first.
- **Steps** (`sentence/steps`): a pinned catalog function is a step when its first parameter is
  its subject (labelled `text`, `list` or `input`, not variadic, so it takes a fixed number of arguments) and it returns a value. **item**
  reads `L[n]` and `Arrays.get(L, n)` and writes `L[n]`, and the lens keeps the position as
  written (from 0) while the copy counts from 1.
- **Offering** (`sentence/availability`) reads `SURFACES` allowed/refused and the facts. Reading
  is never gated: a function Okta's reference does not list (`String.endsWith`,
  `isMemberOfAnyGroupName`) is read and shown, and offered only once its own fact
  (`stringEndsWithAccepted`, `anyGroupNameAccepted`: a claim about Okta waiting on a live-org check,
  listed in [rule-builder.md](./rule-builder.md#facts-pending-live-verification)) is verified true.
- **Intents** return patches with a status (code plus plain summaries) or a coded refusal. A value
  edit that leaves a condition's subject a type its operator does not fit resets the operator to
  the type's first offered one in the same patch: an operator with no right side drops it, **is
  one of** makes it a list, and leaving **is one of** keeps the first item. `groupWithNext` uses
  the opposite mode (all to any, any or none to all), and when the two are the group's only rows
  its own connective changes instead, never a group of one. `ungroup` is refused `ungroup-none`.
- **Moves.** `tree/relocateEdits`' `relocate(doc, ctx, from, toGroup, index)` is the drag's tree
  edit. A group it leaves collapses as in `deleteNode`, and a drop inside the node itself is
  refused `into-itself`. `moveTargets` is Alt+↑/↓: swap with the neighbour, into a
  neighbouring group, or out of the group at its edge.

## Surfaces and dialects

One editor serves every surface; the argument is
[ADR-0016](./adr/0016-the-sentence-lens-is-the-cross-surface-editing-model.md).

- **A new expression surface is a `SURFACES` entry, not a new editor.** `sentence/availability` and the facts
  decide what is offered, and surface-specific chrome (the frame around the shared editor, such as a mapping's Use and Otherwise rows) is
  presentation over the same `Sentence`.
- **A dialect is a spelling.** Operator and step ids are meanings, and a draft names catalog
  meanings (`String.stringContains`), never spellings. The printer spells a draft for its
  surface's dialect. An intent on a dialect with no
  writers is refused `dialect-not-written`.
- **`oie` is taught at the two edges only.** `dialect/oie.ts` maps Identity Engine EL onto the
  catalog's meanings. `tree/projectOie` reads it into the same nodes Classic text of the same
  meaning produces, and `tree/print` spells it back. Everything between is dialect-neutral.
  - `user.profile.x` is the attribute `user` · `x`, and `user.status` and the other top-level
    properties are member-form internal properties. Context attributes
    (`security.risk.level`, and on account management `accessRequest.operation`) are typed from Okta's reference, an unlisted path is an
    `unknown-context-attribute` island, and `device.provider.*` and custom `device.profile.*`
    properties read untyped.
  - `x.m(a)` is the catalog call with the receiver (the value the method is called on) first (`form: 'method'`). `contains` reads by
    its receiver's type: text contains, a list includes. On an untyped receiver it is a
    `receiver-type-unknown` island, which is why the Policies tab reads the user schema.
  - `user.isMemberOf(…)` criteria (`form: 'criteria'`): values for one key are any of them, and
    several criteria mean **one group meeting all of them**. A single criterion with a Classic
    meaning reads as that meaning, and a name with no operator is **starts with**, never exact.
    Any other documented shape reads as `isMemberOfCriteria` (`CallNode.criteria`), and
    `user.getGroups(…)` reads as `getGroupsCriteria`, a list. Both are `read-only-shape`: stated,
    never offered for writing. A starts-with name that reads as a pattern (`'Engineering.*'`) is
    withheld (the panel declines the claim and names why, per [claims.md](./claims.md)) as `membership-criteria`: Okta's reference calls it a prefix match, which contradicts
    a literal prefix.
  - `user.created.withinDays(n)` and its siblings are the `Within.*` tests.
  - `{a, b}.contains(L)` reads as **is one of** only when `L` is one value.
  - `<`, `>`, `<=`, `>=` with a text side are `string-ordering` islands, because they compare as
    literal strings. The JavaScript-only syntax jsep reads but SpEL (the Spring Expression Language) lacks (`===`, `!==`, a `[…]`
    list) is a `not-spel` island, text after the expression (a trailing `;`) is unparseable, and
    `?.` is a `safe-navigation` island, so a draft never offers Copy for something Okta rejects.
  - The printer parenthesises every mix of `&&` and `||`, since Okta documents no precedence, and
    the `item` step (`[i]`) is never offered, since the reference does not document indexing.
- **Where Okta's docs are silent, SpEL is the grammar authority.** Okta EL is built on SpEL, so
  the shared parser, and so the Classic evaluator too, reads:

  - `{k: v}` as an inline map, with keys quoted only when they hold a `.`;
  - word operators (`and or not eq ne gt ge lt le`) and the literals `true`, `false` and `null`
    in any letter case, all mapped to their symbol by `WORD_OPERATOR_SYMBOL`;
  - a doubled quote inside a string as one quote (`'O''Brien'`), which the printer writes when a
    string holds both quote kinds;
  - collection projection, selection, first and last (`.![…]`, `.?[…]`, `.^[…]`, `.$[…]`) as one
    `CollectionExpression`, shown as a local `collection-operation` island. This needs a verbatim
    copy of jsep (the JavaScript expression parser) 1.4.0's member-chain loop with one added branch, so a jsep bump must re-copy it;
  - a method on `null` throws.

  What Okta does with a throw stays an Okta fact (`signInNullOutcome`): SpEL settles grammar, not
  runtime behaviour.

- **The `appSignIn` and `accountManagement` surfaces** are an `ACCESS_POLICY` rule's
  `conditions.elCondition.condition`.
  - The Policies tab picks the surface by the policy's `_embedded.resourceType`: `APP`, or
    `END_USER_ACCOUNT_MANAGEMENT`. Both are `oie` and boolean over `user`, `security`, `device`
    and `session`, and account management adds `accessRequest`. A policy that does not state its
    kind is read neutrally over both and offers no draft.
  - They share one table. It allows what the Identity Engine reference lists with a spelling, and
    refuses `not-in-oie-reference` (`startsWith`, `endsWith`, `stringSwitch`, `append`, `join`,
    `Arrays.get`, `toCsvString`) and `no-oie-spelling` (the name-contains and name-regex
    memberships). A refused function is read, never offered.
  - Both classic surfaces refuse the Identity-Engine-only meanings as `oie-only`.
  - Four pending facts gate offering: `signInDeviceProfileAccepted` (device.profile attributes),
    `oieListReceiverAccepted` (**is one of**, written `{…}.contains(x)`), `signInNullOutcome` and
    `signInExpressionLengthLimit`.

## The sentence editor

`components/rules/builder/sentence/` is the builder's visual mode, mounted by `ConditionEditor`.
A refused intent changes nothing and leaves a notice under the row it was refused on.

- **Rows.** A second group in a membership turns `isMemberOfGroup` into `isMemberOfAnyGroup`, and
  removing back to one turns it back. A row with a test and no subject yet (**Text starts
  with…**) lives in the editor, not the text, until its subject is picked.
- **Adding.** **+ Add condition** opens one search (the org's groups only with `searchGroups` wired).
  What the surface or a pending fact withholds is listed under **Not offered here** with its reason.
  There is no And/Or choice: the group's mode is its connective.
- **Depth.** Groups indent `MAX_INDENT_DEPTH` (3) levels. A deeper group folds to one tile and
  opens as a focused view (`useFocusedView`) with a breadcrumb back out.
- **Keyboard.** Alt+↑/↓ moves the focused row, and Delete or Backspace on the row itself (never in
  a field) deletes it.
- **Words.** `sentenceCopy`, `sentenceLabels` and `expression/expressionCopy` are keyed by code.
