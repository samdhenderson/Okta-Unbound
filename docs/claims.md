# Claims

What the panel is allowed to tell an admin, and how it says it. An answer it gives has to be
one an admin can take to a change board, so read this before you put a fact on screen that
the app worked out (deduced) rather than read off an Okta response, and before you write
user-facing copy. To withhold a claim is to decline it and name the absence and its reason.

Unfamiliar word? See the [glossary](./README.md#glossary).

## The rule

**Assert or withhold. Never hedge.**

An answer is either backed by evidence, in which case state it plainly, with no
qualifier, or it is not, in which case say that it is not, and why. The panel does not say "probably",
"likely", "approximately", or append a `?` to a label it is unsure of.

The rule covers what the panel shows and the facts a doc states about the code.
It is not a prose style: an explanation in a doc or a comment may say "usually"
when that is the truth.

### Uncertainty is a defect, not a disclosure

If a feature cannot state its answer with certainty, the feature is not finished. Wanting to
write "likely" means the feature does not know something it needs to know, so the work is to
find out. When the certain answer is not available yet, the order of preference is:

1. **Make it certain.** Fetch, compute, or verify whatever is missing.
2. **Narrow the question** until what remains is certain, and answer that. `Checked 3 of 12
apps` beats `12 apps (approximate)`.
3. **Withhold**, naming the absence and its reason, and file the gap as work.

Shipping the claim with a qualifier attached is not on the list, and neither is shipping it
bare and hoping.

| Situation                      | What ships                                                     |
| ------------------------------ | -------------------------------------------------------------- |
| Evidence supports the claim    | The claim, stated flat: `Added`, `Rule`, `12 members`          |
| Evidence is missing or deduced | A named absence: `Not predicted`, `Unresolved`, and the reason |
| The fact was never loaded      | Nothing at all (see **Absent is not zero**)                    |

### Going and finding out has a written cost

An attribution claim (which rule or path put someone in a group) comes from the first rung that
can answer, and no rung may be skipped. Here a rung is a step in a fixed order of evidence, not
a screen:

1. **Okta's own embed**: `_embedded['group-rules']` where the roster (the group's members) carried it. Free.
2. **The evaluator (the code that decides whether a rule's condition matches a user), given the user's complete group list.** No API traffic, and where nearly
   every answer should come from. A miss here is a defect here.
3. **The org rules listing**: one paginated `GET /api/v1/groups/rules`, shared org-wide through
   the entity cache (the panel's shared store of fetched entities).
4. **`GET /groups/{gid}/users/{uid}/group-rules`, automatically**, for what survives rungs 1 to
   3 unsettled. One call per unsettled row, once per row, only while the surface is on screen.
   The rows run as one tracked operation (`getMembershipRuleProofs`), which the activity bar
   shows and can cancel.

Rung 4 is the only one that scales with the row count. If it fires often, fix rung 2
([ADR-0001](adr/0001-rule-assessment-certainty.md), an architecture decision record).

### Blank, absent, and "we cannot read it" are three facts

The evaluator keeps what the org holds apart from what we can see:

| The attribute is…                              | The answer is                      |
| ---------------------------------------------- | ---------------------------------- |
| Present, holding a value                       | That value                         |
| Present holding `""`                           | `""`, a value and not "no value"   |
| Present and explicitly `null`                  | `null`                             |
| **Absent from the profile**                    | **`null`**                         |
| A top-level field missing from the response    | `unevaluable`, `field-not-fetched` |
| A top-level field we deliberately do not carry | `unevaluable`, `field-not-fetched` |
| Present but not a scalar                       | `unevaluable`, `operand-type`      |

An absent profile attribute is `null` because that is how Okta says "no value": its wire format
(what goes over the network) omits a null attribute, and Okta EL (the language inside group rule
conditions) is SpEL (the Spring Expression Language), so `null == "x"` is `false`
([ADR-0004](adr/0004-absent-attribute-is-null.md)). The absence that is ours still withholds. A
top-level Okta user field (`status`, `created`, `lastLogin`, …) resolves from the user root
through an explicit allow-list, because it is not on the profile. A field on that list but
missing from the response, or one we strip at the boundary (`credentials`), declines as
`field-not-fetched`, because the org may hold a value we cannot read.

This split rests on the zod boundary (where the content script checks each Okta response against a schema) preserving org-custom attributes (`oktaProfileSchema` is
`.passthrough()`) and on no path handing the evaluator a projected profile. If a trimmed
profile ever reaches the evaluator, that is the bug.

The same three facts appear at a **list**: an empty collection, a refused read, and a read that
has not happened are different answers, and a surface prints only the one that happened. A 403
flattened into `[]` asserts something the app never knew.

`listPolicies` ([`policyOperations.ts`](../src/sidepanel/hooks/useOktaApi/policyOperations.ts))
is the reference shape: it returns `listed` / `forbidden` / `failed`, and
[`usePoliciesData`](../src/sidepanel/hooks/usePoliciesData.ts) keeps the verdict as a
three-valued `readState`. A refusal is not cached, because it is a fact about the signed-in
role, and it does not go through the error banner, because it is a standing fact.

### Never guess a function's semantics

Expression coverage grows only where Okta's behaviour is exactly pinnable, because a guess
produces a confident wrong answer, which is worse than the `unevaluable` it replaces.
`isMemberOfGroupNameRegex` resolves through `shared/rules/safeRegex.ts`
([ADR-0002](adr/0002-linear-time-tenant-regex.md)), which never constructs a `RegExp` from
tenant text: a linear-time engine (a Thompson NFA, which tracks every possible state at once and never backtracks) runs the pattern under hard
caps on length, state count and step budget. A pattern outside its syntax subset or over a cap
is `unevaluable` with `regex-unsupported-syntax` or `regex-too-complex`, and the reason
sentence says the check was not performed, never that the user failed it.

## Evidence is structural, never lexical

**A decision about correctness never reads a string meant for a human.** If code branches on
whether a label says `Rule` or `Rule?`, editing the copy changes correctness and no test
notices. Evidence is carried in the type, next to the answer it qualifies:

- `membershipVerdict()` returns a `deduced: boolean` alongside `label` and `variant`.
  `isMembershipAttributionDeduced()` is the predicate (a true or false check) callers gate on, to decide whether something may happen.
- `GroupEffect` carries `kind` plus, when withheld, a `WithheldReason` code.
- `RuleMatchOutcome` is a three-valued union.

A reason code is never a sentence. `blastRadius.ts` ships codes only, and the prose lives in
`shared/rules/unevaluableReasonText` and the components. That module touches end-user-controllable
tenant data (rule names, conditions, group names), so it imports no logger and must never gain
one.

## The vocabularies

Four unions carry every claim the panel makes. Extend these rather than inventing a parallel
scheme.

**Rule evaluation is three-valued.** `RuleMatchOutcome` is
`'match' | 'no-match' | 'unevaluable'`. There is no boolean entry point, and `unevaluable` is
never rounded to `no-match`.

**A predicted access change asserts or withholds.** `GroupEffectKind` is
`'added' | 'removed' | 'not-predicted'`, and `not-predicted` always carries a `WithheldReason`:

| Code                                | Meaning                                                                                             |
| ----------------------------------- | --------------------------------------------------------------------------------------------------- |
| `rule-unevaluable-after`            | Another active rule on the group could not be evaluated, so we do not know it fails to hold them    |
| `another-active-rule-still-matches` | A different active rule keeps the membership; it is named                                           |
| `membership-not-credited-to-rule`   | Not rule-bucketed at all, so no rule's verdict can take it away                                     |
| `membership-attribution-deduced`    | Rule-bucketed, but _which_ rule was deduced rather than established                                 |
| `rule-inactive`                     | The only implicated rules are `INACTIVE`; they place nobody                                         |
| `app-mastered-group`                | An `APP_GROUP` roster is managed by its application                                                 |
| `rule-excludes-user`                | Every implicated rule's exclusion list names the user, or a group they are in; it never placed them |

**A membership states its source.** `membershipVerdict()` returns `Rule`, `Rule · N`, `Direct`,
`App`, or `Unresolved`, each with `deduced` set truthfully.

**A qualification verdict is never rendered from `RuleMatchResult` alone.** `RuleUserHeadline`
is `'grants' | 'inactive-would-match' | 'does-not-match' | 'excluded' | 'undetermined'`, with
precedence excluded, undetermined, does-not-match, then (active ? grants :
inactive-would-match). Rule status, the exclusion list and the user's memberships ride beside
the condition verdict on `RuleUserVerdict`. `GroupUserVerdict` puts provenance (where a membership came from) first
(`already-member`, `app-managed`, `inventory-unavailable`, `no-feeding-rule`) before
`would-be-added`, `not-qualified`, `undetermined`. Both live in
`shared/membership/qualificationTypes.ts` ([ADR-0010](adr/0010-a-subject-on-a-subjectless-rung.md)).

## What may be asserted

- **A membership's source**, when Okta's own provenance names it or the classification is
  `exact`.
- **An access change**, when the attribution behind it was established, the rule is active, no
  other active rule still matches, and every implicated rule evaluated.
- **A profile source**, read off the app row carrying `features: PROFILE_MASTERING`.
- **The group that grants an app**, when the embedded response names it. Where scope is `GROUP`
  and it does not, spend a visible, cancellable call or say the row is unresolved.
- **A dormant-access finding** may assert that no membership write landed, and measures age
  from `groups.lastFullWalkAt` (when the last full walk, a read through every page of the groups list, finished), never from `now`.

## What must be withheld

- **That nobody maintains an access path.** Absence of a write is not absence of an owner.
- **A removal predicted from a deduced attribution.** A wrong addition costs an admin a second
  look, and a wrong removal costs them access.
- **Anything downstream of an `unevaluable`.**
- **A second-order effect.** Prediction runs one pass, and the panel says it stops at one hop.
- **Any `isMemberOf*` clause without a complete group list**, all seven forms, in both
  directions.
- **A regex clause outside the safe engine's subset or caps.** It stays `unevaluable`.

## Voice

- **State the fact, not your confidence in it.** `12 members`, not `about 12 members`. `Added`,
  not `Likely added`.
- **Name the absence.** `Not predicted: the rule is inactive` beats `results may be incomplete`.
- **Say what happened, not what was attempted.** An unconfirmed write outcome is `unknown`,
  never `failed`.

## One word per concept

The same fact reads the same way on every surface (row, header, filter pill,
filter chip, button and prose), because a reader who meets two words assumes two
facts. Each word below comes from one map keyed by the type, so a gate never reads
it and a rewrite moves every surface at once (ADR-0024).

| Concept (type)                          | Word                                                                                                                                                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GroupRuleStatus` `ACTIVE`              | **Active**                                                                                                                                                                 |
| `GroupRuleStatus` `INACTIVE`            | **Inactive** — never _Paused_; the verb that sets it is _Deactivate_                                                                                                       |
| `GroupRuleStatus` `INVALID`             | **Broken**, in `danger`                                                                                                                                                    |
| Rule lifecycle verbs                    | **Activate rule**, **Deactivate rule** — a banner offering it included                                                                                                     |
| Group type `OKTA_GROUP` / `APP_GROUP` … | **Okta**, **App**, **Built-in** — never the raw enum                                                                                                                       |
| A check on a rung                       | **Check** + the counterpart the picker asks for (below)                                                                                                                    |
| A list's search field                   | **Search** + the plural noun: _Search applications…_                                                                                                                       |
| A computed answer written in place      | **Download CSV**                                                                                                                                                           |
| An event's outcome (`OutcomeClass`)     | **Refused** for `FAILURE` or `DENY`, never _Failed_ or _Denied_; **Succeeded** for `SUCCESS` or `ALLOW`, in an event's detail only; any other value prints Okta's own word |
| A landed event of a tier-1 type         | **Notable**                                                                                                                                                                |
| A fact an event did not carry           | **Not logged**, stated where the field belongs; a section with none is left out                                                                                            |

**A check is named for its counterpart.** The label names what the admin picks;
the `title` says what is answered and what it costs. In the table below a rung is a screen
inside a tab, the detail page of one entity.

| Rung  | Check       | Answers                                          |
| ----- | ----------- | ------------------------------------------------ |
| User  | Check rule  | Would this rule add the user?                    |
| User  | Check group | Would this group's rules add the user?           |
| Rule  | Check user  | Would this rule add that user?                   |
| Group | Check user  | Would this group's rules add that user?          |
| App   | Check user  | Is that user assigned the app, and through what? |

A filter chip prints the label of the pill that set it (`Size: 1-50`,
`Push: Not pushed`, `Type: Okta`), never the value it stores (`small`,
`not_pushed`, `OKTA_GROUP`).

## Absent is not zero

A fact that has not loaded renders as **absent**, never as `0`, `—`, or `None`. Zero is an
answer, and blank is the absence of one. A verb with no wired handler is **omitted**, not
shipped permanently `disabled`. A section that cannot answer its question says so, and nothing
is promoted to fill the empty slot.

## A page is not a total

Rows on screen and people who match are different numbers, and a capped fetch knows only the
first. **A count line states the population only when the app knows it.**

- Okta's answer arrives with the data: `Link; rel="next"` says rows were held back, and
  `X-Total-Count`, where the endpoint sends it, gives the population. Read them
  ([`shared/utils/oktaPagination.ts`](../src/shared/utils/oktaPagination.ts),
  [`shared/snapshot/syncMeta.ts`](../src/shared/snapshot/syncMeta.ts)) rather than inferring
  from `results.length`.
- Nothing held back: the page is the answer, and the count is stated flat.
- Rows held back: say how many are on screen and that there are more, and invent no total:
  _"Showing the first 20 matches — narrow the search to see the rest"_. "About 500" is a
  hedge wearing a number.
- The truncation flag is **required, not defaulted**, so a host that has not worked it out
  fails to compile ([`users/UserSearchResults.tsx`](../src/sidepanel/components/users/UserSearchResults.tsx)).
  Every path that replaces the rows clears it.

The same holds for any capped read: state the cap, never the guess.

## Every withheld answer is scheduled work

A withheld answer is the third choice of three, taken because the first two were not available
_yet_, so file the gap and refine the feature until it can guarantee its answer. Closing a gap
is better than loosening a rule here.

What remains permanently withheld in a group rule condition is Okta EL's `Time.*` and `Convert.*`
functions (Okta rejects them there), `Instant` and `DateTime` (the org's time zone is not readable
from where the panel evaluates), `String.replaceFirst` (its target is a Java regex),
`Arrays.add`, `Arrays.remove`, `Arrays.clear` and `Arrays.flatten` (they return a collection, which
no comparison here accepts), `Groups.*` (documented for group claims only), and the Identity Engine
functions with no Classic spelling: `Version.greaterThan`, `Version.lessThan`, `isMemberOfCriteria`,
`getGroupsCriteria`, `Within.days`, `Within.hours`, `Within.minutes` and `Within.seconds`.

`src/shared/rules/dialect/groupRule.test.ts` checks that paragraph against the code, and the
reason code for each is in [rule-expression.md](./rule-expression.md#catalog-and-surfaces).
