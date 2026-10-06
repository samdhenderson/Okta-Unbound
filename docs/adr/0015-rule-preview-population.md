# 0015 — A rule preview counts a population the evaluator decided, never one it estimated

Status: Proposed — 2026-10-04

## Context

The rule builder previews who an edited condition would place. The design
handoff assumed an exact preview from a local user snapshot. There is none, and
PRIVACY.md promises there never will be: the org snapshot holds groups, apps,
rules and app-group assignments, and no user rows. Every number the preview
shows still has to follow `docs/claims.md`: known, or withheld with a reason.
So the question is where a whole population comes from without persisting
users, and without sampling ("~N", "a sample of 500" are the qualifiers that
doc forbids).

## Decision

**Two sources. Both are decided user by user by `evaluateParsedRule`, and
neither is ever written down.**

1. **Candidate search (default).** `candidateSearch` translates the condition
   into a `GET /api/v1/users?search=` expression, the rosters of the groups it
   names, or the union of the two (an OR of group and attribute clauses). The
   result only has to be a **superset** of the evaluator's matches. Precision is
   cost, not correctness, so a clause that cannot be argued sound adds no
   constraint or refuses the translation. `userSearchEqCaseSensitivity` does not
   matter for soundness: a case-sensitive `eq` returns exactly the holders and a
   case-insensitive one adds their case variants, and both sets contain every
   match. Search-index lag is accepted, as it is for Ask's Find
   (`ask/engines/find.ts`): a user written moments ago may be missing. The
   search names every status, so a bare `search`'s default status set never
   narrows the population. Name-based group functions resolve through
   `GET /api/v1/groups?search=`, and a name that finds more than
   `MAX_GROUPS_PER_NAME_SEARCH` (50) groups reads none of their rosters and
   withholds its counts: each found group costs a roster walk, and a broad name
   can match thousands.
2. **A chosen group (when no search bounds the condition).** The reader picks a
   group; the population is that group's members, never the org.
   `useGroupScopedPreview` reads the group's member count (`expand=stats`), then
   on a press walks `/groups/{id}/users`, one Link-header walk in one cancellable
   `runOperation` leg, named in the quote (ADR-0007) with its spend in the
   activity bar. Nothing walks on its own (ADR-0013).

**Full or projected, decided by the member count before the walk.** The roster
endpoint already returns whole profiles, so keeping them costs no request and
lets every later edit be decided from memory. A group of 10,000 members or fewer
keeps each member's whole profile plus id, status and the account dates. A larger
group, or one whose count Okta does not report, keeps identity fields plus only
the profile attributes the condition reads. Measured: a validated user costs
about 1.4× its JSON size on the V8 heap, 0.8–3.2 KB depending on custom
attributes, double for names outside Latin-1, so the full ceiling is 8–32 MB (64
MB two-byte); a projected member is under 0.5 KB, so the 100,000-member cap is
under 50 MB (100 MB two-byte). A group above that cap is refused. `credentials`,
`managedBy`, `_links` and `_embedded` are never held.

**An attribute that was not kept never reads as unset.** The evaluator reads an
absent profile attribute as `null` (ADR-0004), and a projected member cannot tell
"no value" from "dropped". So a projection records what it kept, and an edit that
reads a dropped attribute shows `stale-attributes` with a Re-read instead of a
count. The re-read keeps the union of both projections.

**One walk per group, reused.** Each group is walked once per builder session;
re-picking it reads nothing. Every finished walk is a whole roster, so it also
answers membership clauses about its group.

**Counts are the group's.** "Of the 1,240 members of Sales, 312 match." Org
totals are withheld with their reason, because one group's members are not every
user. Joiners to a target group are stated only when that group's whole roster is
held. Leavers are withheld (`rule-credit-not-read`): the walk does not read
which rule added each member.

**Where the members live.** Only in the hook's React state for the builder
session: never in `entityCache`, IndexedDB, `chrome.storage` or a log line (codes
and counts only). They are dropped when the builder rung unmounts or the org
changes, and an inactive tab stops a walk.

**Group functions get a group list only from whole rosters.** For
`isMemberOfGroup` / `isMemberOfAnyGroup` with literal ids, each user's group list
is built from the whole rosters of exactly those groups (the chosen group's
included). An id with no whole roster, or a computed id, gets no list, so the
evaluator says `unevaluable` and the counts below it are withheld. A name-based
function gets a list only from a complete group search and the whole rosters of
every group it found, and never in a group scope.

**"Would leave" is withheld** until `conditionEditRemovesNonMatching` is
verified, Okta's `group-rules` embed credits the membership to this rule, and no
other active rule on the group matches the user.

## Consequences

- A preview count is exact over what was read, or absent. An incomplete walk
  (cancelled, failed, capped, or a row dropped by validation) withholds every
  population total and states only how many were read.
- No preview states an org-wide total for a condition no search bounds. That
  replaces an org-wide scan capped at 25,000 users, which gave large orgs no
  total at all and held every user's profile to answer one condition.
- PRIVACY.md and `docs/security.md` say a chosen group's members are read into
  panel memory for the open builder only and discarded. A future change that
  caches them, or shares them across rungs, reopens this record.

## Alternatives considered

- **Persist users in the org snapshot.** Exact and fast, and it breaks a public
  privacy promise. Rejected.
- **Sample and extrapolate.** That is a projection presented as a count. Rejected
  under `docs/claims.md`.
- **Trust Okta's search as the answer.** A search does not evaluate Okta EL.
  Using it only as a candidate bound, with the evaluator deciding, keeps one
  judge.
