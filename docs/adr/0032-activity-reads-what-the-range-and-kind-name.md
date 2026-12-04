# 0032 — An Activity pane reads what its range and kind name, up to 3 pages

Status: Accepted — 2026-12-04

Supersedes point 4 of [0031](0031-activity-reads-less-and-joins-the-org.md)
("Everything past the opening page is a press with its cost stated") for a
pane's **main read**. Secondary picture reads stay presses.

## Context

A pane opened on one page of 1,000 events, whatever its range said. The plots
draw the whole range on their axis, so on any busy entity the older part of a
"Last 30 days" picture was a hatched _Not read_ band until the admin pressed
_Show older events_ (1 page) or _Read the rest of the window_ (up to 10). The
control said one thing and the picture showed another. The kind pills made it
worse: a kind was picked out of that one page in the panel, so choosing
_Memberships_ on a group whose page was all sign-ins drew an almost empty
picture of a range full of membership changes.

The owner's ask: the graph shows every event in the range and kind the controls
name.

## Decision

1. **The opening read walks the range.** When a pane is first on screen
   (`useOwedLoad`, gated on `isActive`), it reads page after page until the
   range is read to its start or 3 pages (3,000 events) are read. It is one walk,
   `readActivity`, declared with `coreApi.withPlan` under _Read the System Log_,
   through the scheduler, and stoppable from the activity bar. Each page is drawn
   as it lands; the count line says which page of how many.
2. **Past the cap, one press.** _Read 3 more pages_, its cost stated, goes on
   from the cursor where the last walk stopped. It replaces both _Show older
   events_ and _Read the rest of the window_. The unread span stays hatched and
   totals stay withheld until the range is read to its start.
3. **A stop is a stop.** The scheduler marks a request rejected by a stopped plan
   (`RequestFailure.cancelled`, read with `wasCancelled`), so a walk stopped
   from the activity bar ends `cancelled`, keeps what it read, and says it was
   stopped, never that a page failed.
4. **The kind is part of the read.** A chosen kind is sent to Okta as its event
   types (`kindClause`, a superset of the kind built from the sentence tables;
   the panel then applies the exact kind). Choosing one reads again, and the
   control says so. If Okta refuses the clause (HTTP 400) the refusal ladder
   ends on a read without it, and the kind is picked out of what was read, with
   the state saying so (`CategoryRead.at = 'panel'`). _Other_ has no clause and
   is always picked in the panel. Who acted, _Failed only_ and the brushed
   window stay in the panel: they narrow what was read and never read again.
5. **Off screen pauses.** A walk checks between pages that its pane is still on
   screen and current; if not, it ends `paused` and the pages it still owes are
   read when the pane is back.
6. **A picture's opening settles once.** While the opening walk is landing
   pages, the picture's opening selection follows each page until the reader
   selects something; a reader's selection is never moved by a page.

## Consequences

- Opening a pane can cost up to 3 requests instead of 1. On a quiet entity it is
  still 1: the walk ends when the range is read.
- A category read can be cheaper than an every-kind read of the same range,
  because Okta returns only that kind.
- Kind pill counts are shown only for a read of every kind, read to its start; a
  category read names one kind and has nothing to count against.
- About's rewind needs both membership and app changes; under a category that
  leaves one out, that list is withheld with the reason (`not-in-category`).
- Rejected: reading the whole range uncapped. A 90-day range on a busy org is
  tens of pages; the cap keeps the opening cost stated and bounded.
- Rejected: keeping the kind client-side. It can never show a range's events of
  one kind without reading every kind first.
