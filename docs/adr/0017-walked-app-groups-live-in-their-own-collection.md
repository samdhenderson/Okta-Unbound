# 0017 — A walked app-group result is stored in its own collection, outside the sweep

Status: Proposed — 2026-10-06

## Context

The user page's Apps pane names the group that granted each app. Okta's embed
names it for most rows. For the rest, `resolveGrantingGroups`
(`src/sidepanel/hooks/useUserApps.ts`) reads app→group assignments out of the org
snapshot first (`readAppGroupsFromSnapshot` in
`src/sidepanel/cache/appGroupSnapshot.ts`), then walks `/api/v1/apps/{id}/groups`
for every app the snapshot has no rows for. The snapshot's `appGroups` collection
covers `GROUP_PUSH` apps only (`pushEnabledAppShards` in
`src/shared/snapshot/snapshotSync.ts`), so every other app walks.

A walked list lands only in `entityCache` under `cacheKeys.appGroups(appId)` at
`TTL_LONG` (`src/sidepanel/cache/keys.ts`). Closing the panel discards it, and the
next visit to the same user's Apps pane spends one request per unresolved app
against the `/api/v1/apps` bucket, the bucket the original report exhausted.

The obvious fix, writing the walked rows into `appGroups`, does not hold.
`runShardedWalk` stamps every row it writes with the walk's mark and ends with
`orgSnapshotStore.sweepStale(collection, origin, mark)`, which deletes every row
older than the mark. A row the panel wrote for an app outside the walk's shard
list is never re-marked, so the next `appGroups` walk deletes it. Widening the
shard list to every app turns a fan-out over push-enabled apps into one over the
whole inventory, a far larger bill than the one it saves.

Sam chose the direction on 2026-10-05: a **separate collection**. This record
works out the mechanism and shows the sweep interaction instead of arguing it.

## Decision

**Walked app-group lists are stored in a new snapshot collection,
`walkedAppGroups`, that no sweep ever visits, and that expires by age.**

1. **Own collection, own store.** `SnapshotCollection` gains `'walkedAppGroups'`
   and `SNAPSHOT_COLLECTIONS` lists it. `DB_VERSION` in
   `src/shared/snapshot/orgSnapshotStore.ts` moves from 1 to 2: the store's
   `upgrade` callback already creates every listed collection that does not
   exist, so a version bump is the whole migration. This is a layout change, so it
   is the one legitimate reason to move `DB_VERSION`; `docs/architecture.md`'s
   rule against moving it covers `parseVersion` only.
2. **The sweep cannot reach it.** `sweepStale` takes a collection name, and
   `runShardedWalk` calls it with its own spec's collection. No walk has
   `walkedAppGroups` as its spec, so no walk marks it and none sweeps it. The
   interaction `D-084` asked to be shown is structural, not a flag: there is no
   sweep over this collection to exempt a row from. `appGroups` keeps its
   guarantee that it mirrors the org's push inventory, because nothing foreign is
   in it.
3. **One row per app, holding the whole list.** The row id is the app id. The
   entity is `{ groupIds: string[] }`, validated with zod on read-back, as
   `docs/security.md` requires of every stored row. One row per app, not one per
   `appId::groupId` like `appGroups`, because the answer must be able to say
   **Okta reported no groups**. A per-group row cannot represent an empty list,
   and a missing row must keep meaning "nobody asked". Present with `[]` is an
   answer. Absent is unknown, and the app walks.
4. **Only a complete walk writes.** `getAppGroupAssignments`
   (`src/sidepanel/hooks/useOktaApi/appOperations.ts`) returns `null` when any page
   failed. A `null` writes nothing, so a partial list is never stored as the whole
   assignment set.
5. **The panel writes, the leg that paid writes.** The leg inside
   `resolveGrantingGroups`'s `runOperation` calls `orgSnapshotStore.upsertMany`
   with `now` as it finishes each app, so a cancelled run keeps what it already
   paid for. This is not the first panel write to the snapshot: `noteRuleWrite`
   (`src/sidepanel/hooks/fetchGroupRulesRequest.ts`) and `useOrgSnapshot`
   (`src/sidepanel/cache/useOrgSnapshot.ts`) both call `patchMeta`. The rows
   carry no sync meta. Completeness is a property of each row, so there is no
   `SyncMeta` record to mislead a reader into reading the collection as a whole.
6. **Read order.** `resolveGrantingGroups` asks `appGroups` first. It is
   authoritative for push apps and is refreshed by the background. Apps it has no
   row for are then looked up in `walkedAppGroups`. Only apps in neither collection
   walk. An app that later becomes `GROUP_PUSH` is answered by `appGroups`, so the
   older walked row is never consulted. A new `readWalkedAppGroups` beside
   `readAppGroupsFromSnapshot` does the second read, and `entityCache`'s
   `getOrFetch` stays in the leg as the in-session layer.
7. **Retention is age, enforced twice.** A row older than
   `WALKED_APP_GROUPS_TTL_MS` is ignored on read and deleted by
   `sweepStale(collection, origin, now - WALKED_APP_GROUPS_TTL_MS)` run after each
   resolve. The constant is the same 6 hours as `APP_GROUPS_REFRESH_MS`, exported
   from one place, because the snapshot already accepts that age for the same
   question about push apps. A user-pressed Refresh on the Apps pane skips the
   read and walks again, as it does today.
8. **Deletion and org change.** `clearOrigin` iterates `SNAPSHOT_COLLECTIONS`, so
   switching orgs and the demo reset drop these rows with the rest of the origin's
   inventory.

## Consequences

- Reopening a user's Apps pane within 6 hours costs zero requests for apps already
  walked, including after the panel was closed.
- A walked list can be up to 6 hours old where the in-memory entry was at most 30
  minutes old. `appGroups` already serves lists of that age for push apps. The
  fallback only narrows candidates and names a grantor when exactly one shared
  group remains, so a stale list yields an unnamed row, not a wrong named one,
  unless an assignment was swapped for another shared group inside the window.
  The implementation PR states that bound in `docs/architecture.md`.
- A deleted app's row survives until its TTL. The panel only asks about apps
  the user's own app listing (`GET /api/v1/apps?filter=user.id eq …`) just returned, so the row is
  never read for a deleted app, and the TTL bounds the disk.
- `PRIVACY.md` lists "every application-to-group assignment" as snapshot content
  and the retention table says "Indefinitely". The implementation PR adds a row
  for these assignments with a 6-hour expiry, and `docs/security.md` lists the
  collection beside the other four.
- `orgSnapshotStore.test.ts` and `snapshotSync.test.ts` that enumerate the store
  layout change with the new collection. That is a setup change, not an
  assertion rewrite.

## Alternatives considered

- **An exemption in the sweep keyed on how a row was written.** A `source` field
  on the record, and `sweepStale` skipping `source: 'panel'`. It puts the panel's
  rows inside the collection whose whole job is to reflect the org, and a loosely
  written exemption makes deletions invisible there. Rejected: the risk the item
  names is exactly this.
- **Widen the `appGroups` shard list to every app.** Every walk then pays for the
  whole inventory, on a bucket the extension already exhausted. Rejected.
- **A TTL'd entry in `chrome.storage.local`.** It works, and it is a second
  persistence surface, with its own quota and its own clear path, for data that
  already has a keyed, origin-scoped, plaintext-disclosed home. Rejected.
- **Have the background walk non-push apps too.** The background has no user, so
  it cannot know which apps matter, and it would walk the whole inventory. Same
  bill as widening the shard list. Rejected.
- **Raise `TTL_LONG` on the in-memory entry.** It does not survive a panel close,
  which is the defect. Rejected.

## Verification

A test in `src/shared/snapshot/snapshotSync.test.ts` writes a `walkedAppGroups`
row through the panel's write path, runs a full `runShardedWalk` for `APP_GROUPS_SPEC`
whose shards exclude that app, and asserts the row is still present and its
`syncedAt` unchanged. Proven non-vacuous by pointing the same write at
`appGroups`, where the test must go red.

Further tests cover: a `[]` list is stored and read back as "Okta reported no
groups"; a `null` walk stores nothing; an expired row is ignored on read and
removed by the post-resolve prune; `clearOrigin` removes the collection; the
database upgrades from version 1 with the existing four collections intact; and
`useUserApps` makes no `getAppGroupAssignments` call for an app with a fresh
stored row. `npm run lint:cited-paths` covers the paths cited here.
