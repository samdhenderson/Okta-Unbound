# The okta-unbound rule evaluator

What this repo computes from a group-rule expression, what it refuses, and the
house rules for changing it. Read this before touching `src/shared/ruleEvaluator.ts`,
`src/shared/rules/explainExpression.ts`, `src/shared/rules/safeRegex.ts`, or any
surface that says why someone is in a group. The {{rules}} row for extending the
evaluator also routes through `docs/claims.md` and ADRs 0001–0004 — read those for
the reasoning; this file is the map.

## What it is

`[verified: src/shared/ruleEvaluator.ts module header]` A client-side evaluator for
**Classic EL group-rule conditions only**:

- Parses with `jsep` (AST only — no code generation), then walks the AST against an
  explicit allow-list. Never `eval`, never `new Function`; the MV3 CSP forbids both
  anyway. Rule text is untrusted input.
- **Three-valued (Kleene) logic.** Every evaluation is `match`, `no-match`, or
  `unevaluable` (`RuleMatchOutcome`). An unresolvable operand poisons only what
  depends on it: `unresolvable || true` is `true`, `unresolvable && false` is
  `false`. It never answers `no-match` because it failed to understand.
- **No boolean entry point.** A two-valued API would collapse "did not match" into
  "could not tell", which membership attribution would read as a manual add.
  New code calls `tryEvaluateRuleExpression` or
  `tryEvaluateRuleExpressionDetailed` (adds the reason code).
- `app.*` expressions are never resolvable client-side.

## What it supports

The allow-lists are the source of truth — read them, don't copy them into docs
(the next edit to the map would make the copy wrong):

- `SUPPORTED_FUNCTIONS` — every `String.*` / `Arrays.*` function the evaluator
  computes, with arity. Its doc comment lists the deliberate absences: `Time.*` and
  `Convert.*` (Okta rejects both in rule conditions), `String.replaceFirst` (needs
  match-span capture the safe regex engine doesn't track), `Arrays.add` /
  `Arrays.flatten` (return collections, answer nothing).
- `GROUP_MEMBERSHIP_FUNCTIONS` — the `isMemberOf*` family, including
  `isMemberOfAnyGroupName`, which Okta's reference does not list.
- `RULE_CONNECTIVE_OPERATORS` (and its conjunctive / disjunctive / negation
  siblings) — symbolic **and** word forms (`&&`/`AND`/`and`, `||`/`OR`/`or`),
  because real tenant rules use both, whatever Okta's docs show.

Every refusal has a reason code — `RuleUnevaluableReason`: `empty`, `too-long`,
`parse-error`, `unsupported-operator`, `concat-non-string`, `group-membership-fn`,
`regex-unsupported-syntax`, `regex-too-complex`, `unknown-fn`, `fn-arity`,
`unsupported-node`, `operand-type`, `negation-operand-type`, `negated-null`,
`field-not-fetched`, `not-a-boolean`, `index-out-of-range`, `index-not-integer`,
`index-on-null`, `walk-failed`. A surface that explains a refusal reads the code, never a message
string ({{rules}}: "A correctness decision never reads a string written for a
human").

## The decisions behind it

| ADR                                           | Rule it fixes                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/adr/0001-rule-assessment-certainty.md`  | Four rungs, cheapest first: Okta's `_embedded['group-rules']` → the evaluator with the user's **complete** group list → the org rules listing → per-row `GET /groups/{gid}/users/{uid}/group-rules`. A rung-4 call that fires often is a rung-2 defect. Also: `user.status` must not be read from the profile. |
| `docs/adr/0002-linear-time-tenant-regex.md`   | `isMemberOfGroupNameRegex` patterns run through `src/shared/rules/safeRegex.ts` — a Thompson-NFA engine with no backtracking. `new RegExp` is never called on tenant text.                                                                                                                                     |
| `docs/adr/0003-stringswitch-matched-cases.md` | `String.stringSwitch` is implemented in full — substring keys, first key in argument order wins, default otherwise.                                                                                                                                                                                            |
| `docs/adr/0004-absent-attribute-is-null.md`   | An absent profile attribute resolves to `null`, matching Okta's "never populated is null".                                                                                                                                                                                                                     |

## Group membership needs the whole list

`isMemberOf*` is two-valued over the list it's given: a group missing from the list
reads as a confident "not a member". So the evaluator takes the user's **complete**,
`Link`-paginated membership list across all sources —
`[verified: src/shared/membership/groupContext.ts]` — never the groups a screen
happens to have cached. Without a list, membership calls return
`group-membership-fn` (unevaluable), not `false`.

## Where it differs from what Okta documents

Keep these straight when answering a question about Okta from the evaluator's
behaviour, or vice versa — **the Okta docs are authoritative on what Okta accepts;
the evaluator is authoritative on what this app will compute**:

- **Case sensitivity.** The evaluator compares strings and group names
  case-sensitively; comments at `src/shared/ruleEvaluator.ts:761` and `:1214` say
  this mirrors Okta. Okta's Classic reference does not document case sensitivity
  for `==` or the name functions (the only published "case-sensitive" statement is
  on an OIE / Office 365 page). Treat the code comment as the evaluator's
  contract, not as a citation for Okta's behaviour.
- **Operators.** It accepts `&&` / `||` and the word operators in any letter case
  (`and`, `AND`, `And`; `eq`, `ne`, `gt`, `ge`, `lt`, `le`), as SpEL's tokenizer does;
  Okta's Classic reference shows only `AND` / `OR`.
- **`isMemberOfAnyGroupName`** is supported here and absent from Okta's reference.
- **`Arrays.*` in rule conditions** — the evaluator computes `Arrays.contains`,
  `get`, `size`, `isEmpty`, `toCsvString`; Okta's reference contradicts itself on
  whether rules may use them (`group-rules.md` §2).

## Identity Engine expressions are read, not evaluated

An `ACCESS_POLICY` rule's `elCondition` is projected for reading only: the `appSignIn`
or `accountManagement` surface, dialect `oie`. The projection and printer are in `src/shared/rules/builder/tree/projectOie.ts`
and `print.ts`, the spelling table in `src/shared/rules/dialect/oie.ts`, and the rules in
`docs/rule-expression.md`. The evaluator still answers Classic group-rule text only.
Evaluating Identity Engine EL against a user is `docs/features-plan.md` item N. Where
Okta's docs are silent on grammar, SpEL is the authority. Okta's runtime behaviour (what
a throw does) stays an Okta fact. The shared parser reads SpEL grammar for Classic too:
case-insensitive word operators and `true`/`false`/`null`, `gt`/`ge`/`lt`/`le`, the doubled-quote
escape, and collection operations (kept as written).

## Changing it — house rules

From `docs/claims.md` and the ADRs; listed here so a change doesn't miss one:

1. **Never guess.** A construct whose Okta semantics aren't pinned by Okta's own
   documentation resolves to `unevaluable` with a reason code. Before adding a
   function, find the row in `functions.md` and its `[docs]` source; an
   `[undocumented]` behaviour is not implementable, it's withheld.
2. **Never execute a tenant-authored regex** with `RegExp`. Use `safeRegex`.
3. **New reason codes are type members**, not strings, and every surface that
   shows a refusal reads the code.
4. **Prove a new test isn't vacuous** — revert the fix and watch it fail (the
   `unbound-test` skill has the procedure). The parity suite
   (`src/shared/ruleEvaluator.parity.test.ts`) is the exhaustive outcome table for
   `tryEvaluateRuleExpression` — "a red row here is a semantic regression in the one
   place a wrong answer becomes a wrong access decision". Add rows; never loosen one.
5. **Security review** — this is untrusted-input parsing. Run
   `security-logging-reviewer` on the diff.

To check that every path this file cites still exists:

```
grep -rho 'src/[^ ,)`:]*' skills/okta-expression-language | sort -u |   # from the agents branch
  while read -r p; do test -e "$p" || echo "stale: $p"; done
```
