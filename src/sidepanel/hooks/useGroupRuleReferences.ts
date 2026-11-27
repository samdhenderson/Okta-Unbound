/**
 * @module sidepanel/hooks/useGroupRuleReferences
 * @description Loads the rules that *reference* a group in their condition expression.
 *
 * The second rule axis (see `shared/rules/groupRuleIndex`): a rule can **assign
 * into** a group (`assignUserToGroups`, resolved by
 * {@link sidepanel/hooks/useGroupSource.useGroupSource}) or merely **consult**
 * it in its condition (`isMemberOfAnyGroup("…")`). The Group Detail view lists
 * the two apart, and this hook owns the second list.
 *
 * Cost: at most one org-wide rules listing via `getOrgGroupRules`, never
 * one request per group. Read-only.
 */

import { useCallback, useRef, useState } from 'react';
import { useOwedLoad } from './useOwedLoad';
import { useReloadAfterSignIn } from './useReloadAfterSignIn';
import { useOktaApi } from './useOktaApi';
import { extractReferencedGroupIds } from '../../shared/rules/groupRuleIndex';
import { createLogger } from '../../shared/utils/logger';
import { readFailureOf, type ReadFailure } from '../../shared/readFailure';
import type { SourceStatus } from './useGroupSource';
import type { FormattedRule } from '../../shared/types';

const log = createLogger('useGroupRuleReferences');

/**
 * A rule that names the group in its condition. The full display model, not a
 * narrowing of it — as with
 * {@link module:sidepanel/hooks/useGroupSource.FeedingRule}.
 */
export type ReferencingRule = FormattedRule;

/** Return shape of {@link useGroupRuleReferences}. */
export interface UseGroupRuleReferencesReturn {
  /** Rules whose condition expression references the group by id. */
  rules: ReferencingRule[];
  /** Async status of the org-wide rules load backing the list. */
  status: SourceStatus;
  /** Why the rules listing could not be loaded, or `null`. */
  failure: ReadFailure | null;
  /**
   * Re-run the reference resolution for the group currently held, ignoring the
   * once-per-input latch that governs the automatic load. The only re-run this
   * hook exposes; a warm `RulesCache` serves it without a request.
   */
  reload: () => void;
}

/**
 * Resolve the rules that consult a group in their condition expression.
 *
 * Only id-taking membership functions count — `isMemberOfGroup(...)` and
 * `isMemberOfAnyGroup(...)`. Name-based variants
 * (`isMemberOfGroupName`, `…NameStartsWith`, …) are deliberately **not** matched,
 * because a name can resolve to groups from other sources; UI copy must not claim
 * the list is exhaustive.
 *
 * @param groupId - Group to look up.
 * @param targetTabId - Connected Okta tab id (the load no-ops when absent).
 * @param enabled - Whether the hosting tab is the visible one. The Group Detail
 *   view stays mounted while another top-level tab is selected, and a new
 *   `targetTabId` re-arms the load — so while this is `false` the load is
 *   **deferred, not dropped**, and runs once the view is on screen again.
 *   Defaults to `true`.
 * @returns The referencing rules plus the load status/error.
 */
export function useGroupRuleReferences(
  groupId: string,
  targetTabId?: number,
  enabled = true,
): UseGroupRuleReferencesReturn {
  const api = useOktaApi({ targetTabId: targetTabId ?? null });
  const { getOrgGroupRules } = api;

  const [rules, setRules] = useState<ReferencingRule[]>([]);
  const [status, setStatus] = useState<SourceStatus>('loading');
  const [failure, setFailure] = useState<ReadFailure | null>(null);

  // Guards a stale load (the view switched groups mid-flight) from writing state.
  const runIdRef = useRef(0);

  // Reset to loading during render when the group changes, so the caller never
  // paints one group's rules under another group's heading. An effect would
  // flash the stale list and trip `react-hooks/set-state-in-effect`.
  const [lastGroupId, setLastGroupId] = useState(groupId);
  if (groupId !== lastGroupId) {
    setLastGroupId(groupId);
    setRules([]);
    setStatus('loading');
    setFailure(null);
  }

  /**
   * Resolve the referencing rules for `groupId`. Shared by the owed automatic
   * load and by {@link UseGroupRuleReferencesReturn.reload}, so the manual path
   * can never drift from the automatic one.
   */
  const load = useCallback(() => {
    const runId = ++runIdRef.current;
    setStatus('loading');
    setFailure(null);

    getOrgGroupRules()
      .then((all) => {
        if (runId !== runIdRef.current) return;
        setRules(
          all.filter((rule) =>
            extractReferencedGroupIds(rule.conditionExpression).includes(groupId),
          ),
        );
        setStatus('done');
      })
      .catch((err) => {
        if (runId !== runIdRef.current) return;
        // Throws: the org-rules read; its message can be Okta's errorSummary, so the
        // section renders the reason code, never the message. Fixed string only (D-187).
        log.error('Failed to load referencing rules');
        setFailure(readFailureOf(err));
        setStatus('error');
      });
  }, [groupId, getOrgGroupRules]);

  // A load is owed whenever the group or the API target changes, and is paid the
  // next time the view is visible.
  useOwedLoad(targetTabId == null ? groupId : `${targetTabId}:${groupId}`, enabled, load);
  // A read the 401 interrupted reloads once when the session is back (ADR-0028).
  useReloadAfterSignIn(failure, load, enabled);

  return { rules, status, failure, reload: load };
}
