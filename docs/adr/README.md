# Architecture decision records

Records of decisions where the **reasoning** has to outlive the rule.

Seventy-four records were deleted on 2026-09-09 and the rules that were still
live were folded into the specs in `docs/` as plain house rules. Numbering
restarts at **0001**. The shelf now holds 36 records: 25 Accepted and 11
Proposed.

| Record                                                               | Status   | Decision                                                                                                                                                                                         |
| -------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [0001](0001-rule-assessment-certainty.md)                            | Accepted | Rule assessment: the certainty ladder, and which expression functions the evaluator refuses                                                                                                      |
| [0002](0002-linear-time-tenant-regex.md)                             | Accepted | Evaluate tenant-authored group-name regexes with a linear-time matcher, never `RegExp`                                                                                                           |
| [0003](0003-stringswitch-matched-cases.md)                           | Accepted | Support `String.stringSwitch` — Okta's own docs pin its match, order, and default behaviour                                                                                                      |
| [0004](0004-absent-attribute-is-null.md)                             | Accepted | An absent profile attribute is `null`, because that is the only way Okta reports "no value"                                                                                                      |
| [0005](0005-session-chrome.md)                                       | Accepted | `ContextBar` carries session chrome — refresh and selection — and that list is closed at two (amended: now the panel top's chrome bar)                                                           |
| [0006](0006-saved-collections.md)                                    | Accepted | A saved collection stores ids; a display name is stored only for users, and only on request                                                                                                      |
| [0007](0007-verb-cost-in-two-quotes.md)                              | Accepted | A basket verb quotes its cost twice — preflight, then run — and names a walk rather than guessing it                                                                                             |
| [0008](0008-a-verb-scoped-to-a-filter.md)                            | Accepted | A strip may host a verb scoped to a pane's filter, run over an ad-hoc basket that is not the basket                                                                                              |
| [0009](0009-a-write-with-no-prior-state.md)                          | Accepted | A password change is recorded and refused an undo, because Okta returns no previous value to restore                                                                                             |
| [0010](0010-a-subject-on-a-subjectless-rung.md)                      | Accepted | A rule or group rung may hold one fetched subject — loaded whole, owned by the rung that asked, answered with its own verdict                                                                    |
| [0011](0011-user-guide-is-a-chrome-free-page-of-leaf-components.md)  | Accepted | The user guide is a chrome-free page of real leaf components fed static fixtures, not demo tabs against a facade seam                                                                            |
| [0012](0012-the-concierge-greeting-is-the-one-decorative-motion.md)  | Accepted | The first-run show is the one place decorative motion is allowed — once, skippable, off under reduced motion; since 2026-11-28 the panel-top intro alone                                         |
| [0013](0013-an-ask-that-walks-nothing-org-sized-runs-itself.md)      | Accepted | A complete sentence runs at once unless its quote could grow with the org; a walk whose length is the org's size never runs unasked (the Ask card itself is retired)                             |
| [0014](0014-rule-condition-edited-as-text-patches.md)                | Proposed | a rule condition is edited as patches to its text, parsed by the evaluator's parser, and saved only as a named, undoable verb                                                                    |
| [0015](0015-rule-preview-population.md)                              | Proposed | a rule preview counts an evaluator-decided population, from a candidate search or the in-memory members of a chosen group                                                                        |
| [0016](0016-the-sentence-lens-is-the-cross-surface-editing-model.md) | Proposed | the expression editor is a lens over the tree on every surface; surfaces decide what is offered, dialects how it is printed                                                                      |
| [0017](0017-walked-app-groups-live-in-their-own-collection.md)       | Proposed | a walked app-group list is stored in its own snapshot collection, outside every sweep, and expires by age                                                                                        |
| [0018](0018-the-request-log-counts-what-it-did-not-send.md)          | Proposed | the request log counts requests it refused to send in an additive `notSentCount`; `outcome` keeps its three values                                                                               |
| [0019](0019-the-group-rungs-hooks-take-its-client.md)                | Proposed | the group rung's four private API clients become one narrowed `api` parameter each, landed one hook at a time                                                                                    |
| [0020](0020-the-rules-pane-runs-every-rule-against-the-user.md)      | Proposed | a Rules pane on the user rung evaluates every rule against that user locally and ranks would add, would not add, cannot be determined                                                            |
| [0021](0021-access-trace-resolver.md)                                | Proposed | Access Trace resolves in a pure function over a loaded facts snapshot, with typed unevaluable conditions, and ships behind the `oie` dialect                                                     |
| [0022](0022-a-plan-may-pace-itself.md)                               | Accepted | a plan leg may cap its own requests per minute in one bucket; estimates still gate nothing, and no bucket gets a ceiling                                                                         |
| [0023](0023-the-app-rung-may-add-people-to-a-group.md)               | Accepted | a rung may write to another entity when the object is a result it computed — the Profiles pane adds the users its scan found to the group that fits                                              |
| [0024](0024-one-entity-grammar.md)                                   | Accepted | The five entity tabs share one list rung, one detail rung, one word per concept and one export path; checks are named for their counterpart                                                      |
| [0025](0025-history-counts-runs.md)                                  | Accepted | The action history's cap counts runs (`runId`), not entries; an entry without one is its own run, and only membership entries share one                                                          |
| [0026](0026-one-write-flow.md)                                       | Accepted | Every write runs one flow — measure, confirm, running, outcome — with tone and reversibility from the type and misses listed by typed reason                                                     |
| [0027](0027-ticked-rows-act-from-the-page-in-select-mode.md)         | Accepted | Ticked rows act from the page they were ticked on, through the page's strip in a selection mode; rows are ticked in Select mode                                                                  |
| [0028](0028-interrupted-work-can-be-resumed.md)                      | Accepted | Work a 401 interrupted can be resumed: a read reloads once after sign-in, a run may re-send only what the scheduler marked `notSent`, never automatically                                        |
| [0029](0029-the-panel-top-is-two-lines.md)                           | Accepted | The panel top is two lines — the chrome bar, then the path line with Back — at 84px of fixed chrome, and Back is lifted from the no-back-button rule                                             |
| [0030](0030-activity-attribution-reads-evidence-fields.md)           | Proposed | Activity names who acted (Unbound, Workflows, API token, group rule, Okta, self, person) from evidence fields in a fixed order, never from `displayMessage`                                      |
| [0031](0031-activity-reads-less-and-joins-the-org.md)                | Proposed | Activity leaves noise out at the source per view, folds events into facts, and joins them with the org as it is now, labelled with when each org-side fact was read (point 4 superseded by 0032) |
| [0032](0032-activity-reads-what-the-range-and-kind-name.md)          | Accepted | An Activity pane's opening read walks its range and kind, up to 3 pages, as one stoppable walk; the kind is sent to Okta; past the cap, one press reads 3 more                                   |
| [0033](0033-the-guide-scrolls-natively.md)                           | Proposed | the user guide scrolls natively; shows and scenes follow the scroll (pinned, scrubbed), and nothing takes a scroll gesture                                                                       |
| [0034](0034-the-scroll-root-draws-its-own-scrollbar.md)              | Accepted | The panel's scroll root hides its native scrollbar and draws an overlay thumb, so the scroller is as wide as the panel top                                                                       |
| [0035](0035-the-header-states-a-summary-that-never-truncates.md)     | Accepted | The page header states a per-entity summary (lead, counts, notice) that wraps and never truncates; timestamps live in the rung body                                                              |
| [0036](0036-activity-saved-views-store-enums-and-ids.md)             | Accepted | Saved Activity views store enums, range presets, entity ids and event type codes, never names, search text, IPs, countries or events; capped per org, scoped by origin                           |

## What went wrong the first time

Worth knowing, because the failure mode is easy to repeat.

The corpus grew to 74 records and roughly 12,000 lines, and every convention in
the project came to be cited by number. Reasoning about a single rule meant
walking a chain — `0051 §1` superseded by `0061 §1` superseded by `0068`, with
`0069` quietly falsifying `0061`'s worked example. Four records to learn one
thing, and the answer was in none of them individually.

Three specific failures, so they can be recognised early:

- **Records outlived their accuracy.** Because a record is immutable once
  accepted, and the code is not, a record slowly becomes a description of a
  system that no longer exists. Rewriting the specs against the code turned up
  drift in nearly every one: a whole shipped feature no record described, a
  record naming four published custom properties where the code publishes two, a
  flatly-stated ban with four live exceptions, a narration script filed under a
  path that was never used.
- **`Status:` stopped meaning anything.** Fifteen records sat at `Proposed`.
  Twelve of them were fully implemented and shipped; the field was simply never
  flipped. Deleting them as "never accepted" would have destroyed twelve live
  rules.
- **The rule and its argument were stored together**, so finding the rule meant
  reading the argument, every time — and the argument is the part that ages.

## The rule now

**A convention goes in a spec doc. An ADR is for the fork.**

Ask: if the reasoning were lost, would someone re-litigate this? If yes, write
the record. If the outcome can simply be stated as an instruction, state it in
the owning doc and write nothing here.

The bar is the plan-and-approval gate in `CONTRIBUTING.md` ("Proposing a change"): a change that commits to an
approach, is architecturally significant, is cross-cutting, touches the security
surface, or changes an existing contract. A change that does not need a plan does
not need a record.

## Writing one

1. Take the next number after the highest in this directory. Filename `NNNN-short-kebab-title.md`.
2. `Status: Accepted` with a date. If it is genuinely still a proposal, say so —
   and come back and change it, or delete it. A record that sits at `Proposed`
   while its code ships is worse than no record.
3. Context / Decision / Consequences. Keep it short; the argument is the point,
   not the ceremony.
4. **State the resulting rule in the owning spec doc in the same PR**, and add it
   to that doc's routing row if it is new. The record holds the _why_; the spec
   holds the _what_. A reader should never need this directory to do their job.
5. When a later decision changes an earlier one, **edit the spec doc to its final
   state** and write the new record. Do not build a supersession chain — that is
   what made the last corpus unreadable.

## Numbers from before the reset

The deleted corpus held 74 records, and numbering restarted at 0001 after it.
A citation written before 2026-09-09 can therefore name a deleted record, even
when a record with that number exists here today.

The deleted records remain in git history if an old rationale is ever needed.
