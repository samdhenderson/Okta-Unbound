/**
 * @module sidepanel/hooks/useBlastRadius
 * @description React wrapper around the pure blast-radius engine — "if I save
 * this profile edit, what happens to this user's group access?"
 *
 * The engine (`shared/membership/blastRadius`) is pure and issues no Okta
 * request; the only I/O is one memoised read of the org snapshot's group names.
 * `analyze()` is the sole trigger — nothing recomputes on render or keystroke —
 * and a report is valid for exactly the draft and the user it was computed from,
 * so callers `reset()` on every draft change and the hook retracts on its own
 * when the subject user changes.
 *
 * Drafts, rule names, group names and expressions are PII and tenant data: only
 * counts and the report status are ever logged.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeBlastRadius, draftedUser } from '../../shared/membership/blastRadius';
import { groupContextOf } from '../../shared/membership/groupContext';
import type { RuleGroupContext } from '../../shared/ruleEvaluator';
import type {
  BlastRadiusReport,
  RuleInventoryState,
} from '../../shared/membership/blastRadiusTypes';
import type { GroupMembership, OktaUser } from '../../shared/types';
import { createLogger } from '../../shared/utils/logger';
import { loadCachedGroupNames } from './fetchGroupRulesRequest';

const log = createLogger('BlastRadius');

/**
 * The resting report: nothing has been asked, so nothing is claimed. One frozen
 * constant, so `setReport(NOT_COMPUTED)` on an already-reset hook bails out of
 * the re-render.
 */
const NOT_COMPUTED: BlastRadiusReport = Object.freeze({
  status: 'not-computed',
  groups: [],
  rules: [],
  counts: { added: 0, removed: 0, notPredicted: 0, starts: 0, stops: 0, undetermined: 0 },
  cascades: [],
}) as BlastRadiusReport;

/** The stored report, tagged with the user it is an answer about. */
interface ReportState {
  /** `user.id` at the moment the report was committed; `null` when there is none. */
  readonly userId: string | null;
  /** The committed report. */
  readonly report: BlastRadiusReport;
  /**
   * The org's group id → name map as of the commit. In state, not only in
   * `groupNamesRef`, because rule rows render `isMemberOfGroup("00g…")` and a
   * ref cannot feed a render.
   */
  readonly groupNames: ReadonlyMap<string, string>;
  /**
   * The post-draft user the report is an answer about, committed in the same
   * object as the report so a clause-level explanation cannot drift out of step
   * with the verdict it sits under.
   */
  readonly drafted: OktaUser | null;
  /**
   * The user's complete group list, as the `isMemberOf*` clauses are answered
   * from. Committed with the report so the ledger cannot disagree with it.
   */
  readonly groupContext: RuleGroupContext;
}

/** The resting state. One shared instance, so `setState(IDLE)` on an idle hook bails out. */
const IDLE: ReportState = {
  userId: null,
  report: NOT_COMPUTED,
  groupNames: new Map(),
  drafted: null,
  groupContext: [],
};

/** What {@link useBlastRadius} needs to answer a question about an edit. */
export interface UseBlastRadiusOptions {
  /**
   * The user as Okta currently holds them, before the edit. `null` makes
   * `analyze` a no-op that leaves the report at `not-computed`.
   */
  user: OktaUser | null;
  /**
   * The user's **COMPLETE** membership list. It becomes the context every
   * `isMemberOf*` clause is answered from, and that answer is two-valued over
   * the list given — a partial list turns every omitted group into a confident
   * `false`.
   */
  memberships: readonly GroupMembership[];
  /**
   * The org's rule inventory, three-state. `unresolved` yields a `not-computed`
   * report (nothing may be concluded *and* nothing may be reported);
   * `unavailable` yields an `unavailable` one, which is itself a finding.
   */
  rules: RuleInventoryState;
  /**
   * The connected org's origin, which the snapshot's group names are scoped by.
   * Absent, every group label falls back to its id.
   */
  oktaOrigin?: string | null;
}

/** The report, and the two controls that decide when it exists. */
export interface UseBlastRadiusReturn {
  /**
   * The current report. `status: 'not-computed'` until `analyze()` has produced
   * one, and again after every `reset()`.
   */
  report: BlastRadiusReport;
  /**
   * Run the engine against a proposed patch (attribute name → raw value, merged
   * over `user.profile`; a key present with `undefined` means "clear it").
   * Fire-and-forget; a later call supersedes any run still in flight. The draft
   * is PII — never log it.
   */
  analyze: (draft: Readonly<Record<string, unknown>>) => void;
  /**
   * Retract the report back to `not-computed`. Call it whenever the draft
   * changes — a stale report is indistinguishable from a fresh one on screen.
   */
  reset: () => void;
  /** Whether a run is in flight — true only across the group-name cache read. */
  isAnalyzing: boolean;
  /**
   * Names a group id from the snapshot this report was computed with, so a rule
   * row can print `isMemberOfGroup("00g…")` as the group. `undefined` for an id
   * the snapshot does not hold, and for every id before a report exists.
   */
  resolveGroupName: (groupId: string) => string | undefined;
  /**
   * The post-draft user this report is about, or `null` before one is computed.
   * Retracted with the report and scoped to the same subject check.
   */
  drafted: OktaUser | null;
  /**
   * The complete group list the report's `isMemberOf*` answers came from. Empty
   * before a report exists — omit it downstream rather than pass a subset.
   */
  groupContext: RuleGroupContext;
}

/**
 * Hold a blast-radius report for one user's proposed profile edit.
 *
 * @example
 * ```tsx
 * const { report, analyze, reset, isAnalyzing } = useBlastRadius({
 *   user,
 *   memberships,
 *   rules: ruleInventory,
 * });
 *
 * // The draft moved, so the last answer is no longer about it.
 * useEffect(() => reset(), [draft, reset]);
 *
 * <Button onClick={() => analyze(draft)} loading={isAnalyzing}>Check impact</Button>
 * <BlastRadiusReportView report={report} />
 * ```
 */
export function useBlastRadius({
  user,
  memberships,
  rules,
  oktaOrigin,
}: UseBlastRadiusOptions): UseBlastRadiusReturn {
  const [state, setState] = useState<ReportState>(IDLE);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // One snapshot read for the life of the hook, keyed by the origin it was read
  // for so a memo outliving an org change cannot label this org's ids with the
  // previous org's names.
  const groupNamesRef = useRef<{
    origin: string | null | undefined;
    names: ReadonlyMap<string, string>;
  } | null>(null);
  const mountedRef = useRef(true);
  // Monotonic run token: a run whose token has been superseded never commits.
  const runIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    setState(IDLE);
    setIsAnalyzing(false);
  }, []);

  // Derived during render, not cleared in an effect: an effect would show the
  // previous user's report for one frame.
  const currentUserId = user?.id ?? null;
  const report = state.userId === currentUserId ? state.report : NOT_COMPUTED;

  // Names, draft and context are gated on the same subject check as the report.
  const committedNames = state.userId === currentUserId ? state.groupNames : undefined;
  const drafted = state.userId === currentUserId ? state.drafted : null;
  const groupContext = state.userId === currentUserId ? state.groupContext : [];
  const resolveGroupName = useCallback(
    (groupId: string) => committedNames?.get(groupId),
    [committedNames],
  );

  const analyze = useCallback(
    (draft: Readonly<Record<string, unknown>>) => {
      if (!user) {
        reset();
        return;
      }

      runIdRef.current += 1;
      const runId = runIdRef.current;
      setIsAnalyzing(true);

      void (async () => {
        const memo = groupNamesRef.current;
        let groupNames = memo && memo.origin === oktaOrigin ? memo.names : undefined;
        if (!groupNames) {
          groupNames = await loadCachedGroupNames(oktaOrigin);
          groupNamesRef.current = { origin: oktaOrigin, names: groupNames };
        }
        if (!mountedRef.current || runIdRef.current !== runId) return;

        const next = analyzeBlastRadius({ user, draft, memberships, rules, groupNames });
        setState({
          userId: user.id,
          report: next,
          groupNames,
          // The same two inputs the engine just judged against.
          drafted: draftedUser(user, draft),
          groupContext: groupContextOf(memberships),
        });
        setIsAnalyzing(false);
        // Counts and the status enum only — never a name, an expression, or a
        // drafted value.
        log.debug('Analyzed', next.status, next.counts);
      })();
    },
    [user, memberships, rules, oktaOrigin, reset],
  );

  return { report, analyze, reset, isAnalyzing, resolveGroupName, drafted, groupContext };
}
