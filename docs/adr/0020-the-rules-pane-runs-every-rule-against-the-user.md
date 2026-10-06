# 0020 — A Rules pane on the user rung runs every group rule against that user

Status: Proposed — 2026-10-06

## Context

An admin asking "what will Okta do with this person" has two partial tools. The
Groups pane says why the user is in each group they hold. The user rung's
**Check rule** verb (`useUserQualification`,
`src/sidepanel/hooks/useUserQualification.ts`, rendered by
`UserQualificationSurface`) answers for one rule the admin picks. Nothing runs
**every** rule against the user and says which would place them, which would
not, and which the panel cannot judge. That layout is the one Sam first sketched
for the Clause Ledger program and cut to keep that program on existing surfaces
(`I-049`).

Everything the surface needs is already on the rung:

- the user, and their **complete** group list, which `groupContextOf`
  (`src/shared/membership/groupContext.ts`) turns into the evaluator's
  `RuleGroupContext`;
- the org's rule inventory, three-state (`RuleInventoryState` in
  `src/sidepanel/hooks/useUserMemberships.ts`), served from the snapshot's
  `rules` collection or one shared walk (`loadOrgRules`);
- the engine: `assessRuleForUser` (`src/shared/membership/qualification.ts`)
  returns a `RuleUserVerdict` with a headline of `grants`, `inactive-would-match`,
  `does-not-match`, `excluded` or `undetermined`, plus the target groups and how
  much of them the user already holds (`coverage`);
- the display: `RuleUserReport`, which wraps `ClauseLedger`
  (`src/sidepanel/components/shared/ClauseLedger.tsx`).

So the request is a composition: a surface that maps the inventory through the
existing engine and renders the result. It must respect ADR-0001's ladder (no
rung may be skipped, an unanswerable clause is withheld with its reason, never
rounded to `false`) and ADR-0010 (the subject is the rung's own user, loaded whole,
answered with its own verdict). Sam asked for a written proposal first, covering
four things: where it sits on the user page, how rules are ranked, how rules the
panel cannot evaluate are treated, and how hundreds of rules render.

## Decision

**The user rung gets a fourth pane, `Rules`, that evaluates the whole inventory
against the rung's user in one local pass and renders three ranked groups of
cards.** No request is added, and none is issued per rule.

### 1. Placement: a pane of the user rung

`UserDetailPane` (`src/sidepanel/components/users/userDetailPane.ts`) becomes
`'groups' | 'apps' | 'profile' | 'rules'`, and `UserDetailPanel` gains the tab
after **Profile**. A pane, not a section above the panes, because the existing
rung-level surface (`UserQualificationSurface`) holds the answer to one asked
question and has a Clear, while this one answers a standing question about the
whole org and has no asked state. A pane, not a Home report, because a Home report
would need a user picked first, and the rung already holds one.

- The tab's `count` is the number of rules assessed, and is **absent** until the
  inventory and memberships have both loaded. Absent is not `0`.
- The pane is hidden, not unmounted, like the other three, and its derived
  verdicts compute only after the pane is first shown (`isActive`-gated). Nothing
  it needs is fetched: it reads what `useUserMemberships` already holds.
- **Check rule** stays. It is the one-rule verb for an admin who knows the rule;
  the pane is for one who does not. Both call `assessRuleForUser`, so they cannot
  disagree about the same rule and user.
- Inputs not loaded read as **pending**, with the same two sentences
  `UserQualificationSurface` uses ("Waiting for the user's memberships to load.",
  "Waiting for the rule inventory to load."). A verdict over
  `memberships === undefined` would read every group as not held. An inventory in
  the `unavailable` state shows that the org's rules could not be loaded, with no
  counts.

### 2. Ranking: three groups, in the order an admin acts

Each rule's `RuleUserVerdict` is placed in exactly one group, by `headline` and
`coverage`, never by a string:

| Group                    | Headline and coverage                                                                                   | Reads as                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Would add**            | `grants` and `coverage` is `none` or `some`                                                             | The rule is active, matches, and places the user somewhere they are not. |
| **Would not add**        | `does-not-match`, `excluded`, `inactive-would-match`, or `grants` with `coverage` `all` or `no-targets` | A fact about the rule and the user, with its cause named.                |
| **Cannot be determined** | `undetermined`                                                                                          | The panel did not evaluate it, and says why.                             |

- **`grants` with `no-targets`** is **Would not add** with the cause "the rule names no target group". **`grants` with every target already held** is **Would not add**, with the cause
  "already a member of every target group": the rule matches and changes nothing,
  and the list does not count it as an addition. `inactive-would-match` is **Would
  not add** with the cause "rule is not active": the headline already says the
  rule places nobody today.
- **Within Would add**: more not-yet-held target groups first, then rule name.
- **Within Would not add**: `excluded`, then `does-not-match` by fewest failing
  clauses first (the rules closest to matching are the ones an admin asks about),
  then `inactive-would-match`, then already-held, each then by rule name.
- **Within Cannot be determined**: by reason code, then rule name, so rules
  that fail for one shared reason sit together.
- **The header sums to the total.** "412 rules: 7 would add, 380 would not add,
  25 cannot be determined." The three counts are computed from the same pass that
  places the cards and are asserted to sum to the number assessed; the sentence is
  withheld, with its reason, if any input is missing.
- **Never "would leave".** The pane states what a rule would add. Whether a rule
  would remove a member is withheld, as ADR-0015 withholds leavers: the
  evaluator reads who a rule matches, not who a rule credited. The Groups pane
  already says what credited the memberships the user has.

### 3. Rules the panel cannot evaluate: neutral, counted apart, never folded

- A `Cannot be determined` card uses the neutral treatment `ClauseLedger` already
  gives an unresolved clause: no `danger` or `warning` palette, and the
  whole-rule chip reads "Cannot be determined". The `Badge` variant is `neutral`.
- It is a **third count, never folded into either of the others.** The header
  never says "N would not add" over a figure that includes rules the panel did
  not evaluate, and never says "N would add" over one that includes a guess.
- Each card names the reason from `UNEVALUABLE_REASON_TEXT`
  (`src/shared/rules/unevaluableReasonText.ts`), read from the verdict's
  `condition.reasonCode`, never from the sentence. A rule with no condition reads
  `empty`. Reasons are sentences about the **panel** ("this panel cannot
  evaluate"), never about the user.
- The group is filterable by reason, and each reason is shown with its count, so
  an admin facing 25 can see that 19 share one cause. That count row is
  `ListCountLine`'s, following `docs/list-controls.md`.
- Nothing about an undetermined rule moves it out of the group on a heuristic. If
  the panel later gains a function, its rules move because the evaluator now
  answers, not because the pane guessed.

### 4. Hundreds of rules: count everything, mount a window, open on demand

- **The pass is complete and exact; the mount is a window.** Every rule is assessed
  in one `useMemo` over `(user.id, memberships, inventory)`, so all counts and
  ranks cover the whole org. Only the cards **mounted** are windowed.
- **Windowed with the house pattern.** The list mounts the first
  `visibleCount` cards and grows through a **Load more** footer, as
  `MemberList` (`src/sidepanel/components/members/MemberList.tsx`) does, with the
  same "Showing N of M" line. Would add is ordered first, so it is the
  first thing mounted.
- **Cards are collapsed.** A card is a `ListRow` holding the rule name, its
  status, the headline and the cause in one line. Opening it mounts
  `RuleUserReport` (so the `ClauseLedger`, and its explanation tree, exist only
  for cards that were opened). A card the reader opened keeps its disclosure when
  they scroll back to it.
- **Filter and search.** The count row's three groups scope the list, and a
  search field over rule name and target group names narrows it. Both act on the
  full assessed set, and the count line states "N shown of M".
- **No per-rule request, ever.** Resolving the target group names the cards print
  goes through `useGroupNameResolver`, for ids a mounted card is about to print
  (ADR-0001, rule 5), never across the inventory.
- **A cost gate, not a hope.** The pass is synchronous. A test assesses 1,000
  generated rules and must finish within 100 ms; a pass that does not reopens this
  record and moves the pass into chunks.

### 5. What it does not do

- It writes nothing, stores nothing and logs only counts and outcomes. Rule names,
  expressions and group names are untrusted tenant text, rendered through React's
  escaping, never persisted and never logged.
- It does not promise that Okta applies a `would add` rule: Okta applies rules
  asynchronously, and the card says what the rule matches today, as
  `RuleUserReport` does.

## Consequences

- The surface is mostly composition: `assessRuleForUser`, `RuleUserReport` and
  `ClauseLedger` are reused unchanged. New code is the pass's grouping and ranking
  (a pure function in `src/shared/membership/`, tested without React), the pane,
  and the card row.
- `UserDetailPane` widens, so the navigation layer that addresses a pane by name
  and `useUsersTabState`'s deferred-load gating are touched.
- The pane adds no request, and the rung's rules read is the one it already pays
  for. A user on an org whose rules cannot be read sees the unavailable state, not
  an empty list.

## Alternatives considered

- **A section above the panes, beside `UserQualificationSurface`.** It would put a
  standing answer into a place built for an asked one, with a Clear that has
  nothing to clear. Rejected.
- **A Home report that takes a user.** It needs a user picker the rung already has
  answered, and loses the rung's complete memberships. Rejected.
- **Four groups, with "Matches but already a member" as its own.** It is true, and
  it splits one idea ("changes nothing") across two groups. Sam's three groups
  stand, and the cause line carries the distinction. Rejected.
- **Fold unevaluable rules into "would not add".** It would turn "the panel did not
  evaluate this" into a verdict about the user, which `docs/claims.md` forbids.
  Rejected.
- **Virtualise the list.** A windowing library for a list whose rows are
  collapsed and which already has a house "Load more" pattern. Rejected.
- **Evaluate in the background and cache the result.** It would persist a
  per-user answer to a question about a person, and PRIVACY.md promises none is
  stored. Rejected.

## Verification

- A pure `groupRuleVerdicts` test: every headline and coverage combination lands in
  exactly one group, the three counts sum to the number assessed, and a rule with no
  condition lands in Cannot be determined with reason `empty`.
- The ranking tests pin each ordering above with a fixture of rules, including the
  fewest-failing-clauses order.
- A component test (`RulesPane`) mounts with `memberships: undefined` and asserts
  pending text and no counts, then with an `unavailable` inventory and asserts the
  unavailable state and no counts. A third mounts 300 cards, asserts the window,
  and asserts no `ClauseLedger` is mounted until a card is opened.
- A request-count test asserts the pane issues zero requests beyond the rung's
  own.
- Stories for the pane and the card, axe-clean, per `docs/component-explorer.md`.
- The 1,000-rule timing gate in section 4.
- `npm run lint:cited-paths` covers the paths cited here.
