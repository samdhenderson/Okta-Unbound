/**
 * @module sidepanel/hooks/useRuleLifecycle
 * @description Activate/deactivate a group rule, with undo + audit logging.
 *
 * Both flows run through one `runLifecycle(ruleId, kind)`: the current-user
 * lookup via the facade's `getCurrentUser()` and the mutation via
 * `activateGroupRule`/`deactivateGroupRule`, both scheduler-routed.
 *
 * Audit attribution is written verbatim — a resolved admin's email, or
 * `performedBy: null` with `actorResolution: 'unavailable'`. There is no
 * placeholder identity, and an unresolved actor never blocks the rule change
 * (`D-013`/`D-013b`); the hook raises
 * {@link UseRuleLifecycleReturn.actorNotice} instead, so the gap is not
 * discovered later in an export (`D-013c`).
 *
 * The write layer drops the org-wide rules snapshot as part of a successful
 * write ({@link module:hooks/useOktaApi/ruleWrites}), so this hook makes no
 * invalidation call of its own.
 */

import { useCallback } from 'react';
import type { FormattedRule, AuditLogEntry } from '../../shared/types';
import type { Actor } from './useOktaApi/core';
import type { AlertMessageData } from '../components/shared/AlertMessage';
import { logAction } from '../../shared/undoManager';
import { auditStore } from '../../shared/storage/auditStore';
import { createLogger } from '../../shared/utils/logger';
import { readFailureOfStatus } from '../../shared/readFailure';
import { MISS_CSV, missReasonOfResult } from '../selection/verbs/misses';
import { readFailureText } from '../components/shared/readFailureText';
import { useOktaApi } from './useOktaApi';
import { useActorNotice } from './useActorNotice';

const log = createLogger('RulesTab');

/** Which lifecycle transition to run. */
type LifecycleKind = 'activate' | 'deactivate';

/** Per-kind copy and action wiring for the two lifecycle flows. */
const LIFECYCLE = {
  activate: {
    auditAction: 'activate_rule' as const,
    undoType: 'ACTIVATE_RULE' as const,
    gerund: 'Activating',
    verbPast: 'Activated',
    failMessage: 'Failed to activate rule',
    errorLog: 'Activation error:',
  },
  deactivate: {
    auditAction: 'deactivate_rule' as const,
    undoType: 'DEACTIVATE_RULE' as const,
    gerund: 'Deactivating',
    verbPast: 'Deactivated',
    failMessage: 'Failed to deactivate rule',
    errorLog: 'Deactivation error:',
  },
};

/** Options for {@link useRuleLifecycle}. */
interface UseRuleLifecycleOptions {
  /** Connected Okta tab id; the hook no-ops when absent. */
  targetTabId?: number;
  /** Currently loaded rules, used to resolve a rule's name/groups for logging. */
  rules: FormattedRule[];
  /** Reload rules after a successful mutation (preserves the original `loadRules()` call). */
  reload: () => Promise<void>;
  /** Surface an error message in the tab's banner. */
  onError: (message: string) => void;
}

/** Return shape of {@link useRuleLifecycle}. */
interface UseRuleLifecycleReturn {
  /** Activate an inactive rule (immediate). */
  activateRule: (ruleId: string) => Promise<void>;
  /** Deactivate an active rule (callers gate this behind the impact confirm). */
  deactivateRule: (ruleId: string) => Promise<void>;
  /**
   * Non-blocking notice shown when the last run could not name the acting admin,
   * or `null` when it could. The rule change happens either way (`D-013c`).
   */
  actorNotice: AlertMessageData | null;
  /** Dismiss {@link UseRuleLifecycleReturn.actorNotice}. */
  dismissActorNotice: () => void;
}

/**
 * Build the rule activate/deactivate actions, each logging an undo entry and an
 * audit-trail record and reloading the rule list on success.
 */
export function useRuleLifecycle({
  targetTabId,
  rules,
  reload,
  onError,
}: UseRuleLifecycleOptions): UseRuleLifecycleReturn {
  // Own a useOktaApi slice so both the current-user lookup and the mutation
  // route through the rate-limited scheduler.
  const { getCurrentUser, activateGroupRule, deactivateGroupRule } = useOktaApi({
    targetTabId: targetTabId ?? null,
  });
  const { actorNotice, noteActor, dismissActorNotice } = useActorNotice();

  const runLifecycle = useCallback(
    async (ruleId: string, kind: LifecycleKind) => {
      if (!targetTabId) return;

      const cfg = LIFECYCLE[kind];
      const startTime = Date.now();
      /**
       * The acting admin, or `null` if the lookup had not run yet when the catch
       * below built its entry. `getCurrentUser` never throws; it reports failure
       * as `kind: 'unavailable'`.
       */
      let actor: Actor | null = null;

      try {
        log.debug(`${cfg.gerund} rule:`, ruleId);

        // Resolve the acting admin for audit attribution. No placeholder
        // identity on failure.
        actor = await getCurrentUser();
        // Informational only: the notice never gates the mutation (`D-013c`).
        noteActor(actor);

        // Find the rule to get its name for undo logging
        const rule = rules.find((r) => r.id === ruleId);
        const ruleName = rule?.name || 'Unknown Rule';
        const groupIds = rule?.groupIds || [];
        const groupNames = rule?.groupNames || [];

        const response = await (kind === 'activate'
          ? activateGroupRule(ruleId)
          : deactivateGroupRule(ruleId));

        // `'unknown'` is not `'done'`: the change may have applied, but nobody
        // confirmed it, so no undo entry claims it did.
        if (response.kind === 'done') {
          // Log undo action
          await logAction(`${cfg.verbPast} rule: ${ruleName}`, {
            type: cfg.undoType,
            ruleId,
            ruleName,
          });

          // Log to audit trail (fire-and-forget)
          const auditEntry: AuditLogEntry = {
            id: crypto.randomUUID(),
            timestamp: new Date(),
            action: cfg.auditAction,
            groupId: groupIds[0] || 'multiple',
            groupName: groupNames.length > 0 ? groupNames.join(', ') : ruleName,
            performedBy: actor?.kind === 'resolved' ? actor.email : null,
            actorResolution: actor?.kind === 'resolved' ? 'resolved' : 'unavailable',
            affectedUsers: [],
            result: 'success',
            details: {
              usersSucceeded: 0,
              usersFailed: 0,
              apiRequestCount: 1,
              durationMs: Date.now() - startTime,
            },
          };
          auditStore.logOperation(auditEntry).catch(() => {
            // Throws: an IndexedDB audit write; no Okta text. Fixed string only (D-187).
            log.error('Failed to log audit entry');
          });

          // Reload rules to get updated status
          await reload();
        } else {
          // A rejection is worded from its status, never `response.error`, which
          // can be Okta's text. An unconfirmed write's `error` is the app's own line.
          onError(
            response.kind === 'failed'
              ? `${cfg.failMessage}. ${readFailureText(
                  response.status === undefined
                    ? { code: 'unreported' }
                    : readFailureOfStatus(response.status),
                )}`
              : response.error,
          );

          // Log the miss to the audit trail: `failed` when Okta said no,
          // `partial` when the outcome was never confirmed.
          const auditEntry: AuditLogEntry = {
            id: crypto.randomUUID(),
            timestamp: new Date(),
            action: cfg.auditAction,
            groupId: groupIds[0] || 'multiple',
            groupName: groupNames.length > 0 ? groupNames.join(', ') : ruleName,
            performedBy: actor?.kind === 'resolved' ? actor.email : null,
            actorResolution: actor?.kind === 'resolved' ? 'resolved' : 'unavailable',
            affectedUsers: [],
            result: response.kind === 'unknown' ? 'partial' : 'failed',
            details: {
              usersSucceeded: 0,
              usersFailed: 0,
              apiRequestCount: 1,
              durationMs: Date.now() - startTime,
              // The outcome as a code, never Okta's text.
              errorMessages: [
                response.kind === 'failed' && response.status !== undefined
                  ? MISS_CSV[missReasonOfResult({ success: false, status: response.status })]
                  : response.kind === 'failed'
                    ? MISS_CSV['okta-error']
                    : MISS_CSV['no-answer'],
              ],
            },
          };
          auditStore.logOperation(auditEntry).catch(() => {
            // Throws: an IndexedDB audit write; no Okta text. Fixed string only (D-187).
            log.error('Failed to log audit entry');
          });
        }
      } catch (err) {
        // Throws: the rule write's scheduler path; its message can be Okta's
        // errorSummary, so neither the banner nor the audit entry carries it.
        onError(cfg.failMessage);
        log.error(cfg.errorLog);

        // Log error to audit trail
        const rule = rules.find((r) => r.id === ruleId);
        const groupIds = rule?.groupIds || [];
        const groupNames = rule?.groupNames || [];
        const auditEntry: AuditLogEntry = {
          id: crypto.randomUUID(),
          timestamp: new Date(),
          action: cfg.auditAction,
          groupId: groupIds[0] || 'unknown',
          groupName: groupNames.length > 0 ? groupNames.join(', ') : 'Unknown',
          performedBy: actor?.kind === 'resolved' ? actor.email : null,
          actorResolution: actor?.kind === 'resolved' ? 'resolved' : 'unavailable',
          affectedUsers: [],
          result: 'failed',
          details: {
            usersSucceeded: 0,
            usersFailed: 0,
            apiRequestCount: 1,
            durationMs: Date.now() - startTime,
            errorMessages: [MISS_CSV['no-answer']],
          },
        };
        auditStore.logOperation(auditEntry).catch(() => {
          // Throws: an IndexedDB audit write; no Okta text. Fixed string only (D-187).
          log.error('Failed to log audit entry');
        });
      }
    },
    [
      targetTabId,
      rules,
      reload,
      onError,
      getCurrentUser,
      noteActor,
      activateGroupRule,
      deactivateGroupRule,
    ],
  );

  const activateRule = useCallback(
    (ruleId: string) => runLifecycle(ruleId, 'activate'),
    [runLifecycle],
  );
  const deactivateRule = useCallback(
    (ruleId: string) => runLifecycle(ruleId, 'deactivate'),
    [runLifecycle],
  );

  return { activateRule, deactivateRule, actorNotice, dismissActorNotice };
}
