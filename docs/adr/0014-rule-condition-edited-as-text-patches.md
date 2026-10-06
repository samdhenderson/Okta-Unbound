# 0014 — A rule condition is edited as patches to its text, and saved as a named operation

Status: Proposed — 2026-10-04

## Context

The rule builder lets an admin change a group rule's condition and save it back to
Okta. A condition is an Okta Expression Language string, end-user-controllable and
untrusted, that decides who a rule adds to its groups. Two shapes were open:

- **A free-form write.** Hold the condition as a string, let any editor change it,
  `PUT` the result. Simple, and what the console's own text box amounts to.
- **A named operation over a parsed tree.** Hold the condition as its source text
  plus that text's parse, change it only by patching the text, and save it through
  one planned, preflighted, undoable verb.

`docs/product.md`'s _What we deliberately do not build_ rules out free-form writes:
a write with no known semantics cannot be preflighted, explained, audited
meaningfully, or undone. A condition string looks like a free-form body. The
question is whether editing one can be made a named operation instead.

## Decision

**The condition is edited as text patches, parsed by the evaluator's own parser,
and saved only through `editRuleConditionVerb` / `createRuleVerb`.**

1. **One parser, with spans.** The builder parses with the jsep configuration the
   rule evaluator uses (`shared/rules/ruleParser.ts`), extended with source spans.
   What the builder shows a condition to mean and what the evaluator decides it means
   cannot drift, because there is one reading.
2. **Text is the source of truth; every edit is a patch.** A visual row, a lint fix
   and a typed character are all a `TextPatch { start, end, text }` followed by a
   re-parse. Bytes nobody touched never change, so a save writes back exactly what
   the admin did and nothing a printer would have reformatted.
3. **Unparseable text never saves.** If the text does not parse, Save and Create are
   omitted and the rung says so. **Copy expression** still copies it exactly as
   written: the text is the admin's to take elsewhere.
4. **A condition the evaluator cannot answer may still save.** Parsing and evaluating
   are different gates. A condition that parses but uses a function the evaluator
   refuses (`docs/adr/0001-rule-assessment-certainty.md`) saves; the confirm states
   that who it adds is not predicted, and why, rather than refusing a valid Okta
   condition because this panel cannot simulate it.
5. **Save is gated on facts, not hope.** Saving a changed condition onto an existing
   rule is offered only once `putAcceptsExpressionChange` is verified against a live
   org (`shared/rules/ruleConditionFacts.ts`). Until then the builder offers Copy, and
   its entry points read **Draft condition** rather than **Edit condition**, so no
   label promises a save the builder will not offer.

### The Unbind bar (`docs/product.md`)

1. **What the console does instead.** A bare text box: no parse until submit, no
   reading-back of the group ids a condition names, no preview of who it would add,
   no undo. A typo saves as a Broken rule or as a condition that silently matches no
   one. Ours parses on every keystroke, names every referenced group, lints Okta's
   quirks, previews the population (ADR-0015), and keeps the previous definition.
2. **The preflight.** The verb re-reads the rule and refuses as `changed-since` if
   its name, groups or condition moved — the condition compared byte for byte. The
   confirm quotes the real request count (four for an active rule: read, pause, save,
   resume), states that an active rule pauses while it saves, and quotes the preview
   only when it was run on the exact text being saved.
3. **The reversal.** Every save records an `UPDATE_RULE_CONDITION` history entry with
   the definition before and after. Undo writes the previous definition forward
   through the same executor, refuses on drift, and states plainly that memberships
   the edited rule already granted are not recalled. A create is audit-only and says
   so in its confirm: removing it is a delete in Okta.
4. **The blast radius.** The confirm names each target group and who the preview says
   joins or leaves it, each count asserted or withheld with its reason. Who leaves is
   withheld until `conditionEditRemovesNonMatching` is verified.

## Consequences

- A condition edit is a named operation with a plan (`shared/rules/ruleEdit.planRuleEdit`),
  a confirm, an executor, an undo and an audit row — not a body the panel forwards.
- The builder cannot save a condition it cannot parse, even one Okta might accept.
  That is deliberate: an unparsed condition is one whose group references, preview
  and lint were never checked.
- Any future editor (visual mode, a seeded "rule from this group") must emit text
  patches; none may write the condition another way.
- The rule lives in `docs/rule-builder.md`; this record holds the argument.
