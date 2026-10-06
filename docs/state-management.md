# State management & component decomposition

## Hook vs context vs local state

- **Local `useState`** — state used by one component and its immediate children.
- **Custom hook** (`src/sidepanel/hooks/`) — reusable logic, data fetching, or any
  cluster of related state + effects. This is the default home for logic.
- **Context** (`src/sidepanel/contexts/`) — genuinely global, cross-tree state.
  There are exactly six: `SchedulerContext`, `ProgressContext`,
  `NavigationContext` (cross-entity jumps), `OrgEntityIndexContext`
  (the panel's single mount of the org snapshot index), `OktaIntentContext`
  (whether the reader is pointing at an action that opens an Okta tab) and
  `PanelAddressContext` (the active tab's address, published for the panel top).
  `scripts/check-cited-paths.mjs` fails when this list and
  `src/sidepanel/contexts/*Context.tsx` disagree. Add a seventh only when
  state is needed by distant, unrelated parts of the tree — or, as with the
  index, when a _cost_ must be paid once for parts of the tree that cannot share
  a parent below the shell — Home and the launchpad's search are siblings, and a copy of
  `useOrgEntityIndex` each would mean duplicate IndexedDB reads and broadcast
  listeners for one org's collections.

  A context that owns a cost, rather than only a value, still answers to the
  visibility rule below: `OrgEntityIndexProvider` takes an `enabled` that `App`
  sets to the union of its readers (Home on screen, or the launchpad open), so a
  provider mounted for the whole session drives no traffic for a surface nobody
  is looking at.

  Panel-wide state that the panel top needs to read is a **module store, not a
  fifth context**, when the reader is a sibling of the tree that writes it: `App`
  draws `PanelTopChrome` beside every tab, so a provider mounted inside `App`'s
  tree could not be read by `App`'s own body.
  `sidepanel/cache/entityCache`, `hooks/useRefreshSubject` (the app's one
  refresh control) and `sidepanel/selection/selectionStore` (the entity-selection
  basket behind the panel top's Selection count, [ADR-0005](adr/0005-session-chrome.md))
  all take this shape for exactly that reason.

  `entityCache` holds two more shapes of entry than fresh and stale. A long walk
  publishes the rows it has read through the `FetchFlight` its fetcher receives
  (`setPartial`); that **partial** entry repaints subscribers page by page, but it
  is never a hit — `peek` and `getOrFetch` miss on it, a second caller joins the
  walk's flight, `peekEntry` reports `complete: false`, and `useEntityQuery`
  serves nothing until the whole value lands. A partial write is a no-op once its
  flight is invalidated or superseded, never shrinks a complete entry, and is
  dropped if the walk fails. Only rows may render from it: a count, a verdict or a
  verb's scope waits for the complete value ([claims.md](./claims.md)).

  A flight invalidated part-way does not store its result: a membership write
  invalidates the key and writes the post-write value, and a walk that began
  before the write must not paint over it. The flight's callers still receive
  the result, so a reader that needs the current value re-reads when the cache
  holds something else (`useGroupSource`'s `readCurrentRoster`).

  The group roster uses both. `useGroupSource.provisionalRoster` paints rows
  before the source analysis can answer: on a revisit past the TTL, the stale
  roster at once, labelled with when it was read and that it is refreshing; on a
  cold read, each page as it lands. Either way no skeleton, no meter, no facets
  and no verb until one walk lands the current set and the analysis runs once on
  it. Anything that builds a record (an export, a comparison) never reads a stale value,
  which is why `useGroupMembersCache` waits for the walk.

  A store that also has to **survive a reload** takes one further shape, and
  `shared/storage/workingSetStore` is the reference: one `chrome.storage.local`
  key holding a `{ version, origins }` envelope, a `normalizeFile()` that treats
  what it reads as untrusted and degrades to empty rather than throwing, pure
  exported reducers that the class only sequences, and a `select(file, origin)`
  that is the sole read path — so no caller can forget the org scoping.
  `sidepanel/selection/collectionStore` (saved collections,
  [ADR-0006](adr/0006-saved-collections.md)) copies it exactly. It sits beside the
  basket rather than under `shared/storage/` for a layering reason worth stating:
  a row's `kind` is a `SelectionKind`, and `src/shared/` must not import
  `src/sidepanel/`.

If a component has more than ~8 `useState`s, that's a smell — extract a hook.

## God-component decomposition (how we decomposed)

**~300 lines is the target, not a description of the current tree.** Over a dozen
components are still above it, `GroupsTab.tsx` and `RulesTab.tsx` furthest; two are
benign by construction (`Icon.tsx` is a flat glyph registry, `ActivityBarView.tsx`
a presentational shell). Count them with `wc -l` over
`src/sidepanel/components/**/*.tsx` rather than trusting a number written here.
Hold the line for new work, and prefer extracting a hook to letting one of these grow.

Decompose **tests-first and incrementally**, never as a big-bang rewrite:

1. **Pin behavior** — RTL tests around the component, mocked at the `useOktaApi`
   facade (see [testing.md](./testing.md)), so refactors are verifiable.
2. **Extract logic into hooks** — data fetching, business logic and derived state
   into `use*` hooks, mirroring the `useOktaApi/` module split.
3. **Extract helpers** — formatting and pure functions to `shared/utils`.
4. **Split UI into subcomponents** — one concern each (row, filter panel, header),
   like `components/members/` does.
5. **Verify** tests still green after each step; land one component per PR.

## Reference patterns already in the repo

- Good: `useOktaApi/` (module split), `components/members/` (small focused
  components), `ProgressContext` (documented, `useMemo`d).
- **One context engine, and a selector over it.** `useUserContext` still wraps its
  own `useOktaTabContext` instance — a worked example of extract-a-hook.
  `useGroupContext` went further and is the shape to copy: **a pure selector over
  the panel's single `useOktaPageContext`** (`hooks/useGroupContext.ts`), one
  `useMemo` and nothing else — no second probe, no listener, no state. Two engines
  cost two round trips per navigation and can disagree about the active tab. The
  two fields answer different questions and stay distinct: `pageType` is only
  meaningful when `connectionStatus === 'connected'`, so **a failed probe reports
  `unknown`, never `admin`** — `admin` is the _successful_ answer "a console page
  carrying no entity", and reading it out of a dead probe conflates the two.
- **Lift only what a neighbour reads.** `useUserDetailPanes` owns the user rung's
  three panes but lifts exactly one thing: _which_ pane is on screen, because the
  action bar and the header both read it. Every filter, pill and disclosure inside a
  pane stays local — panes are hidden rather than unmounted, so local state survives.
- **One hook serving two differently-shaped surfaces keys on the domain identifier,
  not on the row type.** `useProfileEdit` drives both the Users tab's flat attribute
  list and the Compare view's two-column parity rows. It returns
  `cells: Record<string, AttributeEditCell>` keyed by the bare Okta attribute
  **name** — the same key as the draft and the patch — so each surface indexes
  `cells[attribute.name]` from whatever row type it has. Widening a derived row type
  to carry edit state would couple the hook to one surface. It holds no module
  state, so the Compare view instantiates two.
- **A config that is read differently from how it is stored** keeps both copies.
  `useProfileDisplayConfig` holds the stored config (written back verbatim) beside a
  reconciled one (projected onto what exists right now); the second is what renders,
  the first is what survives a failed load. [architecture.md](./architecture.md)
  has why the reconciliation must not write back.

## Sub-navigation inside a tab: the view stack

`useViewStack` (`hooks/useViewStack.ts`) is a hook, not a context, because
sub-navigation has one owner and one subtree, and each tab needs its **own** stack.
Instantiate it once per tab shell; it returns `currentEntry`, `depth`, `isRoot`, a
breadcrumb `trail`, and `push`/`pop`/`popTo`/`reset`.

**It preserves navigation state only.** What a consumer must do so `pop` looks like a
real "back", in order of preference:

1. **Keep the list mounted and hide it** (`hidden` / `className="hidden"`), rendering
   the pushed view as its **sibling**. Every `useState` inside the list survives,
   however deep, and so does the element focus is restored to.
2. **Lift the state** into a hook owned by the tab shell — needed per piece, and it
   cannot reach state owned by a row, which is why option 1 is preferred.

**Scroll is the exception either way.** `display: none` destroys the scroll box, so
`scrollTop` returns `0`; `useScrollPreservation(ref, visible)` captures it before
the hide and restores it in a layout effect on the way back.

## Scroll across a top-level tab switch — already handled

Do **not** add scroll handling to a new tab. Only Groups and Users own a scroll box
(`ScrollableList`); every other tab scrolls the single `h-screen overflow-y-auto`
root div in `App`, shared by all of them. `TabPanel` (`components/TabPanel.tsx`)
wraps every panel and runs `useScrollPreservation` against that shared element, so
each tab banks and restores its own offset and a first visit opens at the top. A tab
reaching for `window.scrollY` / `window.scrollTo` is a bug: the window never scrolls
here, so both are inert. Focus moves into the pushed view and is restored to the
trigger on `pop`, with **no focus trap** — see
[ux-guidelines.md](./ux-guidelines.md).

## Gating background work on visibility

**A tab mounts once and is hidden, never unmounted**, so eight tabs mean eight sets
of live effects and the whole design rests on hidden tabs being inert. **Every tab
receives `isActive` and must gate on it anything that issues an Okta request, polls,
re-probes page context, or attaches a listener to a shared global (`window`,
`document`).** A tab that does not is a background API caller, spending the shared
scheduler's budget on a screen nobody is looking at, and a new tab or mount effect
is not done until it answers "what does this do while hidden?".

**Gating lives at the hook or tab that owns the effect — never as a
`useEntityQuery` option** such as `visible` / `revalidateOnShow`: a show-time
boolean cannot express work that happens on _hide_
(`useUserComparison` clears itself when its surface goes off-screen), and the
identity worth latching on is not always the cache key — `useAppsData` latches on
`(targetTabId, oktaOrigin)` while caching on origin alone, deliberately, so two
Chrome tabs on one org share an inventory.

**Check upstream before adding a gate.** The `useEntityQuery` call sites pass
`enabled` for key-readiness only and are correctly ungated: what would change their
key is the live probe itself (`useOktaTabContext`/`useOktaPageContext`) — there is
no second identity to select between one level up — so a second gate below that
buys nothing.

`isActive` arrives at a hook as `enabled?: boolean` (default `true`, so standalone
and story use are unaffected). There are **five** shapes; only the first two
trigger loads, and anything generalising visibility behaviour has to account for
the other three.

| Pattern                    | Behaviour                                                                                                     | Sites                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Owed-load latch**        | fires once per real input change; deferred while hidden; never on a bare reshow                               | `useOwedLoad` — `useAppsData`, `useGroupRuleReferences`, `useGroupAccessGrants`, `GroupDetailView`, `AuthPoliciesTab` |
| **Refetch-on-every-show**  | no idempotency beyond a debounce; re-runs whenever shown                                                      | `useExportTab`'s match-count probe, `useGroupLiveSearch`, `useDebouncedUserSearch`, `useAddToGroup`                   |
| **Reset-on-hide**          | does work when the surface goes **invisible**                                                                 | `useUserComparison`                                                                                                   |
| **Bookkeeping-on-arrival** | fires per arrival; no data, no cache, nothing to key                                                          | `RulesTab`'s `markTabVisited`                                                                                         |
| **Dual-axis owed-resync**  | gated on `enabled` **and** `document.hidden`; a navigation observed while suppressed is owed on the next show | `useOktaTabContext`                                                                                                   |

The latch is the one shape extracted:
`useOwedLoad(identity, ready, run)` (`hooks/useOwedLoad.ts`) remembers which input
it last acted on and acts again only when that input differs. Without it, "gate on
`isActive`" silently turns every tab revisit into a refetch. The **deferred
re-arm** underneath both load rows is `enabled` in the effect's guard _and_ its
dependency array, so work is deferred rather than dropped; it nests, as when
`useUserDetailPanes` passes `pane === 'apps'` / `pane === 'profile'` down so
opening a user pays for the default pane only.

The dual-axis gate is live, with one production caller: `useUsersTabState` passes
the Users tab's `isActive` to `useUserContext(isActive)`, which hands it to
`useOktaTabContext`'s `enabled`. `useOktaPageContext` — the panel top's single
always-on engine, which also carries connection health — takes no `enabled` at
all, so nothing suspends it. A navigation observed while the gate is shut is owed
(an internal ref, not a returned flag) and applied on the next show.

## One skeleton per pane

A **pane** — a tab's content region on a detail rung, whose parent owns the tab
state — renders one `Skeleton` for its whole layout and swaps once. The full rule,
including which query states hold the skeleton, is in
[ux-guidelines.md](./ux-guidelines.md). Two consequences for the hooks side: the
settle set is an explicit opt-in list named beside where the statuses are read, and
the predicate is `status === 'loading'` (`status !== 'done'` is banned). A fact
already in hand is not a query and never joins the set, and a secondary read inside
an already-resolved tile is that tile's layout problem, not the pane's.

The one exception is the group Overview pane (`GroupOverviewPane`), which fills
tile by tile and holds no pane-level skeleton. It is a set of independent verdict
tiles, each fed by a different hook (`useGroupSource`, `useGroupRuleReferences`,
`useGroupAccessGrants`) on its own timeline, and the member-source tile can be
idle by design, so there is no single settle set whose release would be honest.
Each tile gates only on its own status being `done`. The user-facing statement is
in [ux-guidelines.md](./ux-guidelines.md).

## Effects & subscriptions

Guard against stale async results (request-id/abort guards — already done in the
context hooks). Clean up intervals/listeners on unmount. Prefer a single source of
truth over polling + push for the same data: `SchedulerContext` subscribes to
`schedulerStateChanged` push messages with no polling interval (only a 1s local
cooldown countdown). Rules for the pipeline these hooks call into — cancellation,
batch runs, rate-limit buckets — live in [scheduler.md](./scheduler.md).
