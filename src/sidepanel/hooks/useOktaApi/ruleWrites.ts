/**
 * @module hooks/useOktaApi/ruleWrites
 * @description Group-rule write operations: create, read-raw, delete, and
 * (de)activate, with create/read responses zod-validated at the boundary.
 *
 * This layer is transport **plus one cache effect**: every operation here that
 * changes a rule in Okta drops the org-wide {@link RulesCache} entry, so no
 * caller can forget. That cache is a single 5-minute-TTL snapshot of the whole
 * rule inventory and is wrong the instant any rule changes, so the invariant
 * belongs to the write rather than to a caller's flow (`D-089`, `D-095`).
 *
 * Two consequences before adding an operation:
 *
 * - **A read never invalidates.** `getRawGroupRule` leaves the entry alone.
 * - **Invalidation follows the *write*, not the returned result.** A create whose
 *   response fails validation returns `success: false`, but the rule exists in
 *   Okta, so the snapshot is dropped anyway. A write the transport rejected
 *   changed nothing and drops nothing.
 */

import type { CoreApi } from './core';
import type { OktaGroupRule } from '../../../shared/types';
import { oktaGroupRuleSchema, parseOkta } from '../../../shared/schemas/okta';
import type { CreateRulePayload } from '../../../shared/rules/consolidation';
import { RulesCache } from '../../../shared/rulesCache';
import { createLogger } from '../../../shared/utils/logger';

const log = createLogger('useOktaApi');

/** Result of a rule write. */
export interface RuleWriteResult {
  success: boolean;
  error?: string;
}

/** Result of creating a rule (carries the created rule on success). */
export interface CreateRuleResult extends RuleWriteResult {
  rule?: OktaGroupRule;
}

/** The operations this factory returns. */
export interface RuleWriteOperations {
  getRawGroupRule: (ruleId: string) => Promise<OktaGroupRule | null>;
  createGroupRule: (payload: CreateRulePayload) => Promise<CreateRuleResult>;
  deleteGroupRule: (ruleId: string) => Promise<RuleWriteResult>;
  activateGroupRule: (ruleId: string) => Promise<RuleWriteResult>;
  deactivateGroupRule: (ruleId: string) => Promise<RuleWriteResult>;
}

/**
 * Drop the org-wide rule snapshot after a write that landed in Okta. Swallows
 * failures: a rejection here would propagate out of the write and read as "the
 * rule was not created", and a stale snapshot expires within the TTL anyway.
 */
async function invalidateRuleSnapshot(): Promise<void> {
  try {
    await RulesCache.clear();
  } catch (err) {
    log.error('Failed to invalidate the rules cache after a write', err);
  }
}

/**
 * Build the group-rule write operations.
 *
 * Every returned operation that mutates a rule also invalidates the org-wide
 * {@link RulesCache} when the write reached Okta — see the module note.
 *
 * @param coreApi - Shared transport surface (see {@link CoreApi}).
 * @returns Create/read/delete/(de)activate rule operations.
 */
export function createRuleWriteOperations(coreApi: CoreApi): RuleWriteOperations {
  /**
   * Fetch one rule in its raw form (conditions + actions intact), so a consolidated
   * copy preserves the exact expression and people include/exclude lists.
   *
   * A read: it never invalidates the snapshot.
   */
  const getRawGroupRule = async (ruleId: string): Promise<OktaGroupRule | null> => {
    const response = await coreApi.makeApiRequest(`/api/v1/groups/rules/${ruleId}`, {
      reason: 'Fetch raw group rule for consolidation',
    });
    if (!response.success || !response.data) return null;
    try {
      return parseOkta(
        oktaGroupRuleSchema,
        response.data,
        'GET /api/v1/groups/rules/{id}',
      ) as unknown as OktaGroupRule;
    } catch (err) {
      log.error('Rule response failed validation', err);
      return null;
    }
  };

  /**
   * Create a group rule; the rule is created `INACTIVE`.
   *
   * Invalidates the snapshot as soon as the `POST` succeeds — including when the
   * created-rule response then fails validation, because the rule exists either
   * way and a caller that aborts after this point (the consolidation flow's
   * activate step, `D-089`) must not leave a rule-short snapshot behind.
   */
  const createGroupRule = async (payload: CreateRulePayload): Promise<CreateRuleResult> => {
    const response = await coreApi.makeApiRequest('/api/v1/groups/rules', {
      method: 'POST',
      body: payload,
      reason: 'Create consolidated group rule',
    });
    if (!response.success) {
      return { success: false, error: response.error || 'Failed to create rule' };
    }
    await invalidateRuleSnapshot();
    try {
      const rule = parseOkta(
        oktaGroupRuleSchema,
        response.data,
        'POST /api/v1/groups/rules',
      ) as unknown as OktaGroupRule;
      return { success: true, rule };
    } catch (err) {
      log.error('Created-rule response failed validation', err);
      return { success: false, error: 'Created rule response was not in the expected shape' };
    }
  };

  /** Delete a group rule (Okta requires it to be `INACTIVE`). Invalidates on success. */
  const deleteGroupRule = async (ruleId: string): Promise<RuleWriteResult> => {
    const response = await coreApi.makeApiRequest(`/api/v1/groups/rules/${ruleId}`, {
      method: 'DELETE',
      reason: 'Delete group rule',
    });
    if (!response.success) return { success: false, error: response.error };
    await invalidateRuleSnapshot();
    return { success: true };
  };

  /** Activate a group rule. Invalidates on success (status + the active/inactive totals). */
  const activateGroupRule = async (ruleId: string): Promise<RuleWriteResult> => {
    const response = await coreApi.makeApiRequest(
      `/api/v1/groups/rules/${ruleId}/lifecycle/activate`,
      { method: 'POST', reason: 'Activate group rule' },
    );
    if (!response.success) return { success: false, error: response.error };
    await invalidateRuleSnapshot();
    return { success: true };
  };

  /** Deactivate a group rule. Invalidates on success (status + the totals). */
  const deactivateGroupRule = async (ruleId: string): Promise<RuleWriteResult> => {
    const response = await coreApi.makeApiRequest(
      `/api/v1/groups/rules/${ruleId}/lifecycle/deactivate`,
      { method: 'POST', reason: 'Deactivate group rule' },
    );
    if (!response.success) return { success: false, error: response.error };
    await invalidateRuleSnapshot();
    return { success: true };
  };

  return {
    getRawGroupRule,
    createGroupRule,
    deleteGroupRule,
    activateGroupRule,
    deactivateGroupRule,
  };
}
