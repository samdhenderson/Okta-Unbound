/**
 * @module sidepanel/hooks/useQualificationSubject
 * @description Hold one user as a qualification subject (the validated user plus their
 * complete group list) for a rung that browses something else.
 *
 * @remarks
 * - The subject belongs to the rung identity that asked for it (`scopeKey`: the rule id, the
 *   group id) and is retracted, not cleared, when that identity changes. The retraction is
 *   derived during render, so a stale subject never survives a frame (the `useBlastRadius`
 *   shape).
 * - A run whose token has been superseded never commits, so a slow load for the previous user
 *   cannot land on the next.
 * - `groupContext` is computed once at commit and stored beside the user, so the ledger and
 *   the headline are answered over the same list.
 * - Logs identifiers and outcomes only.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { OktaGroup, OktaUser } from '../../shared/types';
import type { RuleGroupContext } from '../../shared/ruleEvaluator';
import { groupContextOfGroups } from '../../shared/membership/groupContext';
import { createLogger } from '../../shared/utils/logger';
import type { ReadFailure } from '../../shared/readFailure';
import { useOktaApi } from './useOktaApi';
import type { QualificationSubjectFailure } from './useOktaApi/qualificationSubject';

const log = createLogger('useQualificationSubject');

/** Where the subject load stands. Never a partial subject. */
export type QualificationSubjectState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading'; readonly userId: string }
  | {
      readonly status: 'loaded';
      readonly userId: string;
      readonly user: OktaUser;
      readonly groups: readonly OktaGroup[];
      /** The complete list, in the evaluator's shape. */
      readonly groupContext: RuleGroupContext;
    }
  | {
      readonly status: 'failed';
      readonly userId: string;
      readonly reason: QualificationSubjectFailure | 'no-tab';
      /** Why it failed, as a reason code: what the status line renders. */
      readonly failure: ReadFailure;
    };

/** Options for {@link useQualificationSubject}. */
export interface UseQualificationSubjectOptions {
  /** The tab whose content script serves the two requests; `null` when none. */
  targetTabId: number | null;
  /**
   * The rung identity this subject belongs to. A change retracts the subject
   * in the same render, so nothing about the previous rule or group survives.
   */
  scopeKey: string | null;
}

/** What {@link useQualificationSubject} returns. */
export interface UseQualificationSubjectReturn {
  state: QualificationSubjectState;
  /** Load a user as the subject. A later call supersedes one still in flight. */
  load: (userId: string) => void;
  /** Back to `idle`. */
  clear: () => void;
  /** Load the failed subject again; a no-op unless the state is `failed`. */
  retry: () => void;
}

const IDLE = { scopeKey: null, state: { status: 'idle' } } as const;

interface Held {
  readonly scopeKey: string | null;
  readonly state: QualificationSubjectState;
}

/**
 * Hold a qualification subject for one rung identity.
 *
 * @example
 * ```tsx
 * const subject = useQualificationSubject({ targetTabId, scopeKey: rule.id });
 * <UserPickerModal onSelect={(user) => subject.load(user.id)} />
 * {subject.state.status === 'loaded' && <RuleUserReport … />}
 * ```
 */
export function useQualificationSubject({
  targetTabId,
  scopeKey,
}: UseQualificationSubjectOptions): UseQualificationSubjectReturn {
  const { loadQualificationSubject } = useOktaApi({ targetTabId });
  const [held, setHeld] = useState<Held>(IDLE);
  const mountedRef = useRef(true);
  // Monotonic run token: a run whose token has been superseded never commits.
  const runIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Retracted during render, not in an effect: an effect would show the
  // previous rung's subject for one frame.
  const state: QualificationSubjectState = held.scopeKey === scopeKey ? held.state : IDLE.state;

  const clear = useCallback(() => {
    runIdRef.current += 1;
    setHeld(IDLE);
  }, []);

  const load = useCallback(
    (userId: string) => {
      runIdRef.current += 1;
      const runId = runIdRef.current;

      if (targetTabId === null) {
        setHeld({
          scopeKey,
          state: { status: 'failed', userId, reason: 'no-tab', failure: { code: 'no-tab' } },
        });
        return;
      }

      setHeld({ scopeKey, state: { status: 'loading', userId } });

      void (async () => {
        const result = await loadQualificationSubject(userId);
        if (!mountedRef.current || runIdRef.current !== runId) return;

        if (!result.ok) {
          log.debug('Subject failed', { userId, reason: result.reason });
          setHeld({
            scopeKey,
            state: { status: 'failed', userId, reason: result.reason, failure: result.failure },
          });
          return;
        }

        log.debug('Subject loaded', { userId, groupCount: result.groups.length });
        setHeld({
          scopeKey,
          state: {
            status: 'loaded',
            userId,
            user: result.user,
            groups: result.groups,
            groupContext: groupContextOfGroups(result.groups),
          },
        });
      })();
    },
    [loadQualificationSubject, scopeKey, targetTabId],
  );

  const failedUserId = state.status === 'failed' ? state.userId : null;
  const retry = useCallback(() => {
    if (failedUserId !== null) load(failedUserId);
  }, [failedUserId, load]);

  return { state, load, clear, retry };
}
