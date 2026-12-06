/**
 * @module sidepanel/hooks/useGroupComparisonRun
 * @description Runs one group comparison for the pushed comparison rung: once per set of groups,
 * only while the rung is on screen, with a retry.
 *
 * @remarks
 * - The rung stays mounted under a hidden tab, so the read is owed rather than run while hidden
 *   ({@link useOwedLoad}).
 * - A failed read shows no partial answer: an overlap computed from some groups' members would
 *   understate every figure.
 */
import { useCallback, useState } from 'react';
import { useOwedLoad } from './useOwedLoad';
import type { GroupComparisonResult, GroupSummary, OktaUser } from '../../shared/types';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('GroupComparison');

/** The comparison operation, as `useOktaApi` exposes it. */
export type CompareGroups = (
  groups: Array<{ id: string; name: string }>,
  onProgress?: (current: number, total: number, message?: string) => void,
  memberCache?: Map<string, OktaUser[]>,
) => Promise<GroupComparisonResult>;

/** Where one comparison stands. */
export type GroupComparisonRunState =
  | { status: 'running'; loaded: number; total: number }
  | { status: 'done'; result: GroupComparisonResult }
  | { status: 'failed' };

/** Options for {@link useGroupComparisonRun}. */
export interface UseGroupComparisonRunOptions {
  /** The 2–5 groups to compare, in the order they were picked. */
  groups: GroupSummary[];
  /** `useOktaApi`'s `compareGroups`. */
  compareGroups: CompareGroups;
  /** Members already read this session, keyed by group id; reads land here too. */
  memberCache: Map<string, OktaUser[]>;
  /** `false` while the Groups tab is hidden: the read waits. */
  isActive: boolean;
}

/** What {@link useGroupComparisonRun} returns. */
export interface GroupComparisonRun {
  /** Where the comparison stands. */
  state: GroupComparisonRunState;
  /** Read again after a failure. */
  retry: () => void;
}

/**
 * Compare a set of groups once, when the rung that shows it is on screen.
 *
 * @param options - See {@link UseGroupComparisonRunOptions}.
 */
export function useGroupComparisonRun({
  groups,
  compareGroups,
  memberCache,
  isActive,
}: UseGroupComparisonRunOptions): GroupComparisonRun {
  const key = groups.map((g) => g.id).join(',');
  const [run, setRun] = useState<{ key: string; state: GroupComparisonRunState }>({
    key: '',
    state: { status: 'running', loaded: 0, total: groups.length },
  });
  const [attempt, setAttempt] = useState(0);

  const start = useCallback(() => {
    const total = groups.length;
    setRun({ key, state: { status: 'running', loaded: 0, total } });
    compareGroups(
      groups.map((g) => ({ id: g.id, name: g.name })),
      (current) =>
        setRun((prev) =>
          prev.key === key && prev.state.status === 'running'
            ? { key, state: { status: 'running', loaded: current, total } }
            : prev,
        ),
      memberCache,
    ).then(
      (result) =>
        setRun((prev) => (prev.key === key ? { key, state: { status: 'done', result } } : prev)),
      () => {
        // Identifiers and outcomes only: the error may carry Okta text.
        log.warn('Group comparison failed', { groupCount: total });
        setRun((prev) => (prev.key === key ? { key, state: { status: 'failed' } } : prev));
      },
    );
  }, [key, groups, compareGroups, memberCache]);

  useOwedLoad(groups.length >= 2 ? `${key}#${attempt}` : null, isActive, start);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const state: GroupComparisonRunState =
    run.key === key ? run.state : { status: 'running', loaded: 0, total: groups.length };
  return { state, retry };
}
