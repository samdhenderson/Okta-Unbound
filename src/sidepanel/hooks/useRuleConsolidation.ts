/**
 * @module sidepanel/hooks/useRuleConsolidation
 * @description Drives the rule-consolidation flow.
 *
 * Okta only sets a rule's target groups at creation, so both supported operations —
 * "add a target group" and "merge identical-condition rules" — reduce to the same safe
 * sequence: create a replacement rule carrying the union of target groups, activate it
 * if any source was active, and only then retire (delete) the sources. If create or
 * activate fails, no source is touched.
 *
 * Every run is audited. An unresolvable actor is recorded as `performedBy: null` /
 * `actorResolution: 'unavailable'` and never as a placeholder identity
 * (`D-013`/`D-013b`), surfaced as {@link UseRuleConsolidationReturn.actorNotice} while
 * the run proceeds (`D-013c`), and the retired rules' definitions are captured for undo.
 *
 * Invalidating the org-wide rules snapshot belongs to each write and lives in
 * {@link module:hooks/useOktaApi/ruleWrites}, which drops it as soon as the create
 * `POST` returns — before any step that can abort (`D-089`) — and again on each retire.
 */

import { useCallback, useState } from 'react';
import type {
  FormattedRule,
  OktaGroupRule,
  AuditLogEntry,
  GroupRuleStatus,
} from '../../shared/types';
import type { RetiredRuleSnapshot } from '../../shared/undoTypes';
import type { AlertMessageData } from '../components/shared/AlertMessage';
import { useOktaApi } from './useOktaApi';
import { useActorNotice } from './useActorNotice';
import { logAction } from '../../shared/undoManager';
import { auditStore } from '../../shared/storage/auditStore';
import {
  buildConsolidatedRulePayload,
  consolidatedRuleName,
  haveIdenticalConditions,
  unionTargetGroups,
} from '../../shared/rules/consolidation';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('useRuleConsolidation');

/** Lifecycle of the consolidation flow. */
export type ConsolidationPhase =
  'idle' | 'loading' | 'select' | 'preview' | 'running' | 'done' | 'error';

/** What is being consolidated. */
export type ConsolidationMode = 'add-target' | 'merge';

/** A source rule that will be retired, shown in the preview. */
export interface RetireRuleRef {
  id: string;
  name: string;
  /**
   * Carries Okta's full status vocabulary, including `INVALID`: a rule that can no
   * longer be evaluated is still one the admin may want to retire (`D-085`).
   */
  status: GroupRuleStatus;
}

/** The structural preview of the resulting consolidated rule. */
export interface ConsolidationPreview {
  mode: ConsolidationMode;
  /** Name of the rule being consolidated from (base). */
  baseName: string;
  /** The consolidated rule's resulting name. */
  resultingName: string;
  /** Target group ids the consolidated rule will carry. */
  resultingGroupIds: string[];
  /** Group ids being added relative to the base rule (add-target only). */
  addedGroupIds: string[];
  /** Display names for `addedGroupIds`, if known. */
  addedGroupNames: string[];
  /** Source rules that will be deleted after the new rule is live. */
  retireRules: RetireRuleRef[];
  /** Whether the new rule will be activated (a source was active). */
  willActivate: boolean;
}

/** Outcome of a consolidation run. */
export interface ConsolidationResult {
  createdRuleId: string;
  createdRuleName: string;
  retired: number;
  retireFailed: number;
}

/** Options for {@link useRuleConsolidation}. */
interface UseRuleConsolidationOptions {
  targetTabId?: number;
  /** Reload the rule list after a run. */
  reload: () => Promise<void>;
  /** Surface an error message in the tab. */
  onError: (message: string) => void;
}

/** Return shape of {@link useRuleConsolidation}. */
export interface UseRuleConsolidationReturn {
  phase: ConsolidationPhase;
  preview: ConsolidationPreview | null;
  result: ConsolidationResult | null;
  error: string | null;
  /**
   * Non-blocking notice shown when the run could not name the acting admin, or
   * `null` when it could. The consolidation runs either way (`D-013c`).
   */
  actorNotice: AlertMessageData | null;
  /** Dismiss {@link UseRuleConsolidationReturn.actorNotice}. */
  dismissActorNotice: () => void;
  /** Open the "add target group" flow for a rule (loads its raw form). */
  openAddTarget: (rule: FormattedRule) => void;
  /** Choose the group to add (add-target flow), computing the preview. */
  chooseGroup: (groupId: string, groupName: string) => void;
  /**
   * Open the "merge identical rules" flow for a cluster (base + all sources).
   * Re-reads every member raw and refuses — before any write — unless all of them
   * still share identical conditions; the union of target groups comes from
   * those fresh reads, not from the list the cluster was detected in.
   */
  openMerge: (baseRuleId: string, cluster: RetireRuleRef[]) => void;
  /** Execute the previewed consolidation. */
  execute: () => Promise<void>;
  /** Close + reset. */
  close: () => void;
}

/** Manage the rule-consolidation wizard (add-target / merge). */
export function useRuleConsolidation({
  targetTabId,
  reload,
  onError,
}: UseRuleConsolidationOptions): UseRuleConsolidationReturn {
  const api = useOktaApi({ targetTabId: targetTabId ?? null });
  const {
    getRawGroupRule,
    createGroupRule,
    deleteGroupRule,
    activateGroupRule,
    deactivateGroupRule,
    getCurrentUser,
    runOperation,
  } = api;
  const { actorNotice, noteActor, dismissActorNotice } = useActorNotice();

  const [phase, setPhase] = useState<ConsolidationPhase>('idle');
  const [baseRule, setBaseRule] = useState<OktaGroupRule | null>(null);
  const [preview, setPreview] = useState<ConsolidationPreview | null>(null);
  const [result, setResult] = useState<ConsolidationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openAddTarget = useCallback(
    (rule: FormattedRule) => {
      setPhase('loading');
      setPreview(null);
      setResult(null);
      setError(null);
      getRawGroupRule(rule.id)
        .then((raw) => {
          if (!raw) {
            setError('Could not load the rule to consolidate.');
            setPhase('error');
            return;
          }
          setBaseRule(raw);
          setPhase('select');
        })
        .catch((err) => {
          log.error('Failed to load rule:', err);
          setError(err instanceof Error ? err.message : 'Failed to load rule');
          setPhase('error');
        });
    },
    [getRawGroupRule],
  );

  const chooseGroup = useCallback(
    (groupId: string, groupName: string) => {
      if (!baseRule) return;
      const resultingGroupIds = unionTargetGroups(baseRule, [groupId]);
      setPreview({
        mode: 'add-target',
        baseName: baseRule.name,
        resultingName: consolidatedRuleName(baseRule.name),
        resultingGroupIds,
        addedGroupIds: [groupId],
        addedGroupNames: [groupName],
        retireRules: [{ id: baseRule.id, name: baseRule.name, status: baseRule.status }],
        willActivate: baseRule.status === 'ACTIVE',
      });
      setPhase('preview');
    },
    [baseRule],
  );

  const openMerge = useCallback(
    (baseRuleId: string, cluster: RetireRuleRef[]) => {
      setPhase('loading');
      setPreview(null);
      setResult(null);
      setError(null);
      const loadAndVerify = async () => {
        const raws = new Map<string, OktaGroupRule>();
        await runOperation('Re-read rules before merge', cluster, async (ref) => {
          const raw = await getRawGroupRule(ref.id);
          if (raw) raws.set(ref.id, raw);
        });
        const sources = cluster.flatMap((ref) => raws.get(ref.id) ?? []);
        const unread = cluster.length - sources.length;
        const base = raws.get(baseRuleId);
        if (unread > 0 || !base) {
          setError(
            unread > 0
              ? `Could not load ${unread} of the ${cluster.length} rules to merge, so nothing was changed.`
              : 'The primary rule is not part of this set, so nothing was changed.',
          );
          setPhase('error');
          return;
        }
        // The list these rules were clustered from carries no `people.groups.include`
        // and may be stale; only the fresh raw reads decide whether merging is safe.
        if (!haveIdenticalConditions(sources)) {
          setError(
            'These rules no longer share an identical condition and the same exclusions, so merging them would change who is matched. Nothing was changed.',
          );
          setPhase('error');
          return;
        }
        const resultingGroupIds = [
          ...new Set(sources.flatMap((raw) => raw.actions?.assignUserToGroups?.groupIds ?? [])),
        ];
        setBaseRule(base);
        setPreview({
          mode: 'merge',
          baseName: base.name,
          resultingName: consolidatedRuleName(base.name),
          resultingGroupIds,
          addedGroupIds: [],
          addedGroupNames: [],
          retireRules: sources.map((raw) => ({ id: raw.id, name: raw.name, status: raw.status })),
          willActivate: sources.some((raw) => raw.status === 'ACTIVE'),
        });
        setPhase('preview');
      };
      loadAndVerify().catch((err) => {
        log.error('Failed to load the rules to merge:', err);
        setError(err instanceof Error ? err.message : 'Failed to load rule');
        setPhase('error');
      });
    },
    [getRawGroupRule, runOperation],
  );

  const execute = useCallback(async () => {
    if (!baseRule || !preview) return;
    setPhase('running');
    setError(null);
    const startTime = Date.now();

    // Resolve the signed-in admin for audit attribution: one validated, per-tab-cached
    // `/api/v1/users/me` lookup that reports failure as `kind: 'unavailable'` rather
    // than inventing an identity.
    const actor = await getCurrentUser();
    // Tell the admin their identity could not be confirmed, then carry on: the
    // notice is informational and never gates the writes below (`D-013c`).
    noteActor(actor);

    try {
      // 1) Create the consolidated rule (INACTIVE). Nothing is retired if this fails.
      const addGroupIds =
        preview.mode === 'add-target' ? preview.addedGroupIds : preview.resultingGroupIds; // merge: union (dedup handled by builder)
      const payload = buildConsolidatedRulePayload(baseRule, addGroupIds);
      const created = await createGroupRule(payload);
      if (!created.success || !created.rule) {
        onError(created.error || 'Failed to create the consolidated rule');
        setError(created.error || 'Failed to create the consolidated rule');
        setPhase('error');
        return;
      }

      // The org-wide rule snapshot was dropped by the create itself, so it is already
      // gone before the steps below that can abort the run.

      // 2) Activate it if any source was active. Abort before deleting on failure.
      if (preview.willActivate) {
        const activated = await activateGroupRule(created.rule.id);
        if (activated.kind !== 'done') {
          const msg = `Created "${created.rule.name}" but could not activate it; source rules left untouched.`;
          onError(activated.error || msg);
          setError(activated.error || msg);
          setPhase('error');
          return;
        }
      }

      // 3) Retire (deactivate then delete) each source rule, capturing a snapshot.
      const retiredSnapshots: RetiredRuleSnapshot[] = [];
      let retired = 0;
      let retireFailed = 0;
      for (const ref of preview.retireRules) {
        const raw = ref.id === baseRule.id ? baseRule : await getRawGroupRule(ref.id);
        if (ref.status === 'ACTIVE') {
          await deactivateGroupRule(ref.id);
        }
        const del = await deleteGroupRule(ref.id);
        if (del.kind === 'done') {
          retired++;
          if (raw) {
            retiredSnapshots.push({
              id: raw.id,
              name: raw.name,
              expression: raw.conditions?.expression?.value ?? '',
              groupIds: raw.actions?.assignUserToGroups?.groupIds ?? [],
            });
          }
        } else {
          retireFailed++;
        }
      }

      // 4) Audit + undo (captures retired definitions for restore).
      await logAction(
        `Consolidated ${preview.retireRules.length} rule${preview.retireRules.length === 1 ? '' : 's'} into ${created.rule.name}`,
        {
          type: 'CONSOLIDATE_RULE',
          createdRuleId: created.rule.id,
          createdRuleName: created.rule.name,
          createdGroupIds: preview.resultingGroupIds,
          retiredRules: retiredSnapshots,
        },
      );
      const auditEntry: AuditLogEntry = {
        id: crypto.randomUUID(),
        timestamp: new Date(),
        action: 'activate_rule',
        groupId: preview.resultingGroupIds[0] || 'multiple',
        groupName: created.rule.name,
        performedBy: actor.kind === 'resolved' ? actor.email : null,
        actorResolution: actor.kind === 'resolved' ? 'resolved' : 'unavailable',
        affectedUsers: [],
        result: retireFailed === 0 ? 'success' : 'partial',
        details: {
          usersSucceeded: retired,
          usersFailed: retireFailed,
          apiRequestCount: 2 + preview.retireRules.length,
          durationMs: Date.now() - startTime,
        },
      };
      auditStore.logOperation(auditEntry).catch((e) => log.error('audit failed', e));

      setResult({
        createdRuleId: created.rule.id,
        createdRuleName: created.rule.name,
        retired,
        retireFailed,
      });
      setPhase('done');
      await reload();
    } catch (err) {
      log.error('Consolidation failed:', err);
      const msg = err instanceof Error ? err.message : 'Consolidation failed';
      onError(msg);
      setError(msg);
      setPhase('error');
    }
  }, [
    baseRule,
    preview,
    createGroupRule,
    activateGroupRule,
    deactivateGroupRule,
    deleteGroupRule,
    getRawGroupRule,
    getCurrentUser,
    noteActor,
    onError,
    reload,
  ]);

  const close = useCallback(() => {
    setPhase('idle');
    setBaseRule(null);
    setPreview(null);
    setResult(null);
    setError(null);
    dismissActorNotice();
  }, [dismissActorNotice]);

  return {
    phase,
    preview,
    result,
    error,
    actorNotice,
    dismissActorNotice,
    openAddTarget,
    chooseGroup,
    openMerge,
    execute,
    close,
  };
}
