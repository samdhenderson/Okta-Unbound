# 0019 — The group rung's four hooks take the rung's client as a parameter

Status: Proposed — 2026-10-06

## Context

`GroupDetailView` (`src/sidepanel/components/groups/detail/GroupDetailView.tsx`)
mounts one `useOktaApi` client and hands it to the hooks that write. Its module
doc gives the reason: a second client is a second `wrapOperation` island, results
leave a client through its single `onResult`, and `useOperationResultBus`
(`src/sidepanel/hooks/useOperationResultBus.ts`) is how more than one surface
hears them without a second client. `useRemoveDeprovisioned`
(`src/sidepanel/components/groups/detail/useRemoveDeprovisioned.ts`) and
`useGroupMembersSection` already take the client as a narrowed parameter,
`Pick<VerbApi, …>`, with the tab id baked in.

Four hooks on the same rung still mount a client of their own:

| Hook                     | Mounts                        | Calls                                            |
| ------------------------ | ----------------------------- | ------------------------------------------------ |
| `useGroupSource`         | `useOktaApi({ targetTabId })` | `getGroupRulesForGroup`, `getAllGroupMembers`    |
| `useGroupRuleReferences` | `useOktaApi({ targetTabId })` | `ensureGroupRulesLoaded`                         |
| `useGroupAccessGrants`   | `useOktaApi({ targetTabId })` | `makeApiRequest` (group apps, group admin roles) |
| `useAddGroupMember`      | `useOktaApi({ targetTabId })` | `addUserToGroup`                                 |

Each private client has no `onResult` and no `oktaOrigin`. Two consequences are
real. The member walk and the add emit progress and outcome messages
(`Fetching page n...`, `Loaded N total members`, `Added … to …`, from
`src/sidepanel/hooks/useOktaApi/groupMembers.ts`) into a client that discards
them, so the rung's channel does not carry the operations it runs. And the
rules reads resolve the org origin from the tab (`resolveRulesOrigin` in
`src/sidepanel/hooks/useOktaApi/groupDiscovery.ts`) on every call because the
origin was never passed, where the rung already holds it.

Changing four hook signatures changes contracts across their call sites, so it
needs a plan (`D-154b`). This record is that plan. Whether to move is decided
here; Sam accepts it before any `src/` change.

## Decision

**Move all four. Each hook takes the rung's client as a narrowed `api`
parameter and never calls `useOktaApi`.**

1. **Signatures.** The client is narrowed to the operations the hook calls, as
   `useRemoveDeprovisioned` does:
   - `useGroupSource(api: Pick<VerbApi, 'getGroupRulesForGroup' | 'getAllGroupMembers'>)`
   - `useGroupRuleReferences(groupId, api: Pick<VerbApi, 'ensureGroupRulesLoaded'>, { targetTabId, enabled })`
   - `useGroupAccessGrants(groupId, api: Pick<VerbApi, 'makeApiRequest'>, { targetTabId, enabled })`
   - `useAddGroupMember({ …existing options, api: Pick<VerbApi, 'addUserToGroup'> })`

   `targetTabId` stays on the two owed-load hooks, but only as a key for
   `useOwedLoad`: a new tab re-arms the load. It no longer builds a client.
   `useAddGroupMember` keeps `targetTabId` because `useDebouncedUserSearch`
   needs it.

2. **The rung builds `api` first.** `useOperationResultBus()` and the rung's
   `useOktaApi({ targetTabId, oktaOrigin, onResult })` move above the first of
   these hooks in `GroupDetailView`. Today they sit below three of the four.
3. **Hooks destructure, never depend on `api`.** A hook reads
   `const { getGroupRulesForGroup } = api` and lists the function in its
   dependency arrays, exactly as `useRemoveDeprovisioned` does. The facade
   memoises each operation, so a re-render that hands the same operations does
   not re-arm a load.
4. **The channel carries no error from a read.** The rung's bus is unfiltered,
   and `useRemoveDeprovisioned` subscribes for the length of its run and reads
   the last `type: 'error'` message. The four hooks' operations emit `info` and
   `success` only: a failed member walk throws, and a failed add is returned as
   `{ success: false }` and reported through `useAddGroupMember`'s own
   `onResult` option, which is not the bus. That is an invariant this record
   pins with a test, so a later read that reports failure through `onResult`
   fails the build instead of showing up in a cleanup run's error line.
5. **Origin becomes the rung's.** `getGroupRulesForGroup` and
   `ensureGroupRulesLoaded` now receive `oktaOrigin` and read the snapshot's
   rules directly. That changes cost, never an answer, as the facade documents
   for `oktaOrigin`.
6. **Landing order.** One hook per change, tests first, in this order:
   `useGroupRuleReferences`, `useGroupAccessGrants`, `useAddGroupMember`,
   `useGroupSource`. The first change also moves the rung's `api` construction up
   (decision 2). `useGroupSource` is last because it is the largest, the only one
   whose operation is chatty on the channel, and its cost test is the
   most sensitive.
7. **The rung's module doc states what it governs.** After the move, the module
   doc of `GroupDetailView` lists the clients the rung still does not own (below)
   and says why, so "one client" stops being a claim the file does not keep. The
   `D-154` doc slice writes that sentence now; the implementation PRs edit it as
   each hook moves.

**Out of scope, and unchanged by this record:** `useMemberMfaScan`,
`useGroupNameResolver`, `useGroupComparison`, and the user search inside
`useAddGroupMember`, which is `useDebouncedUserSearch`, shared with
`useUserPicker`, `useUserSearch` and `useUsersTabSearch`. Each is a separate
decision with its own call sites. This record does not make the rung
single-client.

## Consequences

- The rung's operations, the member walk and the add among them, report on the
  one channel. A surface that wants them subscribes for the length of its own run,
  as the cleanup hook does.
- Four module mocks of `./useOktaApi` become plain objects passed as an
  argument: `useGroupSource.test.ts`, `useGroupRuleReferences.test.ts`,
  `useAddGroupMember.test.ts` and `useGroupAccessGrants.test.ts` build the
  hook with a test double. That is setup, not an assertion: no expectation
  about what a hook does changes. `useGroupSource.requestCount.test.ts` exercises
  the real facade today; it will build the client in its render callback with no
  origin, so its scheduler-cost expectations stand.
- `GroupDetailView.test.tsx` mocks each hook at the module boundary
  with a function that ignores its arguments, so its setup does not change.
- Any story that renders a rung hook directly passes a client built from the
  existing fake `CoreApi`.
- A caller outside the rung that wants one of these hooks must now build a
  client. No such caller exists today: `GroupDetailView` is the only call site of
  all four.

## Alternatives considered

- **Leave them and keep the doc slice.** `D-154` already records which clients
  the rung does not own and why. It costs nothing, and it leaves the chatty
  member walk and the add discarding their messages, and the rules reads paying
  the origin lookup. Rejected: the rung's own header names the rule these four
  break.
- **A rung context supplying the client** (`useRungApi()`), with no signature
  change. A hidden dependency: a hook that cannot be called without a provider is
  harder to test than one handed an argument, and `useRemoveDeprovisioned` and
  `useGroupMembersSection` already set the explicit-parameter precedent. Rejected.
- **Pass the whole client, not a `Pick`.** It is shorter, and it hides what each
  hook is allowed to call and makes every test double a full facade. Rejected.
- **Move only the writing hook, `useAddGroupMember`.** The three read hooks are
  the ones that drop the origin, and their results are the ones nobody hears. A
  partial move leaves the "one client" sentence false for the same reason.
  Rejected.

## Verification

Per hook, in its own test file: the hook is built from a plain `api` argument
with no `vi.mock('./useOktaApi')`; a re-render that passes the same operations
issues no new request; `enabled: false` issues none and the owed load runs once
when it flips. `useGroupSource.requestCount.test.ts` keeps its request-count
assertions unchanged, and each assertion is proved non-vacuous by adding a second
`useOktaApi` call to the hook and watching the count test go red.

A new case in `GroupDetailView.test.tsx` mounts the rung with the real facade over
a fake transport and runs the member analysis during a cleanup run, then asserts
the cleanup's error line is unchanged: decision 4 is held by that test. A case
asserts that the member walk's `Loaded N total members` reaches a bus subscriber.
`npm run lint:cited-paths` covers the paths cited here.
