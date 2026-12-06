# State management & component decomposition

Unfamiliar word? See the [glossary](./README.md#glossary).

## Hook vs context vs local state

- **Local `useState`** is for state used by one component and its immediate children.
- **A custom hook** (`src/sidepanel/hooks/`) is the default home for reusable logic, data
  fetching, and any cluster of related state and effects.
- **Context** (`src/sidepanel/contexts/`; React's way to share one value with every component
  below a provider, not the extension's four contexts) is for genuinely global, cross-tree state. There are
  exactly seven: `SchedulerContext`, `ProgressContext`, `NavigationContext` (cross-entity
  jumps), `OrgEntityIndexContext` (the one mount of the org snapshot index; the snapshot is the background's saved copy of the
  org's groups, apps, rules and assignments),
  `OktaIntentContext` (whether the reader is pointing at an action that opens an Okta tab),
  `PanelAddressContext` (the active tab's address, for the panel top) and
  `PanelHistoryContext` (the memory-only Back history). `scripts/check-cited-paths.mjs` fails
  when this list and `src/sidepanel/contexts/*Context.tsx` disagree. Add an eighth only when
  distant, unrelated parts of the tree need the state, or when parts of the tree that share
  no parent below the shell must pay a cost once. Home and the launchpad's search are
  siblings, and a copy of `useOrgEntityIndex` each would duplicate IndexedDB (browser database) reads. A context that owns a cost still answers to the visibility rule below:
  `OrgEntityIndexProvider` takes an `enabled` that `App` sets to the union of its readers (Home
  on screen, or the launchpad open).

  Panel-wide state the panel top reads is a **module store (state held in a plain module outside React's tree), not another context**, when the
  reader is a sibling of the tree that writes it: `App` draws `PanelTopChrome` (the panel top) beside every tab,
  so a provider inside `App`'s tree could not be read by `App`'s own body.
  `sidepanel/cache/entityCache`, `hooks/useRefreshSubject` and `sidepanel/selection/selectionStore`
  ([ADR-0005](adr/0005-session-chrome.md)) take this shape.

  `entityCache` also holds a **partial** entry. A long walk (a read that follows Okta's pages to the end of a list) publishes the rows it has read
  through the `FetchFlight` its fetcher receives (`setPartial`), which repaints subscribers page
  by page but is never a hit: `peek` and `getOrFetch` miss on it, `peekEntry` reports
  `complete: false`, and `useEntityQuery` serves nothing until the whole value lands. Only rows
  may render from a partial entry; a count, a verdict or a verb's scope waits for the whole
  value ([claims.md](./claims.md)). A flight invalidated part-way does not store its result,
  so a walk that began before a membership write never paints over the post-write value; its
  callers still receive it, so a reader that needs the current value re-reads
  (`useGroupSource`'s `readCurrentRoster`). Anything that builds a record (an export, a
  comparison) waits for the walk, as `useGroupMembersCache` does.

  A store that must **survive a reload** follows `shared/storage/workingSetStore`: one
  `chrome.storage.local` key holding a `{ version, origins }` envelope (the wrapper object around the stored data), a `normalizeFile()` that
  treats what it reads as untrusted and degrades to empty, pure exported reducers (state-in, state-out functions), and a
  `select(file, origin)` that is the sole read path, so no caller can forget the org scoping. `sidepanel/selection/collectionStore` ([ADR-0006](adr/0006-saved-collections.md))
  copies it, and sits beside the basket (the users, groups and rules you tick as you browse) because a row's `kind` is a `SelectionKind` and
  `src/shared/` must not import `src/sidepanel/`.

A component with more than about 8 `useState`s is a smell (a sign of a design problem): extract a hook.

## Component size and decomposition

**A component file aims for 300 lines, may stretch to 400, and may not pass 500.**
`npm run lint:rules` fails a component over 500 and reports the ones over 400 (`--list` prints
them). The files that were already over 500 are listed in `scripts/rule-exceptions.json`, each
locked at its line count. A locked file may not grow, and a change that touches one is
responsible for splitting it. When a file drops to 500 or under, the check asks for its entry to
be removed.

Decompose tests-first and incrementally, never as a big-bang rewrite:

1. **Pin behavior** with RTL (React Testing Library) tests around the component, mocked at the `useOktaApi` facade (the single object fronting its modules; see
   [testing.md](./testing.md)).
2. **Extract logic into hooks** (data fetching, business logic, derived state), mirroring the
   `useOktaApi/` module split.
3. **Extract helpers** (formatting, pure functions) to `shared/utils`.
4. **Split UI into subcomponents**, one concern each (row, filter panel, header), like
   `components/members/`.
5. **Verify** tests are green after each step, and land one component per PR.

## Patterns to follow

- **One context engine, and a selector over it.** `useGroupContext` is a pure selector (a function that reads from existing state) over the
  panel's single `useOktaPageContext`, with no second probe, listener or state, so two engines
  never disagree about the active tab. `pageType` is meaningful only when
  `connectionStatus === 'connected'`, so a failed probe reports `unknown`, never `admin`.
- **Lift only what a neighbour reads.** `useUserDetailPanes` lifts one thing, which pane is on
  screen, because the action bar and the header both read it. Every filter, pill and disclosure
  inside a pane stays local.
- **A hook serving two differently shaped screens keys on the domain identifier, not the row
  type.** `useProfileEdit` keys `cells: Record<string, AttributeEditCell>` by the bare Okta
  attribute name and holds no module state, so the Users attribute list and Compare's rows
  each instantiate it.
- **A config read differently from how it is stored keeps both copies.**
  `useProfileDisplayConfig` holds the stored config beside a reconciled one; the second renders,
  the first survives a failed load.

## Sub-navigation inside a tab: the view stack

`useViewStack` (`hooks/useViewStack.ts`) is a hook, not a context, because sub-navigation has
one owner and one subtree, and each tab needs its own stack. Instantiate it once per tab shell.

It preserves navigation state only. So that `pop` looks like a real back, a consumer does one
of these, in order of preference:

1. **Keep the list mounted and hide it**, rendering the pushed view as its sibling
   ([page-shell.md](./page-shell.md)). Every `useState` inside the list survives, and so does
   the element focus is restored to.
2. **Lift the state** into a hook owned by the tab shell, piece by piece. It cannot reach
   state owned by a row, which is why option 1 is preferred.

Hiding destroys the scroll box, so `useScrollPreservation(ref, visible)` restores `scrollTop`.

## Scroll across a top-level tab switch is already handled

Do not add scroll handling to a new tab. `TabPanel` (`components/TabPanel.tsx`) runs
`useScrollPreservation` against the single `overflow-y-auto` root div in `App`, so each tab
banks and restores its own offset and a first visit opens at the top. `ScrollableList` is the component that can own a scroll box (the Rules
and Policies list panels, `MemberList`); the Groups and Apps list panels use it with
`scrolls={false}`, so their rows scroll the root. A tab reaching for `window.scrollY` or
`window.scrollTo` is a bug, since the window never scrolls here. Focus handling on push and
pop is in [ux-guidelines.md](./ux-guidelines.md).

## Gating background work on visibility

A panel tab mounts (React builds it once and keeps its state) and is hidden, never unmounted, so its effects stay alive. **Every tab receives `isActive` and must
gate on it (do nothing while hidden) anything that issues an Okta request, polls, re-probes page context, or attaches a
listener to a shared global (`window`, `document`).** A tab that does not spends the
scheduler's budget on a screen nobody is looking at. A new tab or mount effect is not done
until it answers "what does this do while hidden?".

**Gate at the hook or tab that owns the effect, never as a `useEntityQuery` option** such as
`visible` or `revalidateOnShow`. A show-time boolean cannot express work that happens on hide
(`useUserComparison` clears itself when its screen goes off-screen), and the identity worth
latching on is not always the cache key (`useAppsData` latches on `(targetTabId, oktaOrigin)`
but caches on origin alone). `useEntityQuery` call sites pass `enabled` for key-readiness
only and need no gate of their own.

`isActive` arrives at a hook as `enabled?: boolean` (default `true`). There are five shapes, and only the first two trigger loads:

| Pattern                    | Behaviour                                                                                                     | Example                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| **Owed-load latch**        | fires once per real input change; deferred while hidden; never on a bare reshow                               | `useOwedLoad` in `useAppsData`          |
| **Refetch-on-every-show**  | no idempotency (safe repeat) beyond a debounce (a short wait that merges rapid calls); re-runs whenever shown | `useAddToGroup`                         |
| **Reset-on-hide**          | does work when the screen goes **invisible**                                                                  | `useUserComparison`                     |
| **Bookkeeping-on-arrival** | fires per arrival; no data, no cache, nothing to key                                                          | `markTabVisited` in `useRulesListState` |
| **Dual-axis owed-resync**  | gated on `enabled` **and** `document.hidden`; a navigation observed while suppressed is owed on the next show | `useOktaTabContext`                     |

The latch is the one shape extracted: `useOwedLoad(identity, ready, run)` (`hooks/useOwedLoad.ts`)
acts again only when its input differs from the last one it acted on, so gating on `isActive`
does not turn every tab revisit into a refetch. Both load rows defer by putting `enabled` in
the effect's guard and dependency array, so work is deferred rather than dropped, and it
nests: `useUserDetailPanes` passes `pane === 'apps'` and `pane === 'profile'` down so opening
a user pays for the default pane only.

The dual-axis gate has one production caller: `useUsersTabState` passes `isActive` through
`useUserContext` to `useOktaTabContext`. `useOktaPageContext`, the panel top's always-on
engine, takes no `enabled`.

## One skeleton per pane

A pane (a tab's content region on a detail rung (a screen inside a tab), whose parent owns the tab state) renders one
`Skeleton` (a gray placeholder shaped like the content) for its whole layout and swaps once ([ux-guidelines.md](./ux-guidelines.md) has the
rule). On the hooks side, the settle set is an explicit opt-in list named beside where the
statuses are read, and the predicate is `status === 'loading'` (`status !== 'done'` is
banned). A fact already in hand never joins the set.

## Effects & subscriptions

Guard against stale async results with request-id or abort guards, and clean up intervals and
listeners on unmount. Prefer one source of truth over polling plus push for the same data:
`SchedulerContext` subscribes to `schedulerStateChanged` push messages and does not poll.
Pipeline rules (cancellation, batch runs, rate-limit buckets) are in
[scheduler.md](./scheduler.md).
