# 0024 — One entity grammar across the five entity tabs

Status: Accepted — 2026-11-25

## Context

Users, Groups, Apps, Rules and Policies each grew their own answer to the same
twelve actions. A row click opened a detail rung in three tabs and expanded the
row in place in two; a Groups row had both, under a chevron that used the glyph
every other tab uses for "go". Groups compared in a modal and users on a pushed
rung. One rule state was printed four ways (`INACTIVE`, `Inactive`, `Paused`,
the filter's `Active Only` opposite), the same group type three ways (`OKTA`,
`Okta`, `OKTA GROUP`), and the two qualification checks had three names that
followed no rule (_Check rule_, _Evaluate user_, _Check membership_). Entity CSVs
were written by five paths, three of which re-implemented escaping, absent cells
and the scheduler path the Export engine already owns.

Each local choice was defensible. Together they made an admin relearn the panel
on every tab, and one of the five export paths, `GroupExportModal`, let three
defects through: a hand-rolled `Promise.all` instead of `coreApi.runOperation`,
rule attribution exported as `No`/`0` before it had run, and an error message
written into a CSV cell.

## Decision

**One list template.** A row has one action: clicking it opens the entity. No
row expands in place; whatever a peek showed for free is a header fact on the
rung it opens. The checkbox ticks. Search, filter, sort and select are the same
furniture on every list, and a filter chip says the same words as the pill that
set it, from one label map.

**One detail template.** `PageHeader` facts from a pure per-entity builder, the
sticky `<Entity>ActionBar`, then the body. The strip's slots are fixed: the
reversible acting verb (if any), then read-only verbs (Compare, the check), then
**More** (scoped exports, then verbs with no symmetric undo). A check's answer is
a `DetailSection` under the strip (ADR-0010).

**One vocabulary for checks: _Check_ plus the counterpart you pick.** _Check rule_
and _Check group_ on the user rung, _Check user_ on the rule, group and app rungs.
The label names what the picker asks for; the `title` says what is answered and
what it costs.

The owner asked whether **_Check assignment_** should name the app rung's check,
since it is the word Okta admins use for app access. We keep _Check user_. The
grammar's value is that the label predicts the picker on every rung, and
_assignment_ names a relation, which is the inconsistency this record removes.
It would also undersell the answer: the check reports reach through any group
or a direct assignment, while _assignment_ in Okta's console names one record.
The admin's word goes where it explains rather than where it navigates, in the
button's `title` and the answer's prose.

**One vocabulary for rule state:** _Active_, _Inactive_, _Broken_ — on the row
badge, the header fact, the filter pill and in prose. _Inactive_ is Okta's own
word, pairs with the _Deactivate rule_ verb, and matches the `rule-inactive`
reason code. _Paused_ and the all-caps row badge go.

**One export path.** An entity export always opens the Export tab, pre-scoped
(the filtered list by id, the ticked set, or a rung's scope). Only a table the
panel computed and the engine cannot fetch again (a run report, a group
comparison) downloads in place, labelled _Download CSV_.

**Group compare is a pushed rung**, 2–5 groups, entered from a 2–5 tick or from
the group rung's picker. Back returns to the list with the ticks intact.

**Policies deepen.** A policy row opens a policy rung whose header states the
policy and whose body is its rules, because one policy serves many apps;
dissolving the tab into the Apps rung would repeat each policy under every app
it governs.

## Consequences

- The list rows lose a control and gain nothing: the open target is the row.
  The selection mode that ticks on tap composes with this, because it changes
  what a tap means while the mode is on rather than adding a second target.
- Copy may change freely afterwards. No gate reads any of these words; status
  and check kind travel as `GroupRuleStatus` and the qualification unions
  (`docs/claims.md`).
- Exporting the filtered groups list costs one click more than the in-place CSV
  did. That click buys a column picker, a preview and the one escape path.
- The rules live in `docs/list-controls.md` (rows, chips), `docs/action-bars.md`
  (strip slots, check naming, the two export kinds), `docs/page-shell.md` (the
  detail template), `docs/claims.md` (the word tables) and `docs/product.md`
  (the tab map).
