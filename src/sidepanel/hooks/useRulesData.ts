/**
 * @module sidepanel/hooks/useRulesData
 * @description Owns the Rules tab's rule list, stats, and load pipeline.
 *
 * @remarks
 * - Holds the loaded rules, aggregate stats, API-cost and last-fetch metadata, and the loading
 *   flag. It exposes `loadRules(force)` plus a `hydrate` the tab uses to restore persisted
 *   state on mount.
 * - Every read goes through the panel's one org-rules source,
 *   `fetchGroupRulesRequest.loadOrgRules`: the org snapshot's `rules` collection when it can
 *   answer, otherwise one walk shared with every other rules reader for the org.
 * - The hook also watches the snapshot through `useOrgSnapshot`, so a background walk that
 *   lands while the tab is open repaints the list without a request.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormattedRule, OktaGroupRule, RuleStats } from '../../shared/types';
import { useProgress } from '../contexts/ProgressContext';
import { createLogger } from '../../shared/utils/logger';
import { useOktaApi } from './useOktaApi';
import { useOrgSnapshot } from '../cache/useOrgSnapshot';
import { readFailureOf, type ReadFailure } from '../../shared/readFailure';
import { loadOrgRules, snapshotRulesCurrent, type OrgRulesRead } from './fetchGroupRulesRequest';

const log = createLogger('RulesTab');

/** The zeroed stats object, the default before anything has loaded. */
const EMPTY_STATS: RuleStats = { total: 0, active: 0, inactive: 0, conflicts: 0 };

/** State restored from persistence on mount (persisted fields may be null). */
export interface RulesDataSnapshot {
  rules?: FormattedRule[] | null;
  stats?: RuleStats | null;
  lastFetchTime?: string | null;
}

/** Options for {@link useRulesData}. */
interface UseRulesDataOptions {
  /** Connected Okta tab id; loading errors when absent. */
  targetTabId?: number;
  /** Surface an error message in the tab's banner. */
  onError: (message: string) => void;
  /**
   * The connected org's origin. Scopes the snapshot read and the shared walk; the
   * names labelling referenced group ids come from the same origin's snapshot.
   */
  oktaOrigin?: string | null;
  /**
   * Whether the tab is on screen. A hidden tab neither repaints from the snapshot
   * nor drives a sync, because tabs stay mounted.
   */
  isActive?: boolean;
}

/** Return shape of {@link useRulesData}. */
interface UseRulesDataReturn {
  rules: FormattedRule[];
  stats: RuleStats;
  /** API requests the last load cost, or `null` when it is not known. */
  apiCost: number | null;
  lastFetchTime: string | null;
  isLoading: boolean;
  /**
   * Load rules from the org-rules source. `force` means Refresh: a full snapshot
   * sync when the snapshot is what answers, otherwise a fresh walk.
   */
  loadRules: (force?: boolean) => Promise<void>;
  /** Restore persisted rules/stats/last-fetch on mount (no fetch). */
  hydrate: (snapshot: RulesDataSnapshot) => void;
  /**
   * Why the last load failed, as a reason code, or `null`. What the tab renders:
   * `onError`'s message is kept for that channel's other producers.
   */
  loadFailure: ReadFailure | null;
}

/**
 * Manage the Rules tab's data: the rule list, stats, load-cost metadata, and the
 * `loadRules` pipeline over the panel's one org-rules source.
 */
export function useRulesData({
  targetTabId,
  onError,
  oktaOrigin,
  isActive = true,
}: UseRulesDataOptions): UseRulesDataReturn {
  const [rules, setRules] = useState<FormattedRule[]>([]);
  const [stats, setStats] = useState<RuleStats>(EMPTY_STATS);
  const [apiCost, setApiCost] = useState<number | null>(null);
  const [readFailure, setLoadFailure] = useState<ReadFailure | null>(null);
  // A forced re-walk reports through the snapshot hook, whose reason lands a render later.
  const [syncFailed, setSyncFailed] = useState(false);
  const [lastFetchTime, setLastFetchTime] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { startProgress, updateProgress, completeProgress } = useProgress();

  // Own a useOktaApi slice so a fallback walk routes through the scheduler.
  const { makeApiRequest } = useOktaApi({ targetTabId: targetTabId ?? null });

  const snapshot = useOrgSnapshot<OktaGroupRule>('rules', oktaOrigin, targetTabId ?? null, {
    enabled: isActive,
  });
  const { sync: syncSnapshot } = snapshot;
  const snapshotAnswers = Boolean(oktaOrigin) && snapshotRulesCurrent(snapshot);

  // `loadRules` closes the success progress bar on a short delay so the "Loaded N
  // rules" message has time to be read, via a raw `setTimeout` (it fires from an async
  // callback, not in response to a render). The pending-timer ref lets a re-fetch
  // clear a still-pending completion, and `mountedRef` stops the callback from
  // touching context state after unmount.
  const mountedRef = useRef(true);
  const completeProgressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (completeProgressTimerRef.current) {
        clearTimeout(completeProgressTimerRef.current);
        completeProgressTimerRef.current = null;
      }
    };
  }, []);

  const scheduleCompleteProgress = useCallback(
    (delayMs: number) => {
      if (completeProgressTimerRef.current) {
        clearTimeout(completeProgressTimerRef.current);
      }
      completeProgressTimerRef.current = setTimeout(() => {
        completeProgressTimerRef.current = null;
        if (mountedRef.current) completeProgress();
      }, delayMs);
    },
    [completeProgress],
  );

  const hydrate = useCallback((persisted: RulesDataSnapshot) => {
    if (persisted.rules) setRules(persisted.rules);
    if (persisted.stats) setStats(persisted.stats);
    if (persisted.lastFetchTime) setLastFetchTime(persisted.lastFetchTime);
  }, []);

  /** Publish one read from the org-rules source. */
  const adopt = useCallback((read: OrgRulesRead, startedAt: number) => {
    setRules(read.rules);
    setStats(read.stats);
    setLastFetchTime(new Date(read.obtainedAt).toISOString());
    // A walk this load started is one listing; a snapshot read or a walk another
    // reader already paid for costs this load nothing.
    setApiCost(read.source === 'walk' && read.obtainedAt >= startedAt ? 1 : 0);
  }, []);

  const loadRules = useCallback(
    async (force: boolean = false) => {
      if (!targetTabId) {
        onError('No Okta tab connected');
        return;
      }

      setIsLoading(true);
      onError('');
      setLoadFailure(null);
      setSyncFailed(false);
      setApiCost(null);

      try {
        // Total is unknown at this point, so the bar is indeterminate.
        startProgress('Loading Rules', 'Loading group rules...', 1);

        if (force && snapshotAnswers) {
          // Refresh while the snapshot answers means "walk the org again"; the
          // snapshot's re-read repaints the list through the effect below.
          const failure = await syncSnapshot(true);
          if (failure) {
            // `failure` is the sync's message, which can be Okta's text: the
            // reason code (`loadFailure`) is what the banner renders.
            setSyncFailed(true);
            completeProgress();
            return;
          }
          updateProgress(1, 1, 'Rules refreshed');
          scheduleCompleteProgress(1000);
          return;
        }

        const startedAt = Date.now();
        const read = await loadOrgRules(makeApiRequest, oktaOrigin, { force });
        adopt(read, startedAt);
        updateProgress(1, 1, `Loaded ${read.rules.length} rules successfully`);
        log.debug('Loaded rules', { count: read.rules.length, source: read.source });
        // Delay completion so the success message is readable.
        scheduleCompleteProgress(1000);
      } catch (err) {
        // The error's message can be Okta's errorSummary, so only its type reaches
        // the reason code the banner renders; the log gets a fixed string.
        setLoadFailure(readFailureOf(err));
        log.error('Rules load failed');
        completeProgress();
      } finally {
        setIsLoading(false);
      }
    },
    [
      targetTabId,
      onError,
      oktaOrigin,
      makeApiRequest,
      snapshotAnswers,
      syncSnapshot,
      adopt,
      startProgress,
      updateProgress,
      completeProgress,
      scheduleCompleteProgress,
    ],
  );

  // Repaint from the snapshot whenever it answers and its rows move — a background
  // walk landing, or the sync a Refresh asked for. No request: `loadOrgRules` serves
  // the snapshot without one, and shares the join with every other reader.
  useEffect(() => {
    if (!isActive || !snapshotAnswers) return;
    let cancelled = false;
    const startedAt = Date.now();
    loadOrgRules(makeApiRequest, oktaOrigin)
      .then((read) => {
        if (!cancelled) adopt(read, startedAt);
      })
      // Throws: loadOrgRules, the org-rules walk; its message can be Okta's errorSummary. Fixed string only.
      .catch(() => log.error('Rules repaint from the snapshot failed'));
    return () => {
      cancelled = true;
    };
  }, [isActive, snapshotAnswers, snapshot.records, makeApiRequest, oktaOrigin, adopt]);

  const loadFailure = syncFailed ? (snapshot.failure ?? { code: 'unreported' }) : readFailure;
  return { rules, stats, apiCost, lastFetchTime, isLoading, loadRules, hydrate, loadFailure };
}
