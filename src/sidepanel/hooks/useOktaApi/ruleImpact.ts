/**
 * @module sidepanel/hooks/useOktaApi/ruleImpact
 * @description Read-only capture of what a group rule currently holds up. It gathers the raw
 * inputs the pure {@link summarizeRuleImpact} engine needs, then hands off to the engine for the
 * set math.
 *
 * @remarks
 * - The inputs are the org's rules (with their exclusion lists) and each target group's current
 *   members, read from the org snapshot plus the rate-limited scheduler path.
 * - No mutation, and no per-member API calls: the "held by this rule alone" answer comes from
 *   rules metadata and the members already fetched.
 * - What that population means depends on the verb the caller is about to perform; see the
 *   header of `shared/membership/ruleImpact`.
 * - The rule list `fetchRawRules` returns is the inventory `summarizeRuleImpact` classifies
 *   against, so `RuleImpactSummary.emptyRuleInventory` ("nothing to compare this rule to"
 *   versus "checked, nothing collided") falls out of that same list.
 *
 * @see docs/features.md
 */

import type { CoreApi } from './core';
import type { OktaUser, OktaGroupRule, GroupType } from '../../../shared/types';
import { orgSnapshotStore } from '../../../shared/snapshot/orgSnapshotStore';
import { OperationCancelledError } from '../../../shared/scheduler/cancellation';
import { fetchAllPages, OKTA_PAGE_SIZE } from '@/shared/utils/oktaPagination';
import {
  oktaGroupMetaSchema,
  oktaGroupRuleSchema,
  type OktaGroupRuleResponse,
} from '@/shared/schemas/okta';
import { createLogger } from '../../../shared/utils/logger';
import {
  toImpactRule,
  summarizeRuleImpact,
  type TargetGroupMembers,
  type RuleImpactSummary,
} from '../../../shared/membership/ruleImpact';

const log = createLogger('useOktaApi');

/** The subset of a formatted rule the capture needs. */
export interface RuleImpactInput {
  /** Rule id. */
  id: string;
  /** Rule display name. */
  name: string;
  /** Ids of the groups this rule assigns matched users to. */
  groupIds: string[];
  /** Display names for `groupIds`, positionally aligned (optional). */
  groupNames?: string[];
}

/** Options for {@link RuleImpactOperations.captureRuleImpact}. */
export interface CaptureRuleImpactOptions {
  /** Progress callback: `(current, total, message)` as target groups load. */
  onProgress?: (current: number, total: number, message: string) => void;
}

/** The operations this factory returns. */
export interface RuleImpactOperations {
  captureRuleImpact: (
    rule: RuleImpactInput,
    opts?: CaptureRuleImpactOptions,
  ) => Promise<RuleImpactSummary>;
}

/**
 * Build the read-only rule-impact capture operation.
 *
 * @param coreApi - Shared transport surface (see {@link CoreApi}).
 * @param getAllGroupMembers - Paginated member fetch (from
 * `createGroupMemberOperations`), reused to read each target group's members.
 * @param oktaOrigin - Connected org origin, threaded from the caller because
 * this factory is not a React hook and reads `orgSnapshotStore` directly.
 * `null`/`undefined` before the origin resolves, which degrades to the paginated
 * fetch rather than reading some other org's rules.
 * @returns `{ captureRuleImpact }`.
 */
export function createRuleImpactOperations(
  coreApi: CoreApi,
  getAllGroupMembers: (
    groupId: string,
    options?: { memberCount?: number; planId?: string },
  ) => Promise<OktaUser[]>,
  oktaOrigin?: string | null,
): RuleImpactOperations {
  /**
   * Fetch every group rule (raw, so exclusion lists survive), following `Link`
   * pagination at low priority so it never starves interactive requests.
   *
   * @remarks Served from the org snapshot's `rules` collection when that
   * collection's walk **completed** for this org, so the preview neither
   * re-paginates `/api/v1/groups/rules` nor disagrees with the attribution other
   * surfaces derive from the same rows. A cold or mid-walk snapshot, or no
   * origin yet, falls through to the fetch below.
   *
   * The gate is `complete` from the collection's sync meta, not "the snapshot
   * returned rows": a partial walk can still hold a rule already deleted
   * in Okta, which reads as "another active rule still covers this member" and
   * understates who this rule holds alone.
   */
  const fetchRawRules = async (): Promise<OktaGroupRule[]> => {
    if (oktaOrigin) {
      const meta = await orgSnapshotStore.getMeta('rules', oktaOrigin);
      if (meta.complete) {
        // The snapshot walk zod-parsed these rows on write, so this reads
        // already-validated data; the widen is the passthrough one documented
        // on the fetch path below.
        const stored = await orgSnapshotStore.getCollection<OktaGroupRuleResponse>(
          'rules',
          oktaOrigin,
        );
        log.debug('Serving raw rules from the org snapshot', { count: stored.length });
        return stored as unknown as OktaGroupRule[];
      }
      log.debug('Org snapshot rules incomplete; paginating instead');
    }

    const rules = await fetchAllPages<OktaGroupRuleResponse>(
      (url) =>
        coreApi.makeApiRequest(url, {
          priority: 'low',
          reason: 'List group rules for rule impact preview',
        }),
      `/api/v1/groups/rules?limit=${OKTA_PAGE_SIZE}`,
      {
        // Malformed rows are dropped leniently by parseOktaList, never thrown on.
        schema: oktaGroupRuleSchema,
        errorMessage: 'Failed to fetch group rules',
      },
    );
    // The lenient schema `.passthrough()`es fields it does not declare
    // (`created`, `lastUpdated`, `type`, …), so validated rows still carry the
    // domain type's required audit fields at runtime — hence the widen.
    return rules as unknown as OktaGroupRule[];
  };

  /** Resolve a target group's display name and type (for APP_GROUP handling). */
  const fetchGroupMeta = async (
    groupId: string,
    fallbackName: string,
    planId?: string,
  ): Promise<{ name: string; type?: GroupType }> => {
    try {
      const response = await coreApi.makeApiRequest(
        `/api/v1/groups/${encodeURIComponent(groupId)}`,
        {
          priority: 'low',
          reason: 'Rule impact preview',
          planId,
        },
      );
      const parsed = response.success ? oktaGroupMetaSchema.safeParse(response.data) : undefined;
      if (parsed?.success) {
        return {
          name: parsed.data.profile?.name || fallbackName,
          type: parsed.data.type,
        };
      }
    } catch {
      // The try can throw whatever the request path raises, including Okta's
      // errorSummary: log a fixed string, never the caught message.
      log.warn('Failed to fetch group meta for impact preview', { groupId });
    }
    return { name: fallbackName };
  };

  /**
   * Capture which members of `rule`'s target groups it holds up on its own.
   *
   * @param rule - The rule to analyze (id, name, target group ids/names).
   * @param opts - Optional progress callback.
   * @returns A {@link RuleImpactSummary} with per-group and org-level counts.
   * @remarks Cost is one rules listing (usually free, from the org snapshot)
   * plus, per target group, one group-meta read and one paginated member fetch,
   * with no per-member calls. Target groups load through
   * {@link CoreApi.runOperation}, so the capture is cancellable and activity-bar
   * visible. The first failing group aborts the capture with its error re-raised;
   * a cancel raises {@link OperationCancelledError}.
   */
  const captureRuleImpact = async (
    rule: RuleImpactInput,
    opts?: CaptureRuleImpactOptions,
  ): Promise<RuleImpactSummary> => {
    const rawRules = await fetchRawRules();
    const impactRules = rawRules.map(toImpactRule);

    const total = rule.groupIds.length;
    const groupInputs = rule.groupIds.map((groupId, i) => ({
      groupId,
      fallbackName: rule.groupNames?.[i] || groupId,
    }));
    let started = 0;

    const outcome = await coreApi.runOperation(
      'Rule impact preview',
      groupInputs,
      async ({ groupId, fallbackName }, _index, planId): Promise<TargetGroupMembers> => {
        started += 1;
        opts?.onProgress?.(Math.min(started, total), total, `Loading members for ${fallbackName}…`);

        const meta = await fetchGroupMeta(groupId, fallbackName, planId);
        // The member walks share this operation's plan rather than opening one
        // each, so a preview across five groups is one row in the bar, not five.
        const members = await getAllGroupMembers(groupId, { planId });
        return { groupId, groupName: meta.name, groupType: meta.type, members };
      },
      {
        stopOnError: () => true,
        message: (p) => `Loading rule targets (${p.completed}/${p.total})`,
        // The exact part of the cost: one metadata GET per target group. Each
        // group's member walk adds an unknown number of pages, which land on the
        // plan as spend rather than as a number invented up front.
        plan: { endpoint: '/api/v1/groups', method: 'GET' },
      },
    );

    if (outcome.cancelled) {
      throw new OperationCancelledError();
    }
    const rejected = outcome.results.find((r) => r.status === 'rejected');
    if (rejected) {
      throw rejected.error instanceof Error
        ? rejected.error
        : new Error('Failed to load rule target group');
    }

    // Results preserve input order, so the summary's per-group view is stable.
    const targets: TargetGroupMembers[] = [];
    for (const r of outcome.results) {
      if (r.status === 'fulfilled' && r.value) targets.push(r.value);
    }

    return summarizeRuleImpact(rule.id, rule.name, targets, impactRules);
  };

  return { captureRuleImpact };
}
