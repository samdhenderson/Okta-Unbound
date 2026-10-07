# Feature L — implementation plan (implemented)

`docs/features-plan.md` item L: show an `ACCESS_POLICY` rule's custom expression
(`conditions.elCondition.condition`) as sentences on the Policies tab, and let an admin
draft a changed expression to copy. **No write to Okta.** Zero new requests.

Authority for grammar where Okta's docs are silent: **SpEL** (Spring Expression
Language), which Okta EL is built on — owner's direction, 2026-10-06. Checked against
the SpEL reference and `InternalSpelExpressionParser` grammar:

| Question Okta leaves open     | SpEL answer                                                                         | Effect on L                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `&&` / `\|\|` precedence      | `\|\|` < `&&` < one non-chaining comparison < `+ -` < `* / %` < unary < member/call | jsep already parses `\|\|` 1, `&&` 2 — matches; writers still parenthesise mixes (readability) |
| `{k: v}`                      | inline map; key quoting optional unless it contains `.`                             | parser gains a map literal so `isMemberOf({...})` parses                                       |
| `{a, b}`                      | inline list                                                                         | unchanged                                                                                      |
| `?:` (Elvis)                  | null **or empty string** → right side                                               | read, never offered (unchanged)                                                                |
| word operators                | `and or not eq ne lt …`, case-insensitive                                           | already read                                                                                   |
| method on `null` without `?.` | throws                                                                              | copy of `signInNullOutcome` still pending (Okta decides what a throw does)                     |

## The design in one paragraph

The tree and the sentence lens already speak a **dialect-neutral model**: a call is a
catalog name plus arguments, an attribute is `{source, path}`, a membership is one of six
kinds. A dialect is only a **spelling**. So `oie` is taught at exactly two edges — the
**projection** (Identity Engine text → neutral nodes) and the **printer/writers** (neutral
nodes → Identity Engine text) — and every lens intent, edit, move and fold in between
works unchanged. The existing round-trip proof (`printNode` re-parses what it prints and
refuses on mismatch) is the safety net for the whole dialect.

## Slices (one commit each, tests first)

1. **Parser — inline map.** `gobbleBraceList` reads `{key: value, …}` as a map node (key: a
   string literal or identifier; value: any expression, including a brace list), with spans.
   The evaluator declines it (`unsupported-node`, no verdict change); classic projection
   islands it. _Tests:_ parser spans, evaluator decline, classic corpus unchanged.
2. **`oie` dialect table + surface.** New `shared/rules/dialect/oie.ts`:
   - method name → catalog meaning (`toLowerCase` → `String.toLowerCase`, `length` →
     `String.len`, `contains` → `String.stringContains` on text / `Arrays.contains` on a list,
     `isEmpty`, `size`, `substring*`, `replace`, `removeSpaces`, …);
   - typed context attributes from the Identity Engine reference (`security.risk.level`
     text, `security.behaviors` list, `device.profile.managed` boolean, … ;
     `device.provider.*` read with type unknown);
   - user top-level properties (`user.id`, `user.status`, …) as internal properties read in
     member form.
     `SOURCE_IDS` gains `security`, `device`, `session` (classic surfaces don't list them, so
     classic behaviour is unchanged). `catalog.ts` gains `versionGreaterThan`/`versionLessThan`
     (refused on classic surfaces). New surface **`appSignIn`**: dialect `oie`, sources
     `user security device session`, result boolean; refuses what the Identity Engine
     reference doesn't document (`startsWith`, `stringSwitch`, `append`, `join`, `Arrays.get`,
     `toCsvString`) — read, never offered.
3. **Projection reads `oie`.** On an `oie` surface: `user.profile.x` → attribute; `user.status`
   → top-level property; `security.risk.level` → context attribute; `x.m(a)` → the catalog
   call with the receiver as first argument (`form: 'method'`); `user.isMemberOf({…})` →
   the existing membership meanings (`group.id` → ids; `group.profile.name` + `EXACT` → name
   / any name; no operator or `STARTS_WITH` → name starts with — **never** exact). Any other
   criteria key or combination stays an island with a reason code.
4. **Printer + writers spell `oie`.** Method form, `user.profile.` paths, dotted context paths,
   the criteria map; `OPERATOR_WRITERS.oie` filled (`s.contains(r)`, `s.isEmpty()`, `== null`,
   …) and a membership writer. Every mix of `&&`/`||` parenthesised.
5. **Facts + offering.** Four pending facts in the `ruleConditionFacts` shape:
   `signInDeviceProfileAccepted` (gates offering `device.profile` rows),
   `signInNullOutcome` (gates the "missing value" line), `signInExpressionLengthLimit`
   (gates the length lint), `oieListReceiverAccepted` (gates offering **is one of**, written
   `{…}.contains(x)` — valid SpEL, unconfirmed in Okta). Reading is never gated.
   _Proof:_ an `oie` corpus test — every documented example in the reference projects with
   **no islands** and prints back byte-identical; the sentence corpus tests run over it too.
6. **Data.** `oktaPolicyRuleSchema` narrows `conditions.elCondition.condition` to
   string | absent (lenient `.catch`); `['policyRules', id]` moves into `cache/keys.ts`.
   No new endpoint.
7. **UI (Policies tab).** `PolicyRulesList` rows move onto shared `ListRow`. A rule with a
   custom expression expands to:
   - **Custom expression** — the read-only sentence (a view over the lens) with the raw
     text in `RawExpressionWell`; each island shown as written with its reason; one line
     stating the rule's other conditions still apply.
   - **Draft a change** — the sentence editor (`surface="appSignIn"`) and text mode on a
     _local_ copy, plus **Copy expression**. No save, no write verb rendered.
     Stories (axe-clean) for each new component; component tests for draft/copy.
8. **Docs.** `docs/rule-expression.md` (Surfaces and dialects: `oie` declared; SpEL as the
   grammar authority), `features-plan.md` L → shipped, okta-expression-language skill note.

## What existing tests must keep passing

`catalog.test`, `groupRule.test`, `steps.test`, `sentence.corpus.test`,
`sentence.edits.corpus.test`, the evaluator suites, `explainExpression*`, Policies stories.
Classic behaviour must not move: the classic corpus round-trips identically.

## Out of scope (stated, not silent)

Evaluating an expression against a user (Access Trace's need — separate item). Writes to
a policy rule (needs its own ADR + `security-logging-reviewer`). `DateTime`/`toInteger`/
`getLinkedObject` — read as islands with a reason. Device-assurance and EDR semantics.
