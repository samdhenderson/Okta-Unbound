# Logs and Activity audit

_This audit describes the Activity code before the redesign. Several files it cites (ActivityTimeline, ActivityControls, ActivityCountLine, ActivityEventFacts, activityFilters, activityBuckets and useActivityPaneFilters) no longer exist, and line numbers into files that do may have moved. [activity.md](../activity.md) describes the code now._

I audited the System Log Activity panes (User, Group and App rungs, the pivot investigations, the org sign-in report and the five pictures); the panel's own History tab is out of scope. I read the code in `src/sidepanel/activity` and `src/sidepanel/components/entityActivity` against `docs/activity.md` and `docs/claims.md`, ran knip, and ran no tests; every citation below was reopened in the tree.

## The five known problems

### 1. Filtering and search

Verdict: confirmed. The panel can narrow a read by kind, three actor groups, one outcome and a time brush, and nothing else.

- `ActivityFilterState` has no text field (activityFilters, since deleted), and `applyFilters` tests exactly kind, actor group, outcome and brush (the same file).
- "Failed only" compares `item.outcome !== 'FAILURE'` (activityFilters). Eight sites treat DENY as refused (for example `src/sidepanel/activity/digest/trouble.ts:67` and `src/sidepanel/components/entityActivity/appUse/appUseLanes.ts:21`); ten compare FAILURE only (for example activityBuckets (since deleted) and `src/sidepanel/components/entityActivity/ActivityEntryRow.tsx:97,135`). The picture and the list disagree about the same event.
- The pill and chip say "Failed only" and "Outcome: Failed" (ActivityControls, since deleted), which the data does not back once DENY is involved.
- The URL builders send no `q` (`src/sidepanel/hooks/useOktaApi/activityOperations.ts:136-159`), and no panel-side substring search exists over the events already read.
- Filter state is `useState` only (useActivityPaneFilters, since deleted, `src/sidepanel/components/entityActivity/useEntityActivityPane.ts:59-60`), so closing the side panel resets range, kind and filters.

Consequence: an admin holding up to 3,000 events cannot find "that person", "that app" or an IP. A refused sign-in vanishes under "Failed only". The only route to one actor is a pivot, and each pivot is a new read.

### 2. Event labels

Verdict: confirmed. 36 event types have a sentence; every other type falls back to Okta's `displayMessage`.

- `EXACT` holds 36 keys (`src/sidepanel/activity/activitySentences.ts:119`), 14 of them built by the `lifecycle()` helper. The fallback is `[event.displayMessage || event.eventType]` with `raw: true` (`activitySentences.ts:337-340`).
- Types with no template include `group.rule.*`, `policy.*`, `user.account.privilege.grant` (which `src/sidepanel/activity/digest/changes.ts:127` already treats as attention-worthy) and `user.mfa.okta_verify.deny_push`.
- A raw row prints the type twice: the bold sentence and the mono line beneath it (`ActivityEntryRow.tsx:254`). That mono line is `text-neutral-500`, `#8d8d8d` (`src/sidepanel/tailwind.css:82`), 3.3:1 on white, under the 4.5:1 floor, and it has no wrapping rule, so a 48-character type can push the time and chevron out.
- A fold's headline falls back to the newest member's sentence plus ", and N more of the same kind" (`src/sidepanel/activity/activityItems.ts:248`). "Kind" is the filter word, and the real rule is same type, actor, outcome and reason.
- The expanded facts drop validated fields: risk, behaviors, threat suspected, ISP, proxy, device, severity and the full timestamp are in the schema (`src/shared/schemas/okta.ts:1215-1350`) but not on screen. IP is plain text although an `ip` scope already exists (`src/sidepanel/activity/activityScope.ts`).

Consequence: on the rows an admin most needs to read, they get Okta's own wording in the subject's voice, a low-contrast identifier, and none of Okta's risk verdicts without copying the JSON elsewhere.

### 3. Grouping

Verdict: confirmed, and the code contradicts its own doc.

- The list folds only the visible slice: `groupByDay(toChangeEntries(filtered.slice(0, visible)))` (`src/sidepanel/components/entityActivity/EntityActivityPane.tsx:120-123`). `docs/activity.md` (line 111) and the `changes.ts` header say folds span everything read.
- `visible` counts events, not rows (`ACTIVITY_REVEAL_STEP = 50` in useActivityPaneFilters), so "Show 50 more" can add 3 rows or 50.
- A fold's failures are a badge counting `FAILURE` only (`ActivityEntryRow.tsx:135`); the headline can describe a success while members failed. The preview is the 5 newest members (`ActivityEntryRow.tsx:67`), and "Show N more" mounts every remaining member at once (`ActivityEntryRow.tsx:202`).
- Fold members cannot be opened: each is a sentence and a time, with no facts and no pivot.
- `StopReadout` folds its own subset again, unmemoized (`src/sidepanel/components/entityActivity/StopReadout.tsx:111`), so a fold there can differ from the list's.

Consequence: the count the admin noted ("3 events") is wrong one press later, a failure at member 20 is invisible until they expand, and they cannot open any failed member.

### 4. Layout and density

Verdict: confirmed. The first event row sits below a stack of 20 lines in the worst case on a 480px panel.

- Every picture stacks title, peek line, jumps, slider, legend, readout and footnote above the list, and the picture cannot collapse.
- Above the list sit up to four always-on text lines (count, picked-out note, scope note, retention) plus the filter panel's cost sentence and per-picture footnotes. Section "Also found" gives the worst case.
- The day heading is not sticky (`src/sidepanel/components/entityActivity/ActivityDayList.tsx:53`), rows show `HH:MM` only, and a fold's time span carries no date, so it misreads across midnight.
- A pivot always opens at 90 days (`src/sidepanel/components/entityActivity/ActivityQueryView.tsx:83`), even from a 24-hour pane, so a request holding five events reads 3 pages first.

Consequence: scanning is slow, and the answer to "what failed today for this person" costs a long scroll or many presses.

### 5. The Timeline

Verdict: confirmed. `ActivityTimeline` (331 lines) renders only on pivot views; User, Group and App panes use `ActivityInstrument` instead.

- Two date labels and no ticks, in two different formatters (ActivityTimeline, since deleted). `instrumentTicks` and `axisLabels` already solve this in `src/sidepanel/activity/instrument.ts`.
- One global scale with 16px lanes (ActivityTimeline): one 300-event bucket flattens the rest to 2px. The bucket size is never stated, and the only number is "Tallest bar".
- No hover or click readout. A reader cannot learn a bucket's count, its failures or its time of day from the plot; the table that does is screen-reader only.
- The group has `role="group"` with a key handler, a static label, and silent arrow keys (ActivityTimeline); the instrument uses `role="slider"` with `aria-valuetext`. Pointer handling uses `touch-none` (line 142), blocking page scroll, and `setPointerCapture` is unguarded.
- The "Not read" label has no minimum width, so it can overlap lane labels.

Consequence: the admin gets a shape with no units, no way to inspect it, and a different interaction model from every other Activity picture.

## Also found

**Performance on large result sets.**

- `toActivityItems` re-derives every event whenever `raw` changes (`src/sidepanel/components/entityActivity/useEntityActivity.ts:292-310`), including every landed page, so an opening read of 3 pages derives 1,000 + 2,000 + 3,000 = 6,000 events to show 3,000.
- `recordedRequestIds` builds a new `Set` on every write (`src/sidepanel/activity/recordedRequestIds.ts:26-33`) and is a dependency of that memo, so any Unbound write anywhere re-derives every mounted pane.
- Each page appends by copying the array (`useEntityActivity.ts:217-220`); `readMore` has no ceiling (`useEntityActivity.ts:276-283`).
- `EntityActivityPane` holds `hovered` state (`EntityActivityPane.tsx:112`), and `useActivityFocusValue` returns a fresh object each render, so row hover re-renders every visible row; `ActivityEntryRow` is not memoized.
- `ActivityInstrument` rebuilds the screen-reader table on every scrub frame (`src/sidepanel/components/entityActivity/ActivityInstrument.tsx:291-294`): one `<tr>` per mark.
- No list virtualization; 3,000 revealed rows is a very large DOM. Collapsed folds keep 5 member rows mounted.

**Accessibility.**

- Per-day `<section aria-labelledby>` makes up to 90 landmarks (`ActivityDayList.tsx:53`).
- The pivot level focus target has no name (`src/sidepanel/components/entityActivity/ActivityPivotStack.tsx:93`).
- "Show N more" appends above the button and announces nothing.
- The chip evidence is a `title` only. The instrument key hint is sr-only. The count line is a live region that updates on every page and filter change.
- Chip clear and chevron targets are under 44px.

**Inconsistent labels and vocabulary.**

- One failure, six names: Failure, Failed, Did not succeed, Did not complete, Okta did not complete it, Failed or refused (`src/sidepanel/components/entityActivity/signIns/SignInsPicture.tsx:68`). Refused, Denied and Deny are three more.
- "Okta & rules" (filter) against "Group rule" (chip) against "Moved by imports, automation and Okta" (lane).
- "Everything by X" over-promises for a read capped at 3 pages. "Attributed as", "Client" and "Held then" are internal vocabulary.
- Five wordings for "the read failed"; twelve for "not logged".
- Empty title "No events of kind X since" (`EntityActivityPane.tsx:264`) against `emptyTitle(since)`. The failed state says "The System Log could not be read" with no reason code, and `entityActivity/` never imports `ReadFailureAlert`.

**Over-explaining copy.**

- Worst case (User, Sign-ins, truncated read, filter panel open, two place alerts): 20 stacked lines before the first event. Order: kind sentence, two alert banners plus an overflow line, the picture title, legend, a "Managed devices" paragraph, a footnote, the count line (ActivityCountLine, since deleted), the picked-out note, the scope note (`src/sidepanel/components/users/UserActivityPane.tsx:114`) and the retention line.
- Target: 10 stacked lines, of which 7 are prose, with the always-on retention sentence, both scope-note sentences, the first footnote sentence and "Older events were not read" gone. Reach stays in the count line's date and the hatched "Not read" region, which satisfy `docs/claims.md`.
- The read-cost sentence repeats in full: `READ_COST` at ActivityControls and ActivityEventFacts (both since deleted) and `ActivityQueryView.tsx`; `READ_MORE_COST` through `ReadMorePress` mounted from `ActivityListFooter.tsx:52`, ActivityTimeline, `StopReadout.tsx:156` and `src/sidepanel/components/entityActivity/about/AboutMoment.tsx:72`. A short token such as "up to 3 requests" beside each press, with the long form in a tooltip, keeps the required cost statement.
- `RETENTION_LINE` is stated in the count line, the empty state (`EntityActivityPane.tsx:267`) and the exact-window form, which hard-codes 90.

**Dead or duplicated code.**

- `lastFailedSignInQuery` (`src/sidepanel/activity/activityReadPlan.ts:343`) has no production caller; only `activityReadPlan.test.ts` uses it, so knip cannot see it and the tests give false coverage.
- `queryUrl` and `firstPageUrl` (`activityOperations.ts:136-159`) are one template with a different limit.
- The refused predicate is written 18 times (see problem 1). `published` is `z.string()` (`src/shared/schemas/okta.ts:1256`) and about twenty call sites run `Date.parse` on it without a guard; one malformed oldest event poisons `readFromOf`.
- useActivityPaneFilters calls `setSeen` during render. The pattern converges, but `seen` and `visible` survive a preset change because only `resetNarrowing` runs (`EntityActivityPane.tsx:150-155`).
- Page append has no de-duplication by `uuid`.

**Test gaps.** No test file exists for `applyFilters`, `dayBrush` and `activeFilterCount`, for `bucketize`, for `src/sidepanel/activity/activityScope.ts` (the id-safety patterns), for `recordedRequestIds.ts`, for `appUseLanes.ts`, or for the three pane hooks (`useActivityPaneFilters`, `useActivityFocusValue`, `useEntityActivityPane`). Nothing checks that each `EXACT` template yields a sentence per viewpoint, or that every event type named in the read plan has a template. `ActivityEventFacts`, `ActivityControls` and `ActivityDayList` have no story.

**The App pane bypasses the shared section.** `src/sidepanel/components/apps/detail/AppDetailView.tsx:98-110` builds the hook and mounts `ActivityPivotStack` and `EntityActivityPane` by hand. It mounts the pane only while the tab is selected (`AppDetailView.tsx:197`), while Group keeps it hidden but mounted (`src/sidepanel/components/groups/detail/groupDetailView/GroupDetailViewBody.tsx:83`), so switching tabs drops an App read and any open investigation. It also omits `currentPivot`, the keyed reset and `hideActor`, and passes its picture as an element. Anything added to `src/sidepanel/components/entityActivity/EntityActivitySection.tsx` never reaches apps, and the compiler will not say so.

## Prioritised improvements

Design decision means a product owner should choose between options. Security surface means something is persisted or an id reaches a filter.

| #   | Improvement                                                                                                                                            | Fixes               | Impact (H/M/L) | Effort (S/M/L) | Risk (H/M/L) | Notes                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- | -------------- | -------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | One shared not-succeeded predicate (FAILURE or DENY) used by filter, badge tone, fold count, buckets and digests; relabel the pill "Failed or refused" | Filtering, grouping | H              | S              | L            | Changes counts, so tests that pin FAILURE-only change. Replaces 18 hand-written comparisons.                                                           |
| 2   | Fold over all of `filtered`, memoize, then reveal by entries, not events                                                                               | Grouping            | H              | S              | M            | `reveal()` and `showInList` index events today (`useActivityFocusValue.ts:124`). Alternative is to fix the doc, but the count bug argues for the code. |
| 3   | Promote failures in fold headlines: "..., and N-1 more (K failed)" or headline the first failure; failed members first in the preview                  | Grouping            | M              | S              | L            | Needs #1.                                                                                                                                              |
| 4   | Wrap and darken the raw event type (`neutral-700`, break-all); print it once                                                                           | Event labels, a11y  | H              | S              | L            | Four sites share the colour.                                                                                                                           |
| 5   | Show the validated risk, behaviors, threat and device facts, plus a "When" fact with seconds and zone                                                  | Event labels        | H              | S              | L            | Values are zod-validated; state, do not interpret.                                                                                                     |
| 6   | Cut always-on prose: retention to the empty state, one short cost token beside each press, delete picture footnotes                                    | Layout, copy        | H              | S              | L            | Keep reach in the count line and hatch. Docs mention several of these strings.                                                                         |
| 7   | Client-side text search over events read, with the count stated as "of the N events read"                                                              | Filtering           | H              | M              | L            | Design decision: which fields. Do not send `q`.                                                                                                        |
| 8   | Facet chips for named actor, target and event type, applied in `applyFilters`                                                                          | Filtering           | H              | M              | L            | Design decision. Counts only once the read is complete.                                                                                                |
| 9   | Derive items incrementally per page and version `recordedRequestIds`                                                                                   | Performance         | H              | M              | M            | Attribution output must stay identical; `useEntityActivity.test.ts` covers it.                                                                         |
| 10  | Memoize `InstrumentTable` and the pane focus value; `React.memo` the row                                                                               | Performance         | H              | S              | L            | Cheap on large reads.                                                                                                                                  |
| 11  | Pivot defaults to the range the reader was in                                                                                                          | Layout              | H              | S              | L            | Design decision: smaller default window versus always 90 days.                                                                                         |
| 12  | Add templates for rules, privilege grant, policy and `deny_push`, plus a test that every event type named in the read plan has a template              | Event labels, tests | M              | M              | L            |                                                                                                                                                        |
| 13  | Retire `ActivityTimeline` in favour of `ActivityInstrument` with bucket lanes                                                                          | Timeline            | H              | L              | M            | Design decision; needs a plan first. Reuses ticks, keys and the readout.                                                                               |
| 14  | Add an `ip` pivot button and an "Open in Okta" link on facts                                                                                           | Event labels        | M              | S              | M            | Touches the security surface (an id reaches a filter); `isSafeIp` exists. Plan first.                                                                  |
| 15  | Route App through `EntityActivitySection`                                                                                                              | App bypass          | M              | M              | M            | Keeps the read alive across tabs.                                                                                                                      |
| 16  | One vocabulary: Failed, Refused, Rule, Okta, `X's events`, `Same ...` fold labels                                                                      | Labels              | M              | S              | L            | Design decision on `Check-ins` versus the claims.md "Check" verbs.                                                                                     |
| 17  | Open fold members as single rows, with a request pivot on the fold                                                                                     | Grouping            | H              | M              | M            | Nesting changes focus order; one level only.                                                                                                           |
| 18  | Soft cap on events held, and de-duplicate pages by `uuid`                                                                                              | Performance         | M              | S              | L            | State the cap on screen.                                                                                                                               |
| 19  | Validate `published` in the schema or add one epoch `at` field per item                                                                                | Dead/duplicate code | M              | M              | M            | Check how `parseOktaList` treats a failing element.                                                                                                    |
| 20  | Accessibility batch: day headings without landmarks, named pivot focus target, announce "Show N more", sticky day heading                              | Accessibility       | M              | S              | L            | One PR.                                                                                                                                                |
| 21  | Delete `lastFailedSignInQuery` and its two tests; merge `queryUrl` and `firstPageUrl`                                                                  | Dead code           | L              | S              | L            | The subject is deleted, so removing its tests is allowed.                                                                                              |
| 22  | Persist range and kind per entity type in `chrome.storage.session`                                                                                     | Filtering           | L              | S              | L            | Design decision; touches the security surface (anything persisted). Key lives in `src/sidepanel/cache/keys.ts`.                                        |

Test additions for `applyFilters`, `bucketize`, `activityScope.ts` and `recordedRequestIds.ts` ride with rows 1, 7, 9 and 14.

## Out of scope or deferred

- Virtualized list rendering: only worth it once rows 2, 9 and 10 land and 3,000-row lists are still slow.
- Zoom and pan on the instrument: a new gesture and a variable lane height shared by four call sites.
- Unmounting hidden pivot levels beyond the top one: needs a read-again decision.
- A fully rewritten Home task row set for Activity: wait for the vocabulary pass.
- Updating `docs/activity.md` and `docs/claims.md`: follows whichever rows ship; the fold sentence is stale today if row 2 is skipped.
