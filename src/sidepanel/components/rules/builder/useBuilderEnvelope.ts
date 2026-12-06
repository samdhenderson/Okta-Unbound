/**
 * @module sidepanel/components/rules/builder/useBuilderEnvelope
 * @description Wires the builder rung's envelope: the staged name and targets
 * ({@link useRuleEnvelope}), the admin-group preflight ({@link useAdminTargetCheck}), the
 * envelope the lint reads, the lint findings that belong beside the envelope's fields rather
 * than under the condition, and the rule's excluded users.
 *
 * @remarks
 * - The excluded users come from the rule as Okta holds it (`useLoadedRawRule`), falling back
 *   to the listed rule. A list that carries neither is `null`: not loaded, never "no one".
 *
 * @see docs/rule-builder.md
 */
import { useMemo } from 'react';
import type { FormattedRule } from '../../../../shared/types';
import type { Finding, LintCode } from '../../../../shared/rules/builder/lint';
import { excludedUserIdsOf } from '../../../../shared/ruleUtils';
import { adminTargetIds } from '../../../selection/verbs/ruleAdminTargets';
import type { RuleBuilder } from './useRuleBuilder';
import type { RuleDraftKey, RuleDrafts } from './useRuleDrafts';
import type { RuleBuilderSaveHost } from './useRuleConditionRun';
import { useRuleEnvelope, type RuleEnvelope } from './useRuleEnvelope';
import { useAdminTargetCheck, type AdminTargetCheckState } from './useAdminTargetCheck';

/** The lint codes about the envelope, shown beside its fields. */
const ENVELOPE_CODES: ReadonlySet<LintCode> = new Set<LintCode>([
  'name-empty',
  'name-too-long',
  'name-taken',
  'targets-none',
  'targets-over-limit',
]);

/** Whether a finding is about the envelope rather than the condition. */
export const isEnvelopeFinding = (finding: Finding): boolean => ENVELOPE_CODES.has(finding.code);

/** Options for {@link useBuilderEnvelope}. */
export interface UseBuilderEnvelopeOptions {
  /** Which draft this rung edits. */
  draftKey: RuleDraftKey;
  /** The rule being edited; `null` for a new rule. */
  rule: FormattedRule | null;
  /** The tab's draft store. */
  drafts: RuleDrafts;
  /** The builder's draft and resolver. */
  builder: Pick<RuleBuilder, 'envelope' | 'baseline' | 'resolveGroupName' | 'raw'>;
  /** The write side; its client runs the admin preflight. */
  saveHost?: RuleBuilderSaveHost;
  /** Ask the tab's resolver for ids the section is about to print. */
  requestGroupNames?: (groupIds: readonly string[]) => void;
  /** Whether the rung is on screen. */
  isActive: boolean;
}

/** What {@link useBuilderEnvelope} returns. */
export interface BuilderEnvelope {
  /** The staged name and targets. */
  envelope: RuleEnvelope;
  /** The admin preflight and what it found. */
  admin: AdminTargetCheckState;
  /** Targets this draft adds that the preflight found holding admin roles. */
  adminTargets: readonly string[];
  /** The envelope as the lint reads it. */
  lintEnvelope: { readonly name: string; readonly groupIds: readonly string[] };
  /** The rule's excluded user ids; `[]` for a new rule; `null` when not loaded. */
  excludedUserIds: readonly string[] | null;
}

/**
 * Wire the builder's envelope.
 *
 * @param options - See {@link UseBuilderEnvelopeOptions}.
 */
export function useBuilderEnvelope({
  draftKey,
  rule,
  drafts,
  builder,
  saveHost,
  requestGroupNames,
  isActive,
}: UseBuilderEnvelopeOptions): BuilderEnvelope {
  const envelope = useRuleEnvelope({
    draftKey,
    rule,
    drafts,
    staged: builder.envelope,
    baseline: builder.baseline,
    resolveGroupName: builder.resolveGroupName,
    requestGroupNames,
    isActive,
  });
  const connected = saveHost !== undefined && saveHost.targetTabId !== null;
  const admin = useAdminTargetCheck(connected ? saveHost.api : undefined);
  const { name, groupIds, added } = envelope;
  const lintEnvelope = useMemo(() => ({ name, groupIds }), [name, groupIds]);
  const adminTargets = useMemo(() => adminTargetIds(admin.report, added), [admin.report, added]);
  const { raw } = builder;
  const excludedUserIds = useMemo<readonly string[] | null>(() => {
    if (!rule) return [];
    if (raw) return excludedUserIdsOf(raw);
    return rule.excludedUserIds ?? null;
  }, [rule, raw]);

  return { envelope, admin, adminTargets, lintEnvelope, excludedUserIds };
}
