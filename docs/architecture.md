# Architecture

Chrome MV3 (Manifest Version 3, Chrome's current extension rules) side-panel extension.
React 19, TypeScript 5.9 and Tailwind v4, bundled by Vite and `@crxjs/vite-plugin` from
`manifest.json`.

Unfamiliar word? See the [glossary](./README.md#glossary).

## The four contexts

| Context                     | Entry                     | Responsibility                                                                                            |
| --------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------- |
| Side panel (UI)             | `src/sidepanel/`          | React app: tabs, components, hooks, contexts                                                              |
| Background (service worker) | `src/background/index.ts` | Context menus, alarms, notifications, and the global `ApiScheduler`; Chrome starts and stops it as needed |
| Content script              | `src/content/index.ts`    | Injected on Okta pages; the only place with the authenticated session; does the actual `fetch`            |
| Shared                      | `src/shared/`             | Cross-context logic: types, cache, rule engine, scheduler, storage, utils                                 |

## Message-passing pipeline

```
Side panel (useOktaApi)  →  Background (ApiScheduler: rate limit, retry, backoff)  →  Content script (fetch, credentials:'include', X-Okta-Xsrftoken)  →  Okta API
```

- **API calls happen only in the content script**, which holds the live session cookies and
  the XSRF (request-forgery) token. `getXsrfToken` in `apiRequest.ts` scrapes the token from the DOM at fetch
  time and nothing persists it. The rest of the posture is in [security.md](./security.md).
- **The content script is a router.** `src/content/index.ts` dispatches to handler modules
  (`apiRequest.ts`, `samlRequest.ts`, `groupHandlers.ts`, `userHandlers.ts`,
  `pageContext.ts`, `indicator.ts`). The only Okta API `fetch(` is in `apiRequest.ts`; the one
  other, in `samlRequest.ts`, loads an app's sign-on page and returns only its `SAMLResponse`.
- **All Okta API traffic goes through the scheduler.** `makeApiRequest` (`useOktaApi/core.ts`)
  routes every call through the background. Do not add side-panel to content-script calls
  that fetch Okta directly. `core.sendMessage` goes straight to the content script, carries no
  Okta API traffic, and its only caller is `extractSamlResponse`. Page context (the current
  group, user or app, and the Okta origin) is read with `chrome.tabs.sendMessage` from
  `useOktaTabContext`.
- **`ApiScheduler`** (`shared/scheduler/apiScheduler.ts`) is the one queue every Okta call
  passes through. Its rules (concurrency, rate-limit buckets (requests grouped by `/api/v1/` plus the path's
  first segment), the plan ledger (each operation's declared request budget), session
  suspension) are in [scheduler.md](./scheduler.md).

## The org snapshot: background-owned inventory

The pipeline above is a request path: the panel asks, the answer arrives, the panel forgets.
Org-wide collections (groups, apps, rules, app-group assignments), together called the org
snapshot, are instead owned by the background and persisted per origin in IndexedDB (the
browser's built-in database), and the panel is a reader:

```
Okta tab settles ─► snapshotScheduler ─► snapshotSync ─► ApiScheduler ('low') ─► content script ─► Okta
                                              │
                                              ▼
                                     orgSnapshotStore (IndexedDB, keyed by origin)
                                              │  snapshotUpdated broadcast (counts only)
      Side panel (useOrgSnapshot) ◄────────────┘  reads rows back from IndexedDB
```

- **The background cannot fetch Okta.** Every request exits through a content script in a
  live Okta tab, so sync is opportunistic, and `chrome.alarms` only re-arms an attempt.
- **Two message surfaces**, both validated like `scheduleApiRequest`: `syncSnapshot` (rejected
  from tabs, the claimed origin checked against the tab's live URL) and the `snapshotUpdated`
  broadcast, which carries counts only. Rows are always re-read from IndexedDB.
- **Scope is the org origin, never the tab id.** Two tabs on one org share an answer; two orgs
  never do.
- **A page is announced only after it is stored.** Each full-walk (a page-by-page read to the end of a list) page's rows and its resume
  cursor (a bookmark for where the walk stopped) land in one IndexedDB transaction (`orgSnapshotStore.writePage`), and
  `snapshotUpdated` fires once that write resolves. A completed walk sweeps rows older than the
  walk's mark.
- **The app-group fan-out (one job split into many parallel requests) waits on its inputs, not the whole pass.** Its shards derive from
  the app inventory, so it starts once the apps walk settles, and waits for groups only when no
  app reports the push feature. Shards run as a rolling pool of four, and each shard's rows and
  its place in `completedShards` commit together.
- **A listing whose cost is per row is walked as id-ranges**
  (`shared/snapshot/rangedWalk.ts`, `CollectionSpec.ranged`), four at a time, because a
  `Link`-header chain (each page names the next in a response header) cannot overlap itself. Coverage never depends on the cuts: a range pages
  until it sees its own last id, the next range's first, or the end, and overlap is harmless
  because rows are keyed by id. Every page is checked against the id ordering, and a breach
  re-walks the listing as one chain. Only the full walk is ranged.
- **Sync modes** (`shared/snapshot/syncMeta.ts`, `nextSyncMode`): a full walk, a delta (only rows changed since the last sync) via
  `search=lastUpdated gt`, a one-request drift check comparing `x-total-count` with the stored
  count, or none. A delta cannot see a deletion, so a drift check is owed every
  `DRIFT_CHECK_INTERVAL_MS` (15 minutes) and the delta runs after it when the counts agree. An
  absent `x-total-count` is unknown, not agreement, and escalates to a full walk exactly as a
  mismatch does. A user-pressed Refresh forces a full walk; the background never does.
- **Each `CollectionSpec` carries a `parseVersion`** (`shared/snapshot/parseVersion.ts`),
  stored per `(origin, collection)` in `SyncMeta`. Bump it when the request or the walk
  changes (a new `expand=`, a changed shard provider or `identify`, a new endpoint, a schema
  that starts narrowing). A mismatch makes the next sync of that collection a full walk, once,
  and the version is written only when the walk completes. Do not bump it for the DB layout
  (`DB_VERSION` stays put) or for a read-side mapper, since schemas pass unknown fields through.
  A lock test fingerprints each spec's wire shape and fails when one changes without a bump.
  Old rows keep serving during the upgrade walk, and an absent field renders as unknown, never
  as zero.
- **The org's group rules have one source.** `loadOrgRules`
  (`hooks/fetchGroupRulesRequest.ts`) answers from the snapshot's `rules` collection when its
  last full walk completed after the session's last rule write, and otherwise runs one walk
  held under `cacheKeys.orgRules(origin)`, which concurrent readers share. Every reader goes
  through it, and `formatSnapshotRules` (`shared/rules/snapshotRules.ts`) is the one formatter.
  A failed read is an error, never an empty list.
- **Every rule write invalidates the org's rules.** `createRuleWriteOperations`
  (`useOktaApi/ruleWrites.ts`) calls `noteRuleWrite` on create, update, delete, activate and
  deactivate, so no caller can forget; a read (`getRawGroupRule`) never invalidates. It drops
  the held entry, distrusts any snapshot walk that started before the write, marks the `rules`
  collection incomplete, and asks the background for an ordinary `syncSnapshot`. It follows the
  write, not the returned result (a `POST` Okta accepted whose response then fails zod (the schema validator) still
  invalidates), and a storage failure is logged and swallowed.
- **`useOrgSnapshot` is not built on `entityCache`**, which is in-memory and panel-owned. The
  two coexist, and `entityCache` still serves per-entity reads.
- **One read per `(origin, collection)`, however many hooks are mounted.** `useOrgSnapshot`
  subscribes to a module-level reader in `sidepanel/cache/snapshotReader.ts`, which owns the one
  `snapshotUpdated` listener and reads on the next animation frame. Never re-read the store from
  a component on a broadcast; subscribe through the hook.

## The API client: `useOktaApi/`

`src/sidepanel/hooks/useOktaApi/` is a factory with one module per concern (`core`,
`groupMembers`, `ruleWrites`, `exportEngine` and others). `core.ts` exposes `makeApiRequest`
(via the background) and `sendMessage` (direct to the content script). This layout is the
reference pattern for decomposing other large areas.

## State

Pure React: hooks plus seven React contexts (not the four extension contexts above; each shares a value with
every component below its provider): `SchedulerContext`, `ProgressContext`,
`NavigationContext`, `OrgEntityIndexContext`, `OktaIntentContext`, `PanelAddressContext`,
`PanelHistoryContext`. There is no Redux, Zustand or React Query. See
[state-management.md](./state-management.md) for when to use a hook, a context or local state.

## The side-panel shell: tab lifetime and sub-navigation

There is no router. `App.tsx` owns the active tab, and navigation happens at two levels:

- **Between tabs (the panel's own, not browser tabs), a tab mounts on first activation and is then hidden, never unmounted.**
  `TabPanel` (rendered by `renderTabPanel`) toggles `.tab-content` and `.tab-content.active`
  plus the `hidden` attribute, and gives each panel its own `Suspense` boundary (React's placeholder while a lazy part loads) so a newly
  activated `React.lazy` chunk cannot blank the tabs beside it. Every tab receives `isActive`
  and must gate on it (do nothing while hidden) anything that reaches Okta, polls, re-probes page context, or listens on
  `window` or `document` ([state-management.md](./state-management.md)).
- **Within a tab, `useViewStack`** gives a tab shell a typed push/pop stack with a breadcrumb
  `trail`, rendered through one always-mounted `PageHeader` that also describes the pushed
  entity (its `descriptor`, plain data with no JSX). The pushed view is a sibling of the hidden-but-mounted list, so list
  state survives the round trip, and the `isActive` gate applies one level down. What a
  consumer owes `pop` is in [state-management.md](./state-management.md).

## Persistence

- **`chrome.storage.local`** holds the selected tab (`sidepanel/App.tsx`), undo history
  (`shared/undoManager.ts`), the working set (pinned and recently viewed entities, `shared/storage/workingSetStore.ts`), saved
  collections (`sidepanel/selection/collectionStore.ts`), and the welcome and greeting flags
  (`shared/storage/welcomeStore.ts`, `greetingStore.ts`). **`chrome.storage.session`**, which is memory only, holds
  per-tab UI state (`shared/tabState/`, keys `tab_state_*`), the request log
  (`shared/requestLog.ts`) and one rate-limit memo per org (`background/rateLimitThreshold.ts`). **`chrome.storage.sync`** has
  exactly one write and no reader; decide sync semantics before building on it.
- **IndexedDB (via `idb`)** holds the audit log (`shared/storage/auditStore.ts`), export
  presets (`presetStore.ts`), the per-org profile display config (`profileDisplayStore.ts`) and
  the org snapshot (`shared/snapshot/orgSnapshotStore.ts`). All follow one shape: a lazily
  opened, reused connection, a typed `DBSchema`, and a singleton export whose methods never
  throw at the caller. The snapshot holds group, app and rule metadata only, with no member
  lists.
- Both are plaintext, with no credentials or session material ([security.md](./security.md)).

### The per-org profile display config

How the Profile pane groups, orders and labels attributes is authored by the admin, per org.

- **It lives in IndexedDB, keyed on `oktaOrigin` alone**, never in `chrome.storage.sync`: it
  grows with the tenant's schema and means nothing on another device. A failed read returns
  `null`, meaning no saved config.
- **An unknown stored key degrades to Uncategorized and is never dropped.** The stored config
  is written back verbatim, including placements for attributes absent this session. The
  reconciled config, projected onto the attributes that exist now, is the only one the UI sees
  and is never written back, because the schema read fails routinely and a failed read does not
  mean the attribute is gone.
- **The org's own schema is the inventory.** `GET /api/v1/meta/schemas/user/default`
  (`cacheKeys.userSchema`, `TTL_LONG`) is the only source that knows an attribute exists when
  the person on screen has no value for it. `BASE_PROFILE_ATTRIBUTES` is the fallback when the
  read fails, and one malformed property is dropped with a counts-only warning rather than
  emptying the inventory.

## Reports are export descriptors over the snapshot

An `EntityExport` descriptor (plain data defining one export's fields and filter) may declare `source: { kind: 'snapshot' }`; absent means
`endpoint`, so every endpoint-backed descriptor is unaffected. A snapshot source reads the
mounted collections read-only, with no request, no listener and no top-up.

- **Snapshot rows are still validated with zod**, through the same path the wire uses, because
  a round trip through plaintext IndexedDB makes no Okta response trustworthy.
- **`unavailable` renders no Download control at all**: no empty or partial CSV, just the
  sentence naming the collection that was not read. `reading` waits.
- **A `partial` caveat ships as a CSV column, never a `#` preamble.** The engine force-includes
  the descriptor's completeness column when the resolution is `partial` and marks the filename
  `-partial`. A preamble is not RFC 4180 (the CSV format standard) and is lost when someone sorts or pastes a subset.

## Type safety

`tsconfig` is `strict`. Validate Okta responses at the content-script boundary with zod, and do
not cast JSON to `any`. Shared types live in `src/shared/types.ts` and per-domain `types.ts`
files.
