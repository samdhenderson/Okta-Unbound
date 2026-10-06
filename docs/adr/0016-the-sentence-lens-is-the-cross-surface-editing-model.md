# 0016 — The sentence lens is the cross-surface editing model

Status: Proposed — 2026-10-05

## Context

The rule builder's visual mode is being rebuilt as sentence rows: "users who match all of:
department is “Sales”, title starts with “VP”". The design handoff is an HTML prototype with
its own document model, parser and serializer. The same editor is wanted on two more surfaces:

- **A profile mapping's value**, `cond ? use : else`, in Classic EL.
- **An app sign-in policy rule's custom expression**, `conditions.elCondition.condition`, in
  Identity Engine EL. That dialect reads `user.profile.department`, calls methods on values
  (`s.toLowerCase()`), and tests membership with `user.isMemberOf({...})`.

Three forks were open. In each one, the wrong branch looks cheaper at first.

## Decision

**The editor is a lens over the expression tree, not a second model. Surfaces decide what is
offered, and dialects decide how it is printed. Neither the UI nor the copy reads a callee
name.**

1. **Keep the tree; do not port the prototype's model.** A second model has to be synced
   with the text in both directions. One way is to re-serialise the whole condition on every
   edit, as the prototype's Visual → Text switch does. That rewrites bytes the admin never
   touched, and it breaks the three things
   [ADR-0014](./0014-rule-condition-edited-as-text-patches.md) rests on: the byte-for-byte
   save, the changed-since comparison, and undo. The other way is to diff the two, which
   means a second printer to prove. The handoff itself says to replace its parser and
   serializer with the codebase's. The lens (`src/shared/rules/builder/sentence/`) reads
   `projectTree`'s nodes. Every element carries its `NodePath`, and every intent compiles
   to the existing tree edits, so it returns text patches. There is one parser, one tree
   and one set of edits. The lens adds meanings on top: operators, steps, group modes and
   intents.
2. **One editor driven by the surface, not one editor per surface.** For each surface,
   `SURFACES` (`src/shared/rules/dialect/catalog.ts`) declares:
   - the sources it reads;
   - its result type. `boolean` reads as a root group. `value` reads as a `conditional-value`
     or a `value`.
   - its operators;
   - the functions it allows, and those it refuses, each with a reason code.

   `sentence/availability` reads that declaration and the facts. A new surface is a
   declaration plus its facts, not a copy of the components. With one editor per surface,
   each editor works out for itself what to offer, and their refusal lists drift apart. The
   chrome that differs by surface is presentation over the same `Sentence` shape: the
   mapping's Use and Otherwise rows, and the rule's name and targets.

3. **A dialect seam, not a parallel Identity Engine parser and UI.** `SurfaceSpec.dialect`
   is `classic` or `oie`. The operator writers and step writers (`OPERATOR_WRITERS`,
   `STEP_WRITERS`) are keyed by dialect. `oie` is an explicit empty slot. An intent that writes an
   operator or a step, on a dialect with no writers, is refused `dialect-not-written`.

   Operator and step ids are meanings, such as `contains` and `lowerCase`. So Identity
   Engine's `s.contains(t)` and Classic's `String.stringContains(s, t)` are one operator
   with two writers, and the UI and `sentenceCopy`, keyed by those ids, do not change. The
   two dialects differ in spelling, not in meaning. A parallel stack would duplicate the
   editor, its lint, its copy and its corpus tests to absorb a difference in spelling.

**Callee names are read in one place.** That place is the lens's reading and writing tables.
The UI picks from operator ids, step ids, group modes and membership kinds; copy is keyed by
the same codes. A renamed function, or a second dialect, is a table entry, not a change to
the components.

## Consequences

- **No `oie` surface can be declared yet.** Today `projectTree` reads Identity Engine text
  as islands:
  - `user.profile.department` is an `unsupported-member` island;
  - a method call such as `s.toLowerCase()` is an `unknown-function` island;
  - `security.*`, `device.*` and `session.*` are `outside-sources` islands, because they
    are not in `SOURCE_IDS`;
  - the criteria map in `user.isMemberOf({'group.id': {...}})` does not parse: the brace
    literal stops at the `:`.

  Before an `oie` surface is declared, five things land:
  - the projection reads a method call as a call on its receiver, and a `user.profile.` path
    as an attribute;
  - the one parser gains the criteria map;
  - `SOURCE_IDS` gains the Identity Engine context objects;
  - `oie` writers are filled;
  - the surface's offering leaves out what Identity Engine EL does not document:
    `startsWith`, `stringSwitch`, `append`, `join`, `Arrays.get` and `toCsvString`
    (okta-expression-language skill, `functions.md` §8). Reading stays ungated.

- **The steps rule is pinned against the catalog.** A step is a catalog function whose
  first parameter is its subject. `steps.test.ts` lists exactly the catalog functions that
  `isStepFunction` admits. A new catalog function becomes a step by meeting the rule, and
  the test fails until the list names it.
- **Every editor emits text patches** (ADR-0014). A surface whose write is not a named,
  planned and undoable verb gets drafting and copying only.
- The rule lives in [`docs/rule-expression.md`](../rule-expression.md#surfaces-and-dialects).
  This record holds the argument.
