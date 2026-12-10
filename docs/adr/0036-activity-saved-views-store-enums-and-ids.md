# 0036: Saved Activity views store enums, ranges and ids, never names or what was searched

Status: Accepted, 2026-12-09

## Context

The Activity panes now filter by kind, outcome, actor class, actor, target and event type,
and an admin who has built a useful filter should not have to build it again. So a view
needs to survive a panel close, which means it goes to disk.

`docs/security.md` section 7 holds a firm line on what reaches `chrome.storage`: it is
plaintext with no TTL, so every store is bounded and keeps the least that works. It also
says Activity events are memory only. They carry IP addresses, approximate locations and
user agents, and nothing in them is written down.

A saved view sits close to that line. The mockup for this redesign saves the full filter
state, which includes the search box, source IPs and countries. Those are the very fields
that make an event sensitive. The decision is what a view may hold.

## Decision

**A saved view stores enums, a range preset, and ids and codes that pass a pattern. It
stores nothing the admin typed and nothing an event said.**

What is stored, per view: a local id, the surface it belongs to, the range preset (`24h`,
`7d`, `30d` or `90d`), a creation time, and a filter set made of:

- the lens, if one is on;
- kinds, outcome classes and actor classes (fixed enums);
- actor ids and target ids for users, groups and apps, each passing `isSafeEntityId`;
- event type codes, each passing `isSafeEventType`.

Each facet keeps an include side and an exclude side, sorted and unique.

What is not stored, and cannot be: the search text, source IPs, countries, the time window
(the brush, a clicked bar or "Only this day"), display names of any entity, and any event
or part of one. The mockup stores IPs and countries. This store does not, because an IP is
the one field in an event that identifies a person's network and place.

A view's name is not stored either. It is built when the view is drawn, from its chips and
its range, such as `Marcus Lee · Refused · 7 days`. A name comes from events already read
on that page. When none was read, the id shows in mono. A view therefore never holds a
name that could go stale or leak, and a rename of a user in Okta is picked up for free.

**Last used, without ids.** Each surface keeps one last-used record: the range, the lens
and the kind, outcome and actor-class facets. It holds no ids, because an id on one page
names that page's entity and would be meaningless or wrong on the next. It expires after 30
days.

**Caps.** 20 saved views per org. 25 values per facet side. 20 orgs per file, and 6
last-used records per org, one per surface. Origins longer than 200 characters are
not kept. The writer enforces every cap and `normalizeFile` applies each of them again on
read, so no caller and no hand-edited file can get past them. A save that would break a
cap, fails a pattern, or duplicates an existing view (same id, or same surface, range and
filters) is refused whole with a reason code. So is a write under a 21st org (`origin-limit`)
or an origin over 200 characters (`invalid`): nothing is written that the next read would
drop. It is never trimmed, because a view that quietly lost three actors would mean
something else. For the same reason, on read a view or last-used record with a facet side
over 25 values is dropped whole, never narrowed to a broader one. Writes run one at a time,
so two that overlap both land.

**Shape.** One key, `okta_unbound_activity_views`, holding
`{ version: 1, origins: { [origin]: { saved, lastUsed } } }`, laid out like
`workingSetStore` and `collectionStore`. `select(file, origin)` is the only way to read an
org's views, so one org never sees another's. A wrong version, a wrong type or a missing
envelope reads as empty. Inside a good file a view with a bad id, surface, range or time is
dropped, and a facet value that fails its pattern or enum is dropped from its view. Keys such as `__proto__` are never copied onto an object, and nothing is read
through the prototype chain.

**Why `chrome.storage.local`.** The views are small and per device. They must survive the
panel closing and the browser restarting, and they must be readable from the side panel
alone. `chrome.storage.session` forgets them, and `chrome.storage.sync` would send them to
other machines and to Google's servers for no reason this feature has. IndexedDB buys
nothing at 20 small rows. `collectionStore` and `workingSetStore` already use the same
area with the same envelope, so the posture and the tests are shared.

**Where the key lives.** In the store module, not in `src/sidepanel/cache/keys.ts`. The
house rule is about cache keys, and that file holds `entityCache` keys only. This is a
storage key, and `workingSetStore` and `collectionStore` both declare theirs in place. Nothing
here enters `entityCache`.

## Consequences

- **Ids are PII-adjacent.** An Okta user id is not a name, but it points at one person, and
  a view that excludes one actor's sign-ins says something about that person. This is the
  same exposure a pinned entity or a saved collection has, within the same plaintext
  posture. It is registered in `docs/security.md` section 7 and argued by the bounds: at
  most 20 views of 25 ids per side, which is a few thousand ids at the absolute worst, and
  in practice a handful.
- **No TTL on a saved view.** Saving is a deliberate act, and only the admin should undo
  it, as with a pin. The caps are the bound. Last-used records are by-products, so they
  expire.
- **`clearOrigin`** drops everything held for one org, for a future "forget this org"
  action.
- **A view cannot reproduce a search.** An admin who filters by `203.0.113.7` or by
  `France` gets the same view back without that filter, and the view's chips show what
  came back. That is the price of keeping IPs and countries off disk. The window is left
  out for the same reason: it is a moment, not a preference.
- **Saved target ids can outlive their entities.** A deleted group leaves an id that matches
  nothing. It shows in mono and filters to no events, which is true. Removing the view is
  the admin's call.
- **Widening later is a decision, not a drift.** Adding a field to `StoredFilters` means
  adding it to the cleaner, to the ADR and to the security text in the same change. A name,
  a search term, an IP or a country does not get added.
