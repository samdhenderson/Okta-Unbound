# Rule preview

How the rule builder ([rule-builder.md](./rule-builder.md)) states who an edited condition would
place. The decision and its reasoning are
[ADR-0015](./adr/0015-rule-preview-population.md); every number follows [claims.md](./claims.md).

## Exact or absent

The org snapshot holds no users, and PRIVACY.md promises it never will. So the preview runs over
one of two populations, each read on a press that first quotes its cost, and every user in it is
decided by the evaluator (`evaluateParsedRule`). No sampling and no "~N".

- **Preview** (`useRulePreview`) reads a candidate set that is a superset of the matches, plus the
  rosters of the rule's target and excluded groups. Its answer belongs to the text that read it
  and is dropped on the next edit.
- **Preview within a group** (`useGroupScopedPreview`) is offered when no candidate set can be
  built. The population is the members of a group the reader picks, never the org.

## Narrowing: the candidate set

`src/shared/rules/builder/preview/candidateSearch.ts` translates the condition. Soundness is the
one rule: every user the evaluator would call a match is a candidate. A clause that cannot be
argued sound adds no constraint, or refuses the whole translation with a
`CandidateWithheldReason` code.

| Condition                                                | Candidates                                                                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `a AND b`                                                | the conjuncts that translate, ANDed; every roster kept as an option                                          |
| `a OR b`                                                 | every disjunct translated: searches ORed, rosters merged, a search and a roster as a **union**               |
| `user.x == v`, `user.x` alone (boolean)                  | `profile.x eq v`                                                                                             |
| `<`, `<=`, `>`, `>=` on a number                         | `profile.x lt/le/gt/ge n`                                                                                    |
| `String.startsWith(user.x, "s")`                         | `profile.x sw "s"`                                                                                           |
| `String.stringContains(user.x, "abc")`, 3+ characters    | `profile.x co "abc"`                                                                                         |
| `user.status == "ACTIVE"`                                | `status eq "ACTIVE"`                                                                                         |
| `isMemberOfGroup`, `isMemberOfAnyGroup` (literal ids)    | those groups' rosters, used as the candidates directly                                                       |
| `user.x != null`, string                                 | `profile.x pr`, once `userSearchPresentEmptyString` is verified                                              |
| `user.x != null`, number / integer / boolean             | `profile.x pr`, once `userSearchPresentZeroFalse` is verified                                                |
| `Arrays.contains(user.arr, "v")`                         | `profile.arr eq "v"`, once `userSearchEqMatchesArrayElement` is verified                                     |
| `isMemberOfGroupName…` (eq, `StartsWith`, `Contains` 3+) | the rosters of every group `GET /api/v1/groups?search=` finds, once `groupSearchCoversEveryType` is verified |

Refused: negation, `String.endsWith`, a `co` literal under three characters, an attribute under a
transform, the other `Arrays.*` functions, `isMemberOfGroupNameRegex`, and an attribute that
shares a top-level field's name. Every user search also names every status, so a bare search's
default status set never narrows the population.

- **The smallest complete roster wins.** An AND keeps each roster conjunct as an option. When the
  condition's groups are walked anyway for the evaluator's group context, the preview reads every
  option and `rulePreviewAssembly` keeps the smallest one that was read whole; otherwise it reads
  the option naming the fewest groups.
- **A union** reads the search and the roster option, and de-duplicates by user id.
- **Name-based group searches** run as their own operation before the rest
  (`useOktaApi/rulePreviewReads.ts`), each page scheduled with `logQuery: false`. A name that finds
  more than `MAX_GROUPS_PER_NAME_SEARCH` (50) groups reads none of their rosters and withholds its
  counts as `group-names-over-cap`.

## Preview within a group

The hook's header is the spec for what is read, held and measured; in short:

- **States** (`GroupScopeState`): `unpicked`, then `sizing` (reading
  `GET /api/v1/groups/{id}?expand=stats`), then `sized` with the member count, the holding mode and
  the walk's quote. `size-failed` when the count cannot be read; `too-large` above
  `MAX_SCOPED_MEMBERS` (100,000), refused before any walk. `walking` reports members read; `held`
  ends in a stop code (`finished`, `capped`, `cancelled`, `failed`, `rows-dropped`). Any stop but
  `finished` withholds every total.
- **Full or projected.** At `FULL_PROFILE_CEILING` (10,000) members or fewer, each member's whole
  profile is held with id, status and the account dates. A larger group, or one with no reported
  count, keeps identity fields plus only the attributes the condition reads
  (`scopeProjection.ts`). `credentials`, `managedBy`, `_links` and `_embedded` are never held.
- **Stale attributes.** An edit that reads an attribute a projection dropped renders
  `stale-attributes` with a **Re-read**, never a count: a dropped attribute must never read as
  unset (ADR-0004 makes an absent attribute `null`). The re-read keeps the union of both
  projections.
- **Reuse.** One walk per group per builder session. A held scope is re-decided on every settled
  edit at no request cost, marked `stale` while the debounce is pending. Every finished walk is a
  whole roster for membership clauses about its group.
- **Counts are the group's.** "Of the 1,240 members of Sales, 312 match." Org totals are withheld
  (`ORG_TOTALS_WITHHELD_TEXT`). A target's joiners are stated only when its whole roster is held;
  otherwise `members-not-read`. Leavers withhold as `rule-credit-not-read`, because the walk does
  not read which rule added each member.
- **Lifetime.** React state only: never `entityCache`, IndexedDB, `chrome.storage` or a log (codes
  and counts only). Dropped on unmount or org change; an inactive tab stops a walk.

## One outcome

`evaluatePopulation` turns a population into `stepDown` rows. It builds a group list only from
whole rosters of every group the condition references by id; the candidate path adds the groups a
complete name search found. `useBuilderPreview` folds the two paths into one view (a run in flight,
then a finished preview for the current text, then a held group scope, then the offer), rendered
by `RulePreviewBody` as one `PreviewOutcome`. `defaultStatusScope` is recorded (every status
but DEPROVISIONED, from Okta's support article, not a live check); were it pending, every row
below **matches** would withhold as `status-scope-unverified`.

- **"Would leave" is withheld** until `conditionEditRemovesNonMatching` is verified, Okta credits
  the membership to this rule, and no other active rule on the group matches them.
- **Impact and the pinned user.** The one-hop impact comes from the org snapshot; its app list
  covers only Group Push apps, because those are the only apps the snapshot walks assignments for.
  The pinned test user is the user open in the Okta tab, offered with its cost and loaded on a
  press, never on arrival, then read clause by clause (`PinnedUserCheck`).
