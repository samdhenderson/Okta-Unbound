/**
 * @module sidepanel/hooks/useGroupScopedPreview
 * @description The rule builder preview's group scope: for a condition no user
 * search can bound, the admin picks a group and the preview runs over that
 * group's members (ADR-0015). Every count it yields is a count of that group.
 *
 * **What is read.** Picking a group reads `GET /api/v1/groups/{id}?expand=stats`
 * (one request) for its member count, so the offer states the group's size
 * before anything is walked. Pressing the walk reads
 * `GET /api/v1/groups/{id}/users?limit=200`, one Link-header walk
 * (`fetchAllPages`, nothing accumulated) inside one `runOperation` leg, with the
 * activity bar's Cancel. Each row is validated with `oktaUserSchema` at the
 * boundary, then reduced (`scopeProjection.heldMember`) before it is held.
 *
 * **Two holding modes, decided by the member count before the walk.** The
 * roster endpoint already returns each member's whole profile, so keeping it
 * costs no request and lets every later edit be decided from memory.
 *
 * - **Full** (`memberCount <= FULL_PROFILE_CEILING`): the whole profile, plus id,
 *   status and the top-level fields a rule may read. Any edit re-evaluates.
 * - **Projected** (a larger group, or no `stats` on the response): identity
 *   fields plus only the attributes the condition read at walk time. An edit
 *   reading an attribute that was dropped is reported as `stale-attributes`
 *   (never evaluated as unset), and a re-read keeps the union of both.
 *
 * Measured, not projected: a validated user with its profile whole costs about
 * 1.4× its JSON size on the V8 heap, ~0.8 KB with the base profile, ~1.6 KB with
 * 20 custom attributes, ~3.2 KB with 60, and double that for names outside
 * Latin-1. `credentials`, `managedBy`, `_links` and `_embedded` are not kept, so
 * a held full member is at or under those figures. At the 10,000-member ceiling
 * that is 8–32 MB, 64 MB in the two-byte worst case, in a side panel that shares
 * its renderer with the rest of the UI. A projected member keeps ~10 short
 * strings: under 0.5 KB, so the 100,000-member {@link MAX_SCOPED_MEMBERS} sanity
 * cap is under 50 MB (100 MB two-byte), the order the retired org scan accepted.
 * A group above that cap is refused before its walk, and a walk that passes its
 * mode's ceiling (the group grew since its count was read) stops as `capped`.
 *
 * **Other groups the condition names.** A condition may name literal group ids
 * other than the scope group (`isMemberOfGroup("00g…") OR user.department == …`).
 * Those clauses can only be decided from that group's whole roster, so the same
 * `runOperation` also reads `GET /api/v1/groups/{id}/users` for each such group
 * not already held (ids only, nothing else kept; {@link MAX_SCOPED_MEMBERS} is its
 * ceiling, and a roster that does not finish is dropped, never held partial).
 * {@link UseGroupScopedPreviewResult.quoteFor} names those extra walks in the
 * quote before the walk is pressed.
 *
 * **Reuse.** One walk per group per builder session: re-picking a group whose
 * walk finished reads nothing. Every finished walk is a whole roster, so each
 * answers membership clauses about its group (`rosters`), and the scope group's
 * roster is the held members themselves. A group with no held roster is never
 * guessed: the evaluator calls those clauses unevaluable.
 *
 * **Where the members live, and when they go.** Only in this hook's React
 * state. Never written to `entityCache`, IndexedDB, `chrome.storage`, or a log
 * line. Unmount drops them and stops a walk before its next page; an inactive
 * tab stops a walk (it ends `cancelled`, members read so far kept); an org
 * change drops every held group and reads idle. Logs carry codes and counts only.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type jsep from 'jsep';
import { z } from 'zod';
import { oktaGroupSchema, oktaUserSchema } from '../../shared/schemas/okta';
import type { OktaUser } from '../../shared/types';
import { fetchAllPages, OKTA_PAGE_SIZE } from '../../shared/utils/oktaPagination';
import { createLogger } from '../../shared/utils/logger';
import { oktaIdKind } from '../../shared/utils/oktaId';
import { OperationCancelledError } from '../../shared/scheduler/cancellation';
import {
  evaluatePopulation,
  rosterIdsToRead,
  type GroupRosters,
} from '../../shared/rules/builder/preview/evaluatePopulation';
import {
  conditionReads,
  heldMember,
  missingReads,
  projectionFor,
} from '../../shared/rules/builder/preview/scopeProjection';
import type { PreviewRow } from '../../shared/rules/builder/preview/stepDown';
import type { VerbCost } from '../selection/verbs/types';
import type { CoreApi } from './useOktaApi/core';

const log = createLogger('useGroupScopedPreview');

/** The most members held with whole profiles. See the module note for the measurement. */
export const FULL_PROFILE_CEILING = 10_000;

/** The most members held at all, projected. See the module note for the measurement. */
export const MAX_SCOPED_MEMBERS = 100_000;

/** What a walk of the scope group alone spends: one walk of its members, named (ADR-0007). */
export const GROUP_SCOPE_QUOTE: VerbCost = groupScopeQuote(0);

/**
 * What a walk spends: one membership walk of the scope group, plus one of each
 * other literal group the condition names whose roster is not yet held.
 *
 * @param extraRosters - How many other groups' rosters the walk also reads.
 */
export function groupScopeQuote(extraRosters: number): VerbCost {
  return { requests: 0, walks: [{ count: 1 + extraRosters, kind: 'membership' }], writes: 0 };
}

/** The operation label, reused as every request's `reason`. */
const OPERATION = 'Read a group’s members for the rule preview';

/** A group the preview can be scoped to. Its name is tenant data. */
export interface ScopeGroup {
  readonly id: string;
  readonly name: string;
}

/** How held members are kept: whole profiles, or the condition's attributes only. */
export type ScopeMode = 'full' | 'projected';

/**
 * How a walk ended. A code; the sentence is copy.
 *
 * - `finished` — every page arrived and every row validated.
 * - `capped` — the mode's ceiling was reached with more to read.
 * - `cancelled` — the reader, the activity bar, or the tab going inactive stopped it.
 * - `failed` — a page request failed.
 * - `rows-dropped` — every page arrived but a row failed validation.
 */
export type GroupScopeStop = 'finished' | 'capped' | 'cancelled' | 'failed' | 'rows-dropped';

/** One group's held members. **PII:** never log, never store. */
export interface HeldScope {
  readonly group: ScopeGroup;
  /** Okta's `expand=stats` count when the group was picked; `null` when not reported. */
  readonly memberCount: number | null;
  readonly mode: ScopeMode;
  /** The profile names kept, or `null` for whole profiles. */
  readonly kept: ReadonlySet<string> | null;
  readonly users: readonly OktaUser[];
  readonly stop: GroupScopeStop;
}

/** Where the scope stands. */
export type GroupScopeState =
  /** No group picked. */
  | { readonly phase: 'unpicked' }
  /** Reading the picked group's member count. */
  | { readonly phase: 'sizing'; readonly group: ScopeGroup }
  /** The count could not be read; the group is not offered. */
  | { readonly phase: 'size-failed'; readonly group: ScopeGroup }
  /** Larger than {@link MAX_SCOPED_MEMBERS}: not walked. */
  | { readonly phase: 'too-large'; readonly group: ScopeGroup; readonly memberCount: number }
  /** Ready to walk: the count (or its absence), the mode, and the quote. */
  | {
      readonly phase: 'sized';
      readonly group: ScopeGroup;
      readonly memberCount: number | null;
      readonly mode: ScopeMode;
      readonly quote: VerbCost;
    }
  /** Walking. */
  | {
      readonly phase: 'walking';
      readonly group: ScopeGroup;
      readonly memberCount: number | null;
      readonly read: number;
    }
  /** A walk ended; its members are held. */
  | { readonly phase: 'held'; readonly held: HeldScope; readonly quote: VerbCost };

/** The held members decided against a condition, or why they cannot be. */
export type ScopeEvaluation =
  | { readonly kind: 'rows'; readonly rows: PreviewRow[]; readonly held: HeldScope }
  /** The condition reads attributes the projection dropped; a re-read is needed. */
  | {
      readonly kind: 'stale-attributes';
      readonly missing: readonly string[];
      readonly held: HeldScope;
    };

/** The slice of `useOktaApi` the scope uses: scheduler-routed, rate-limited, cancellable. */
export type GroupScopeApi = Pick<CoreApi, 'makeApiRequest' | 'runOperation' | 'checkCancelled'>;

/** Options for {@link useGroupScopedPreview}. */
export interface UseGroupScopedPreviewOptions {
  /** The scheduler-routed API. */
  api: GroupScopeApi;
  /** Whether the builder's tab is the visible one. Nothing is read while it is not. */
  isActive: boolean;
  /** The connected org. Everything held is scoped to it. */
  oktaOrigin: string | null;
}

/** Return shape of {@link useGroupScopedPreview}. */
export interface UseGroupScopedPreviewResult {
  state: GroupScopeState;
  /** Pick a group: reads its member count, or reuses a finished walk of it. Resolves when settled. */
  pick: (group: ScopeGroup) => Promise<void>;
  /** Walk the picked group (or re-read the held one) for this condition. Resolves when it ends. */
  walk: (ast: jsep.Expression) => Promise<void>;
  /** Stop a running walk before its next page. Members read so far are kept. */
  cancel: () => void;
  /** Back to the picker. Finished walks stay held for re-use. */
  clear: () => void;
  /** Decide the held members against a condition, or `null` while none are held. */
  evaluate: (ast: jsep.Expression) => ScopeEvaluation | null;
  /** Every whole roster in hand, by group id: finished walks and other named groups. */
  rosters: GroupRosters;
  /**
   * What a walk for this condition spends: the scope group's walk plus a roster
   * read for each other literal group it names that is not held. The scope group
   * is the picked or held one; with none, the scope group alone is quoted.
   */
  quoteFor: (ast: jsep.Expression) => VerbCost;
}

/** `_embedded.stats.usersCount`, which only `expand=stats` carries. */
const statsSchema = z.object({ stats: z.object({ usersCount: z.number().int().nonnegative() }) });

/** A roster row: the id is all that is kept of a member of another group. */
const rosterRowSchema = z.object({ id: z.string() });

/** Thrown inside the walk to stop it on purpose; never escapes the hook. */
class StopWalk extends Error {
  constructor(readonly stop: 'capped' | 'cancelled') {
    super(stop);
  }
}

type View =
  | Exclude<GroupScopeState, { phase: 'held' }>
  | { readonly phase: 'held'; readonly groupId: string };

interface Store {
  readonly origin: string | null;
  readonly view: View;
  readonly held: ReadonlyMap<string, HeldScope>;
  /** Whole rosters of other groups a condition named: group id → member ids. Ids only. */
  readonly extras: ReadonlyMap<string, ReadonlySet<string>>;
}

/** An empty store for an org: nothing picked, nothing held. */
const freshStore = (origin: string | null): Store => ({
  origin,
  view: { phase: 'unpicked' },
  held: new Map(),
  extras: new Map(),
});

const modeFor = (memberCount: number | null): ScopeMode =>
  memberCount !== null && memberCount <= FULL_PROFILE_CEILING ? 'full' : 'projected';

/**
 * Own the group scope for the open rule builder. Never reads unasked.
 *
 * @param options - See {@link UseGroupScopedPreviewOptions}.
 */
export function useGroupScopedPreview({
  api,
  isActive,
  oktaOrigin,
}: UseGroupScopedPreviewOptions): UseGroupScopedPreviewResult {
  const empty = useMemo<Store>(() => freshStore(oktaOrigin), [oktaOrigin]);
  const [stored, setStore] = useState<Store>(empty);
  // Another org's members never answer for this one: masked from the first render.
  const store = stored.origin === oktaOrigin ? stored : empty;
  // Bumped to stop the live walk (and any size read) and void its writes.
  const runRef = useRef(0);
  const walkingRef = useRef(false);
  const epochRef = useRef(0);

  const cancel = useCallback(() => {
    runRef.current += 1;
  }, []);

  useEffect(
    () => () => {
      cancel();
      epochRef.current += 1;
      setStore(freshStore(oktaOrigin));
    },
    [oktaOrigin, cancel],
  );

  useEffect(() => {
    if (!isActive) cancel();
  }, [isActive, cancel]);

  /** Write only while the org that started the work is still the org. */
  const commit = useCallback(
    (epoch: number, update: (prev: Store) => Store) => {
      if (epochRef.current !== epoch) return;
      // A store left by another org is replaced, never written into.
      setStore((prev) => update(prev.origin === oktaOrigin ? prev : freshStore(oktaOrigin)));
    },
    [oktaOrigin],
  );

  const pick = useCallback(
    async (group: ScopeGroup) => {
      if (!isActive) return;
      // A new pick stops a walk in flight; it ends cancelled and stays held for re-use.
      const run = ++runRef.current;
      const epoch = epochRef.current;
      const reused = store.held.get(group.id);
      if (reused?.stop === 'finished') {
        commit(epoch, (prev) => ({ ...prev, view: { phase: 'held', groupId: group.id } }));
        return;
      }
      if (oktaIdKind(group.id) !== 'group') {
        commit(epoch, (prev) => ({ ...prev, view: { phase: 'size-failed', group } }));
        return;
      }
      commit(epoch, (prev) => ({ ...prev, view: { phase: 'sizing', group } }));
      let view: View = { phase: 'size-failed', group };
      try {
        const response = await api.makeApiRequest(
          `/api/v1/groups/${encodeURIComponent(group.id)}?expand=stats`,
          { reason: OPERATION },
        );
        const parsed = response.success ? oktaGroupSchema.safeParse(response.data) : null;
        if (parsed?.success) {
          const stats = statsSchema.safeParse(parsed.data._embedded);
          const memberCount = stats.success ? stats.data.stats.usersCount : null;
          const named = { id: group.id, name: parsed.data.profile.name };
          view =
            memberCount !== null && memberCount > MAX_SCOPED_MEMBERS
              ? { phase: 'too-large', group: named, memberCount }
              : {
                  phase: 'sized',
                  group: named,
                  memberCount,
                  mode: modeFor(memberCount),
                  quote: GROUP_SCOPE_QUOTE,
                };
        } else {
          log.warn('Group scope could not read the group', { code: 'size_failed' });
        }
      } catch {
        log.warn('Group scope could not read the group', { code: 'size_failed' });
      }
      if (runRef.current === run) commit(epoch, (prev) => ({ ...prev, view }));
    },
    [api, isActive, store.held, commit],
  );

  const target = useMemo(() => {
    const { view } = store;
    if (view.phase === 'sized') {
      return { group: view.group, memberCount: view.memberCount, previous: null };
    }
    if (view.phase === 'held') {
      const previous = store.held.get(view.groupId) ?? null;
      return previous && { group: previous.group, memberCount: previous.memberCount, previous };
    }
    return null;
  }, [store]);

  const rosters = useMemo((): GroupRosters => {
    const whole = new Map<string, ReadonlySet<string>>(store.extras);
    for (const [id, held] of store.held) {
      if (held.stop === 'finished') whole.set(id, new Set(held.users.map((user) => user.id)));
    }
    return whole;
  }, [store.held, store.extras]);

  /** The other groups' rosters a walk of `scopeGroupId` for `ast` must read: valid group ids only. */
  const rosterIdsFor = useCallback(
    (ast: jsep.Expression, scopeGroupId: string): readonly string[] =>
      rosterIdsToRead(ast, scopeGroupId, rosters).filter((id) => oktaIdKind(id) === 'group'),
    [rosters],
  );

  const walk = useCallback(
    async (ast: jsep.Expression) => {
      if (!isActive || walkingRef.current || target === null) return;
      walkingRef.current = true;
      const run = ++runRef.current;
      const live = () => runRef.current === run;
      const epoch = epochRef.current;
      const { group, memberCount, previous } = target;
      const mode = modeFor(memberCount);
      const kept = mode === 'full' ? null : projectionFor(conditionReads(ast), previous?.kept);
      const ceiling = mode === 'full' ? FULL_PROFILE_CEILING : MAX_SCOPED_MEMBERS;
      const users: OktaUser[] = [];
      let raw = 0;
      let overflowed = false;
      let stop: GroupScopeStop = 'finished';
      const progress = (read: number) =>
        commit(epoch, (prev) => ({
          ...prev,
          view: { phase: 'walking', group, memberCount, read },
        }));

      // Other groups the condition names, whose whole rosters it needs.
      const extraIds = rosterIdsFor(ast, group.id);
      const readExtras = new Map<string, ReadonlySet<string>>();
      const readRoster = async (groupId: string, planId?: string) => {
        const ids = new Set<string>();
        let raw = 0;
        let complete = false;
        try {
          await fetchAllPages(
            async (url) => {
              if (!live()) throw new StopWalk('cancelled');
              api.checkCancelled();
              // Reached only when Okta named another page: there is more to read.
              if (ids.size >= MAX_SCOPED_MEMBERS) throw new StopWalk('capped');
              const response = await api.makeApiRequest(url, { reason: OPERATION, planId });
              if (response.success && Array.isArray(response.data)) raw += response.data.length;
              return response;
            },
            `/api/v1/groups/${encodeURIComponent(groupId)}/users?limit=${OKTA_PAGE_SIZE}`,
            {
              schema: rosterRowSchema,
              context: 'GET /api/v1/groups/{id}/users',
              accumulate: false,
              onPage: (rows) => {
                for (const row of rows as { id: string }[]) ids.add(row.id);
              },
            },
          );
          // Whole only if every row validated; a dropped row would be a missing member.
          complete = raw === ids.size;
        } catch {
          // A roster that did not finish is not held; its clauses stay unevaluable.
        }
        if (complete) readExtras.set(groupId, ids);
      };

      progress(0);
      try {
        await api.runOperation(OPERATION, ['walk', ...extraIds], async (leg, index, planId) => {
          if (index > 0) {
            await readRoster(leg, planId);
            return;
          }
          try {
            await fetchAllPages(
              async (url) => {
                if (!live()) throw new StopWalk('cancelled');
                api.checkCancelled();
                // Reached only when Okta named another page: there is more to read.
                if (users.length >= ceiling) throw new StopWalk('capped');
                const response = await api.makeApiRequest(url, { reason: OPERATION, planId });
                if (response.success && Array.isArray(response.data)) {
                  raw += response.data.length;
                }
                return response;
              },
              `/api/v1/groups/${encodeURIComponent(group.id)}/users?limit=${OKTA_PAGE_SIZE}`,
              {
                schema: oktaUserSchema,
                context: 'GET /api/v1/groups/{id}/users',
                accumulate: false,
                onPage: (rows) => {
                  const room = ceiling - users.length;
                  if (rows.length > room) overflowed = true;
                  for (const row of (rows as OktaUser[]).slice(0, room)) {
                    users.push(heldMember(row, kept));
                  }
                  if (live()) progress(users.length);
                },
              },
            );
            if (overflowed) stop = 'capped';
            else if (raw !== users.length) stop = 'rows-dropped';
          } catch (error) {
            if (error instanceof StopWalk) stop = error.stop;
            else if (error instanceof OperationCancelledError || !live()) stop = 'cancelled';
            else stop = 'failed';
          }
        });
      } catch {
        stop = live() ? 'failed' : 'cancelled';
      } finally {
        walkingRef.current = false;
      }
      // Codes and counts only: never a user field or a group name.
      log.info('Group scope walk ended', { code: stop, mode, read: users.length });
      const held: HeldScope = { group, memberCount, mode, kept, users, stop };
      commit(epoch, (prev) => {
        const nextExtras = new Map(prev.extras);
        for (const [id, roster] of readExtras) nextExtras.set(id, roster);
        const next = new Map(prev.held);
        // A stopped walk never displaces a finished one of the same group.
        if (stop === 'finished' || prev.held.get(group.id)?.stop !== 'finished') {
          next.set(group.id, held);
        }
        // A walk the reader moved away from (cleared or picked anew) is still
        // held for re-use, but does not take the screen back.
        const onScreen = prev.view.phase === 'walking' && prev.view.group.id === group.id;
        return {
          ...prev,
          held: next,
          extras: nextExtras,
          view: onScreen ? { phase: 'held', groupId: group.id } : prev.view,
        };
      });
    },
    [api, isActive, target, commit, rosterIdsFor],
  );

  const clear = useCallback(() => {
    cancel();
    setStore((prev) =>
      prev.origin === oktaOrigin
        ? { ...prev, view: { phase: 'unpicked' } }
        : freshStore(oktaOrigin),
    );
  }, [cancel, oktaOrigin]);

  const current = store.view.phase === 'held' ? store.held.get(store.view.groupId) : undefined;
  const state = useMemo((): GroupScopeState => {
    if (store.view.phase !== 'held') return store.view;
    return current
      ? { phase: 'held', held: current, quote: GROUP_SCOPE_QUOTE }
      : { phase: 'unpicked' };
  }, [store.view, current]);

  const evaluate = useCallback(
    (ast: jsep.Expression): ScopeEvaluation | null => {
      if (!current) return null;
      const missing = missingReads(ast, current.kept);
      if (missing.length > 0) return { kind: 'stale-attributes', missing, held: current };
      return { kind: 'rows', rows: evaluatePopulation(ast, current.users, rosters), held: current };
    },
    [current, rosters],
  );

  const quoteFor = useCallback(
    (ast: jsep.Expression): VerbCost =>
      groupScopeQuote(target === null ? 0 : rosterIdsFor(ast, target.group.id).length),
    [target, rosterIdsFor],
  );

  return { state, pick, walk, cancel, clear, evaluate, rosters, quoteFor };
}
