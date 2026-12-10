# Improvements

What the Activity redesign left out on purpose, and why. Each item is a decision to take later, not an oversight.

## Not built from the mockups

- **The histogram collapsing into a sticky strip on scroll.** It needs its own design for how the strip and the filter bar share the top of the pane.
- **List B and List C (stories, and by actor), Timeline B and Timeline C.** The pane ships one list and one timeline so they can be judged on real use before a second shape is added.
- **A press-to-filter menu on a row's actor and place.** The detail sheet has it; a row keeps one press for opening the event.
- **The History tab.** It is the panel's own audit log and out of scope here.

## Needs a plan first

- **An "everything from this IP" pivot.** An address identifies a person's network, so it touches the security surface and needs its own plan and decision record. The scope exists in the read plan and no surface opens it.
- **Summary charts.** Top actors is already the Actor facet. A failure-spike chart needs a baseline the read does not have.
- **A cap on events held in memory across _Read 3 more pages_.** It needs a decided number and a decided behaviour at the cap.
- **A "forget this org's saved views" control.** The store can drop one org's views (`clearOrigin`); no control calls it.

## Histogram

- **Hover on a bucket highlighting its rows.** Pointing at a row marks its bucket; the other direction is not built.

## Code and data

- **Virtualising the list.** Rows are revealed fifty entries at a time, and nothing is windowed.
- **Validating `published` in the schema.** Items parse `published` where they use it; the schema should reject a bad one once.
- **A shared removable-chip primitive.** The filter chip is hand-built in `ActivityFilterChips`; a primitive would carry the tone, the 24px remove target and the spacing once.
- **Merging the duplicated URL builders in `activityOperations.ts`** (`queryUrl` and `firstPageUrl`).

## Needs a live org to verify

The open data questions in `docs/audits/log-data-shapes.md` (section 10): Okta's full `outcome.result` values and which event types emit `DENY`, what `rootSessionId` ties together, the `privilegeGranted` format, who is actor and who is target in an admin's password reset, whether the filter accepts a country, and the `group.rule.*` types. Each is settled by one read of a test org, so each waits for one.
