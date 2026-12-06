/**
 * @module sidepanel/hooks/useGroupSource
 * @description Loads the "why does this group exist?" insight for one group: the rules that feed it and, on request, how its members split between manual adds and rule placement. Read-only.
 *
 * @remarks
 * - Two tiers. `open` loads the feeding rules (cheap, cache-backed). `analyzeMembers` is the opt-in half: it paginates the group's members and classifies each with the shared membership heuristic.
 * - The only place a member-source breakdown is computed. Each result is banked in {@link module:sidepanel/cache/memberSourceCache} so the groups list's row meters cost nothing.
 * - Both halves read through a cache (`RulesCache` for the rules, `['groupMembers', groupId]` for the members), so re-opening a group is free.
 * - `open` is a lifecycle event, not a refresh: it resets the member analysis along with the rules. `refreshRules` reloads the rules alone.
 * - The roster paints before the analysis can answer, as `provisionalRoster`. Nothing that states a whole-group fact may read it. The classification runs once, on the fresh complete set.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GroupSummary, OktaUser } from '../../shared/types';
import { useOktaApi } from './useOktaApi';
import {
  summarizeMemberSources,
  type MemberSourceBreakdown,
} from '../../shared/membership/groupSource';
import {
  buildMemberSourceIndex,
  type MemberSourceIndex,
} from '../../shared/membership/memberSourceIndex';
import { writeMemberSource } from '../cache/memberSourceCache';
import {
  getOrFetch,
  peekEntry,
  subscribe,
  type EntityFetcher,
  type EntityKey,
  type FetchFlight,
} from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import { createLogger } from '../../shared/utils/logger';
import { readFailureOf, type ReadFailure } from '../../shared/readFailure';
import type { FormattedRule } from '../../shared/types';

const log = createLogger('useGroupSource');

/** Walks attempted before giving up on a roster that keeps changing under the read. */
const MAX_ROSTER_READS = 3;

/**
 * Read the roster the cache now holds as current. A stale entry is a miss here,
 * so it waits for the walk. A walk invalidated part-way (a membership write
 * landed mid-read) returns a result the cache refused to store, because it may
 * predate the write; that result is discarded and the roster is read again, up to
 * `MAX_ROSTER_READS` reads in all.
 *
 * @throws When the roster is still changing after the last read.
 */
async function readCurrentRoster(
  key: EntityKey,
  fetcher: EntityFetcher<OktaUser[]>,
): Promise<OktaUser[]> {
  for (let attempt = 0; attempt < MAX_ROSTER_READS; attempt++) {
    const members = await getOrFetch<OktaUser[]>(key, fetcher);
    const stored = peekEntry<OktaUser[]>(key);
    if (stored?.complete && stored.data === members) return members;
  }
  throw new Error('The group membership changed while it was being read. Load it again.');
}

/** Async status of a load step. */
export type SourceStatus = 'idle' | 'loading' | 'done' | 'error';

/**
 * A rule whose `assignUserToGroups` targets the open group.
 *
 * The full `FormattedRule` display model, not a narrowing of it: it is what
 * `getGroupRulesForGroup` already returns and what `RuleCard` renders, so the
 * group rung can show the rule itself rather than a name and a status.
 */
export type FeedingRule = FormattedRule;

/**
 * Rows the Members tab may paint while the analysis is still `'loading'`. Never
 * the current roster: a `streaming` set is a prefix of it, and a `stale` set is
 * the roster as it stood at `readAt`, shown while one walk refreshes it. Nothing
 * that states a fact about the whole group (a count, the source split, a verb's
 * scope) may read either. A revisited group whose cached roster is past its TTL
 * shows `stale` at once; a cold walk shows each page as it lands as `streaming`.
 */
export type ProvisionalRoster =
  | { kind: 'streaming'; members: OktaUser[] }
  | { kind: 'stale'; members: OktaUser[]; readAt: number };

/** Return shape of {@link useGroupSource}. */
export interface UseGroupSourceReturn {
  /** The group under examination, or null when closed. */
  group: GroupSummary | null;
  /** Rules that assign users to the group. */
  feedingRules: FeedingRule[];
  /** Status of the feeding-rules load. */
  rulesStatus: SourceStatus;
  /** Manual-vs-rule member breakdown once analyzed. */
  breakdown: MemberSourceBreakdown | null;
  /** Status of the (gated) member analysis. */
  memberStatus: SourceStatus;
  /**
   * Per-member source facts for the analyzed roster, or `null` before the analysis
   * has run. Computed from the same members and rules as
   * {@link UseGroupSourceReturn.breakdown} and sharing its verdict, so the meter
   * and a list filtered through this index cannot disagree. Held in state rather
   * than in `memberSourceCache`, which serves row meters that have no use for a
   * per-user map.
   */
  memberSourceIndex: MemberSourceIndex | null;
  /**
   * Rows to paint while `memberStatus` is `'loading'`; see
   * {@link ProvisionalRoster}. `null` when there is nothing yet, and always once
   * the analysis settles.
   */
  provisionalRoster: ProvisionalRoster | null;
  /**
   * Why the feeding-rules load failed, set and cleared only by that load
   * (`open`, `refreshRules`, `close`). A member-analysis failure never touches it.
   */
  rulesFailure: ReadFailure | null;
  /**
   * Why the gated member analysis failed, set and cleared only by that load
   * (`open`, `analyzeMembers`, `close`). A rules failure never touches it.
   */
  memberFailure: ReadFailure | null;
  /** Open the insight for a group and load its feeding rules. */
  open: (group: GroupSummary) => void;
  /**
   * Reload only the feeding rules for the group already open, leaving the
   * member-source analysis as it stands.
   *
   * {@link UseGroupSourceReturn.open} is not a refresh: it resets `breakdown`,
   * `memberSourceIndex` and `memberStatus`, so using it to pick up a rule the
   * admin just created would discard a member walk they already paid for. A rules
   * write changes the rules, not the roster.
   *
   * One cache-backed `getGroupRulesForGroup`; it sees the new rule because the
   * write itself dropped the org-wide `RulesCache` snapshot. A no-op while the hook
   * holds no group, and late responses are dropped by the same `runIdRef` check
   * every other load here uses.
   */
  refreshRules: () => void;
  /**
   * Run the gated member-source analysis for the open group. Both reads are
   * cache-backed, so a repeat analysis of a group analyzed earlier this session
   * costs no scheduler requests.
   */
  analyzeMembers: () => void;
  /**
   * Recompute the split from a roster that just changed, without touching Okta.
   * `breakdown` is React state, so invalidating the cache after a membership write
   * is not enough on its own. A no-op before any analysis has run.
   */
  resummarize: (members: OktaUser[]) => void;
  /** Close and reset. */
  close: () => void;
}

/**
 * Manage the group-source insight lifecycle for a single group.
 *
 * @param targetTabId - Connected Okta tab id (operations no-op when absent).
 * @returns State plus `open`/`refreshRules`/`analyzeMembers`/`close` controls.
 */
export function useGroupSource(targetTabId?: number): UseGroupSourceReturn {
  const api = useOktaApi({ targetTabId: targetTabId ?? null });
  const { getGroupRulesForGroup, getAllGroupMembers } = api;

  const [group, setGroup] = useState<GroupSummary | null>(null);
  const [feedingRules, setFeedingRules] = useState<FeedingRule[]>([]);
  const [rulesStatus, setRulesStatus] = useState<SourceStatus>('idle');
  const [breakdown, setBreakdown] = useState<MemberSourceBreakdown | null>(null);
  const [memberSourceIndex, setMemberSourceIndex] = useState<MemberSourceIndex | null>(null);
  const [memberStatus, setMemberStatus] = useState<SourceStatus>('idle');
  const [provisionalRoster, setProvisionalRoster] = useState<ProvisionalRoster | null>(null);
  const [rulesFailure, setRulesFailure] = useState<ReadFailure | null>(null);
  const [memberFailure, setMemberFailure] = useState<ReadFailure | null>(null);

  // Guards a stale async load (reopened for a different group) from writing state.
  const runIdRef = useRef(0);

  /** Ends the current analysis's watch on the partial member entry, if one is open. */
  const stopStreamRef = useRef<(() => void) | null>(null);
  const stopStream = useCallback(() => {
    stopStreamRef.current?.();
    stopStreamRef.current = null;
    setProvisionalRoster(null);
  }, []);
  // Unmounting mid-walk releases the watch; the walk itself finishes into the cache.
  useEffect(() => () => stopStreamRef.current?.(), []);

  /**
   * The rules the last completed analysis classified against, kept so a roster
   * change can be re-summarised without re-fetching anything. `summarizeMemberSources`
   * is pure, so recomputing costs nothing.
   */
  const lastRulesRef = useRef<Parameters<typeof summarizeMemberSources>[2] | null>(null);

  const open = useCallback(
    (nextGroup: GroupSummary) => {
      const runId = ++runIdRef.current;
      stopStream();
      setGroup(nextGroup);
      setFeedingRules([]);
      setBreakdown(null);
      setMemberSourceIndex(null);
      setMemberStatus('idle');
      setRulesFailure(null);
      setMemberFailure(null);
      setRulesStatus('loading');

      getGroupRulesForGroup(nextGroup.id)
        .then((rules) => {
          if (runId !== runIdRef.current) return;
          setFeedingRules(rules);
          setRulesFailure(null);
          setRulesStatus('done');
        })
        .catch((err) => {
          if (runId !== runIdRef.current) return;
          log.error('Failed to load feeding rules', { code: readFailureOf(err).code });
          setRulesFailure(readFailureOf(err));
          setRulesStatus('error');
        });
    },
    [getGroupRulesForGroup, stopStream],
  );

  /**
   * Reload just the feeding rules for the open group. See
   * {@link UseGroupSourceReturn.refreshRules} for why this is not `open`.
   */
  const refreshRules = useCallback(() => {
    if (!group) return;
    const runId = runIdRef.current;

    // Announce `loading` only when there is nothing on screen to preserve:
    // `GroupRulesSection` renders its spinner instead of the list, so a refresh
    // over a populated pane would blank every row. The empty-state case
    // still shows the spinner — holding the empty message would read as "the rule
    // did not land".
    if (feedingRules.length === 0) setRulesStatus('loading');

    getGroupRulesForGroup(group.id)
      .then((rules) => {
        if (runId !== runIdRef.current) return;
        setFeedingRules(rules);
        setRulesFailure(null);
        setRulesStatus('done');
      })
      .catch((err) => {
        if (runId !== runIdRef.current) return;
        log.error('Failed to refresh feeding rules', { code: readFailureOf(err).code });
        setRulesFailure(readFailureOf(err));
        setRulesStatus('error');
      });
  }, [group, feedingRules.length, getGroupRulesForGroup]);

  const analyzeMembers = useCallback(() => {
    if (!group) return;
    const runId = runIdRef.current;
    const membersKey = cacheKeys.groupMembers(group.id);
    setMemberStatus('loading');
    setMemberFailure(null);

    // Watch the partial entry rather than this call's own `onPage`: a walk another
    // surface already started is joined, not restarted, and its pages must paint
    // here too. Only partial entries are shown — the complete set is the
    // analysis's to hand over, with its classification beside it.
    stopStream();
    const showPages = (): void => {
      if (runId !== runIdRef.current) return;
      const entry = peekEntry<OktaUser[]>(membersKey);
      if (entry && !entry.complete)
        setProvisionalRoster({ kind: 'streaming', members: entry.data });
    };
    stopStreamRef.current = subscribe(membersKey, showPages);

    // A revisit whose roster is past its TTL paints that roster now — no skeleton —
    // and labelled with when it was read. The walk below refreshes it; a partial
    // write never shrinks the complete stale entry, so it stays until the fresh
    // set replaces it. Painted synchronously, because it must be on screen before
    // any promise settles.
    const cached = peekEntry<OktaUser[]>(membersKey);
    if (cached?.complete && !cached.isFresh) {
      setProvisionalRoster({ kind: 'stale', members: cached.data, readAt: cached.fetchedAt });
    } else {
      showPages();
    }

    // The member walk is the expensive half (`ceil(N/200)` scheduled requests), so
    // it goes through the shared entity cache: a fresh entry costs no network call,
    // and concurrent analyses of one group coalesce onto one walk. The key and
    // value shape match `useGroupMembersCache.fetchMembers` and `GroupOverview` —
    // one `OktaUser[]` per group, default TTL — so members loaded anywhere serve
    // this analysis too. Do not give this key a bespoke TTL or shape.
    //
    // Every membership write invalidates `['groupMembers', groupId]`, and the
    // derived `['memberSource', groupId]` breakdown cascades with it, so the meter
    // above a mutation reflects it immediately.
    const walk = ({ setPartial }: FetchFlight<OktaUser[]>) =>
      // `memberCount` rides in free on the groups listing's `expand=stats`, so
      // the walk's page count is known without spending a probe request. An unread
      // count (`null`) prices nothing up front — the walk declares its floor instead.
      getAllGroupMembers(group.id, {
        memberCount: group.memberCount ?? undefined,
        onPage: setPartial,
      });

    Promise.all([readCurrentRoster(membersKey, walk), getGroupRulesForGroup(group.id)])
      .then(([members, rules]) => {
        if (runId !== runIdRef.current) return;
        lastRulesRef.current = rules;
        const summary = summarizeMemberSources(
          { id: group.id, name: group.name, type: group.type },
          members,
          rules,
        );
        setBreakdown(summary);
        // Not banked in `memberSourceCache`: that cache serves the groups list's
        // compact row meters, which have no use for a per-user map, and keeping it
        // out holds the cached payload to four counters per group.
        setMemberSourceIndex(
          buildMemberSourceIndex(
            { id: group.id, name: group.name, type: group.type },
            members,
            rules,
          ),
        );
        // Bank it for the session: the groups list renders this split in each
        // row's compact meter, and must never pay for it itself.
        writeMemberSource(group.id, summary);
        stopStream();
        setMemberStatus('done');
      })
      .catch((err) => {
        if (runId !== runIdRef.current) return;
        log.error('Failed to analyze members', { code: readFailureOf(err).code });
        stopStream();
        setMemberFailure(readFailureOf(err));
        setMemberStatus('error');
      });
  }, [group, getAllGroupMembers, getGroupRulesForGroup, stopStream]);

  /**
   * Recompute the split from a roster that just changed, without touching Okta.
   * `summarizeMemberSources` is pure and the last analysis's rules are still in
   * hand, so the corrected answer costs no request. A no-op before any analysis has
   * run.
   *
   * @param members - The group's roster after the write.
   */
  const resummarize = useCallback(
    (members: OktaUser[]) => {
      const rules = lastRulesRef.current;
      if (!group || !rules) return;
      const summary = summarizeMemberSources(
        { id: group.id, name: group.name, type: group.type },
        members,
        rules,
      );
      setBreakdown(summary);
      setMemberSourceIndex(
        buildMemberSourceIndex(
          { id: group.id, name: group.name, type: group.type },
          members,
          rules,
        ),
      );
      // Keep the banked copy in step, so the groups list's compact meter does not
      // contradict the detail view it was opened from.
      writeMemberSource(group.id, summary);
    },
    [group],
  );

  const close = useCallback(() => {
    runIdRef.current++;
    stopStream();
    setGroup(null);
    setFeedingRules([]);
    setMemberSourceIndex(null);
    setRulesStatus('idle');
    setBreakdown(null);
    setMemberStatus('idle');
    setRulesFailure(null);
    setMemberFailure(null);
    lastRulesRef.current = null;
  }, [stopStream]);

  return {
    group,
    feedingRules,
    rulesStatus,
    breakdown,
    memberStatus,
    memberSourceIndex,
    provisionalRoster,
    rulesFailure,
    memberFailure,
    open,
    refreshRules,
    analyzeMembers,
    resummarize,
    close,
  };
}
