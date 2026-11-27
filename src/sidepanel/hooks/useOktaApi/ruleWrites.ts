/**
 * @module hooks/useOktaApi/ruleWrites
 * @description Group-rule write operations: create, read-raw, update, delete,
 * and (de)activate, with create/read/update responses zod-validated at the
 * boundary.
 *
 * This layer is transport **plus one cache effect**: every operation here that
 * changes a rule in Okta calls `noteRuleWrite`, so no caller can forget. The
 * panel's org-rules source — the org snapshot's `rules` collection, or the walk
 * held under `cacheKeys.orgRules` — is wrong the instant any rule changes, so
 * the invariant belongs to the write rather than to a caller's flow (`D-089`,
 * `D-095`). `noteRuleWrite` drops the held walk, refuses any snapshot walk that
 * started before the write, marks the org's `rules` collection incomplete, and
 * asks the background to re-walk it; the next read therefore reflects the write.
 *
 * Two consequences before adding an operation:
 *
 * - **A read never invalidates.** `getRawGroupRule` leaves the entry alone.
 * - **Invalidation follows the *write*, not the returned result.** A create whose
 *   response fails validation returns `success: false`, but the rule exists in
 *   Okta, so the snapshot is dropped anyway. A write the transport rejected
 *   changed nothing and drops nothing. A write whose outcome is `'unknown'` may
 *   have landed, so it drops the snapshot too.
 *
 * **Three-state results.** A write is never retried on a dropped MV3 message
 * port (`core.ts`), so a non-GET that throws may already have applied. The
 * update, delete and lifecycle calls therefore answer in three states, matching
 * `profileOperations`:
 *
 * - `'saved'` / `'done'` — Okta accepted the write.
 * - `'failed'`  — Okta was reached and said no; the rule is unchanged.
 * - `'unknown'` — the call threw or came back unreadable, and the write may have
 *   applied. Never render it as a plain failure.
 *
 * Nothing here logs a rule's name, expression or group list — identifiers and
 * outcomes only.
 */

import type { CoreApi } from './core';
import type { OktaGroupRule } from '../../../shared/types';
import { z } from 'zod';
import { oktaGroupRuleSchema, parseOkta } from '../../../shared/schemas/okta';
import type { CreateRulePayload } from '../../../shared/rules/consolidation';
import type { UpdateRulePayload } from '../../../shared/rules/ruleTargets';
import { noteRuleWrite, resolveRulesOrigin } from '../fetchGroupRulesRequest';
import { createLogger } from '../../../shared/utils/logger';

const log = createLogger('useOktaApi');

/**
 * Why Okta refused a rule write, when its response says so in a structured field.
 *
 * - `validation` — HTTP 400 with `errorCode` `E0000001` ("Api validation failed").
 *   Okta uses it for **every** field it rejects: the name already in use, an
 *   invalid expression, an unknown target group. Its `errorCauses` carry only
 *   prose (`errorSummary`) with no machine field name, so the field cannot be told
 *   from structure, and none of that prose is read.
 */
export type RuleRejection = 'validation';

const validationBodySchema = z.object({ errorCode: z.literal('E0000001') });

/**
 * The {@link RuleRejection} a failed write's response carries, from its HTTP
 * status and the structured `errorCode` only — never `errorSummary` or
 * `errorCauses`, which are human text (`docs/claims.md`).
 *
 * @param response - The failed request's `status` and parsed body.
 * @returns The rejection, or `undefined` when the evidence names none.
 */
export function ruleRejectionOf(response: {
  status?: number;
  data?: unknown;
}): RuleRejection | undefined {
  return response.status === 400 && validationBodySchema.safeParse(response.data).success
    ? 'validation'
    : undefined;
}

/** Result of creating a rule (carries the created rule on success). */
export interface CreateRuleResult {
  success: boolean;
  error?: string;
  /** For a refused create: the rejecting response's HTTP status. */
  status?: number;
  /** For a refused create: the structured reason, when the response carried one. */
  rejection?: RuleRejection;
  rule?: OktaGroupRule;
  /**
   * `true` when Okta accepted the `POST` — the rule exists — but its response
   * failed validation, so `success` is `false` and no `rule` is returned. Absent
   * on every other result: a `success: false` without it is a create Okta
   * refused, and nothing was created.
   */
  landed?: true;
}

/**
 * A rule write that did not land, or whose landing nobody confirmed. Shared by
 * {@link RuleUpdateResult} and {@link RuleLifecycleResult}; see the module note.
 */
export type RuleWriteMiss =
  | {
      readonly kind: 'failed';
      /** Log text; can be Okta's `errorSummary`, so no surface renders it. */
      readonly error: string;
      /** The rejecting response's HTTP status: what a surface states, as a reason code. */
      readonly status?: number;
      /** The structured reason Okta gave, when it gave one. See {@link RuleRejection}. */
      readonly rejection?: RuleRejection;
    }
  | { readonly kind: 'unknown'; readonly error: string };

/**
 * The outcome of `updateGroupRule`: `'saved'` carries the rule as Okta returned
 * it, validated. See the module note for `'failed'` versus `'unknown'`.
 */
export type RuleUpdateResult =
  { readonly kind: 'saved'; readonly rule: OktaGroupRule } | RuleWriteMiss;

/**
 * The outcome of a delete, activate or deactivate: `'done'` when Okta accepted
 * it. Same three states as {@link RuleUpdateResult}; these calls return no body.
 */
export type RuleLifecycleResult = { readonly kind: 'done' } | RuleWriteMiss;

/** The operations this factory returns. */
export interface RuleWriteOperations {
  getRawGroupRule: (ruleId: string) => Promise<OktaGroupRule | null>;
  createGroupRule: (payload: CreateRulePayload) => Promise<CreateRuleResult>;
  updateGroupRule: (ruleId: string, body: UpdateRulePayload) => Promise<RuleUpdateResult>;
  deleteGroupRule: (ruleId: string) => Promise<RuleLifecycleResult>;
  activateGroupRule: (ruleId: string) => Promise<RuleLifecycleResult>;
  deactivateGroupRule: (ruleId: string) => Promise<RuleLifecycleResult>;
}

/** The answer for a write whose transport threw: it may have applied. */
const UNCONFIRMED: RuleWriteMiss = {
  kind: 'unknown',
  error: 'Okta did not confirm the change. Reload the rule to check whether it applied.',
};

/**
 * Build the group-rule write operations.
 *
 * Every returned operation that mutates a rule also invalidates the panel's
 * org-rules source when the write reached Okta — see the module note.
 *
 * @param coreApi - Shared transport surface (see {@link CoreApi}).
 * @param oktaOrigin - The connected org, when the caller knows it. Absent, the
 *   origin of the tab the write went through names the org.
 * @returns Create/read/update/delete/(de)activate rule operations.
 */
export function createRuleWriteOperations(
  coreApi: CoreApi,
  oktaOrigin?: string | null,
): RuleWriteOperations {
  /**
   * Invalidate the org-rules source after a write that landed — or may have —
   * in Okta. Swallows failures: a rejection here would propagate out of the
   * write and read as "the rule was not created". `resolveRulesOrigin` never
   * throws, so `noteRuleWrite`'s in-memory half always runs; only its
   * IndexedDB mark can fail.
   */
  const invalidateRuleSnapshot = async (): Promise<void> => {
    try {
      const origin = await resolveRulesOrigin(oktaOrigin, coreApi.targetTabId);
      await noteRuleWrite({ origin, tabId: coreApi.targetTabId });
    } catch {
      // Throws: resolveRulesOrigin and the IndexedDB mark in noteRuleWrite; no Okta text. Fixed string only (D-187).
      log.error('Failed to invalidate the org rules after a write');
    }
  };

  /**
   * Fetch one rule in its raw form (conditions + actions intact), so a consolidated
   * copy preserves the exact expression and people include/exclude lists.
   *
   * A read: it never invalidates the snapshot.
   */
  const getRawGroupRule = async (ruleId: string): Promise<OktaGroupRule | null> => {
    const response = await coreApi.makeApiRequest(
      `/api/v1/groups/rules/${encodeURIComponent(ruleId)}`,
      {
        reason: 'Fetch raw group rule for consolidation',
      },
    );
    if (!response.success || !response.data) return null;
    try {
      return parseOkta(
        oktaGroupRuleSchema,
        response.data,
        'GET /api/v1/groups/rules/{id}',
      ) as unknown as OktaGroupRule;
    } catch {
      // Throws: parseOkta; its message can echo Okta field values. Fixed string only (D-187).
      log.error('Rule response failed validation');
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
      const rejection = ruleRejectionOf(response);
      return {
        success: false,
        error: response.error || 'Failed to create rule',
        status: response.status,
        ...(rejection ? { rejection } : {}),
      };
    }
    await invalidateRuleSnapshot();
    try {
      const rule = parseOkta(
        oktaGroupRuleSchema,
        response.data,
        'POST /api/v1/groups/rules',
      ) as unknown as OktaGroupRule;
      return { success: true, rule };
    } catch {
      // Throws: parseOkta; its message can echo Okta field values. Fixed string only (D-187).
      log.error('Created-rule response failed validation');
      return {
        success: false,
        error: 'Created rule response was not in the expected shape',
        landed: true,
      };
    }
  };

  /**
   * Replace a group rule with `body` — `PUT /api/v1/groups/rules/{id}`. Okta
   * accepts this only for an `INACTIVE` rule; the caller pauses an active one
   * first (`shared/rules/ruleTargets`).
   *
   * Invalidates the snapshot whenever the write may have landed: on `'saved'`,
   * and on `'unknown'` (a throw, or a success whose body failed validation).
   *
   * @param ruleId - The rule to replace.
   * @param body - The whole rule; see {@link UpdateRulePayload}.
   * @returns A {@link RuleUpdateResult}.
   */
  const updateGroupRule = async (
    ruleId: string,
    body: UpdateRulePayload,
  ): Promise<RuleUpdateResult> => {
    let response: Awaited<ReturnType<CoreApi['makeApiRequest']>>;
    try {
      response = await coreApi.makeApiRequest(
        `/api/v1/groups/rules/${encodeURIComponent(ruleId)}`,
        {
          method: 'PUT',
          body,
          reason: 'Save group rule target groups',
        },
      );
    } catch {
      // Identifier + outcome only: a transport error can echo the request body.
      log.error('Rule update outcome unknown', { ruleId });
      await invalidateRuleSnapshot();
      return UNCONFIRMED;
    }
    if (!response.success) {
      log.error('Rule update rejected', { ruleId });
      const rejection = ruleRejectionOf(response);
      return {
        kind: 'failed',
        error: response.error || 'Okta rejected the rule update',
        status: response.status,
        ...(rejection ? { rejection } : {}),
      };
    }
    await invalidateRuleSnapshot();
    const parsed = oktaGroupRuleSchema.safeParse(response.data);
    if (!parsed.success) {
      // Issue paths/codes only: zod's messages echo received values.
      log.error('Rule update response failed validation', {
        ruleId,
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          code: issue.code,
        })),
      });
      return {
        kind: 'unknown',
        error: 'Okta accepted the update but returned an unreadable response',
      };
    }
    return { kind: 'saved', rule: parsed.data as unknown as OktaGroupRule };
  };

  /**
   * Run one body-less rule write and classify it. Invalidates the snapshot on
   * `'done'` and on `'unknown'`.
   */
  const lifecycleWrite = async (
    ruleId: string,
    endpoint: string,
    method: 'POST' | 'DELETE',
    reason: string,
  ): Promise<RuleLifecycleResult> => {
    let response: Awaited<ReturnType<CoreApi['makeApiRequest']>>;
    try {
      response = await coreApi.makeApiRequest(endpoint, { method, reason });
    } catch {
      log.error('Rule write outcome unknown', { ruleId, reason });
      await invalidateRuleSnapshot();
      return UNCONFIRMED;
    }
    if (!response.success) {
      return {
        kind: 'failed',
        error: response.error || `${reason} was rejected`,
        status: response.status,
      };
    }
    await invalidateRuleSnapshot();
    return { kind: 'done' };
  };

  /** Delete a group rule (Okta requires it to be `INACTIVE`). Invalidates on success. */
  const deleteGroupRule = (ruleId: string): Promise<RuleLifecycleResult> =>
    lifecycleWrite(
      ruleId,
      `/api/v1/groups/rules/${encodeURIComponent(ruleId)}`,
      'DELETE',
      'Delete group rule',
    );

  /** Activate a group rule. Invalidates on success (status + the active/inactive totals). */
  const activateGroupRule = (ruleId: string): Promise<RuleLifecycleResult> =>
    lifecycleWrite(
      ruleId,
      `/api/v1/groups/rules/${encodeURIComponent(ruleId)}/lifecycle/activate`,
      'POST',
      'Activate group rule',
    );

  /** Deactivate a group rule. Invalidates on success (status + the totals). */
  const deactivateGroupRule = (ruleId: string): Promise<RuleLifecycleResult> =>
    lifecycleWrite(
      ruleId,
      `/api/v1/groups/rules/${encodeURIComponent(ruleId)}/lifecycle/deactivate`,
      'POST',
      'Deactivate group rule',
    );

  return {
    getRawGroupRule,
    createGroupRule,
    updateGroupRule,
    deleteGroupRule,
    activateGroupRule,
    deactivateGroupRule,
  };
}
