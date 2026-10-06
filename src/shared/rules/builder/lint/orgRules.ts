/**
 * @module shared/rules/builder/lint/orgRules
 * @description Lints that read the org's other rules: one-hop cascades in both
 * directions, and another rule carrying the same condition.
 *
 * A cascade is stated one hop deep and no further (`docs/claims.md`: a
 * second-order effect is never chased). Only `ACTIVE` rules cascade — an
 * inactive rule places nobody. The rule being edited (`ctx.ruleId`) is never
 * reported against itself.
 */

import { asCallExpression, asLiteral, calleeNameOf } from '../../clauseShape';
import { conditionKey } from '../../consolidation';
import { extractReferencedGroupIds } from '../../groupRuleIndex';
import { spanOf } from '../../ruleParser';
import type { FormattedRule } from '../../../types';
import type { RuleDoc } from '../document';
import type { Finding, LintContext } from './types';
import { walkNodes } from './walk';

/** The membership functions whose arguments are group ids. */
const GROUP_ID_FUNCTIONS: ReadonlySet<string> = new Set(['isMemberOfGroup', 'isMemberOfAnyGroup']);

/** The org's rules other than the one being edited. */
function otherRules(ctx: LintContext): readonly FormattedRule[] {
  return (ctx.rules ?? []).filter((rule) => rule.id !== ctx.ruleId);
}

/**
 * `cascade-upstream`: a group id this condition reads (through
 * `isMemberOfGroup` / `isMemberOfAnyGroup`) is a target of another active
 * rule, so that rule's output feeds this one.
 *
 * @param doc - The document.
 * @param ctx - The lint context; needs `rules`.
 * @returns One finding per referenced id some other active rule targets.
 */
export function lintCascadeUpstream(doc: RuleDoc, ctx: LintContext): Finding[] {
  if (!doc.parse.ok || !ctx.rules) return [];
  const active = otherRules(ctx).filter((rule) => rule.status === 'ACTIVE');
  const findings: Finding[] = [];
  walkNodes(doc.parse.ast, (node) => {
    const call = asCallExpression(node);
    const name = call ? calleeNameOf(call) : undefined;
    if (!call || name === undefined || !GROUP_ID_FUNCTIONS.has(name)) return;
    for (const argument of call.arguments) {
      const groupId = asLiteral(argument)?.value;
      if (typeof groupId !== 'string') continue;
      const ruleIds = active.filter((rule) => rule.groupIds.includes(groupId)).map((r) => r.id);
      if (ruleIds.length === 0) continue;
      findings.push({
        code: 'cascade-upstream',
        severity: 'info',
        span: spanOf(argument),
        data: { groupId, ruleIds },
      });
    }
  });
  return findings;
}

/**
 * `cascade-downstream`: a group this rule targets is read by another active
 * rule's condition, so this rule's output feeds that one.
 *
 * @param ctx - The lint context; needs `rules` and `envelope`.
 * @returns One finding per target some other active rule reads.
 */
export function lintCascadeDownstream(ctx: LintContext): Finding[] {
  if (!ctx.rules || !ctx.envelope) return [];
  const readers = otherRules(ctx)
    .filter((rule) => rule.status === 'ACTIVE')
    .map((rule) => ({ id: rule.id, reads: extractReferencedGroupIds(rule.conditionExpression) }));
  const findings: Finding[] = [];
  for (const groupId of new Set(ctx.envelope.groupIds)) {
    const ruleIds = readers.filter((rule) => rule.reads.includes(groupId)).map((rule) => rule.id);
    if (ruleIds.length === 0) continue;
    findings.push({
      code: 'cascade-downstream',
      severity: 'info',
      span: null,
      data: { groupId, ruleIds },
    });
  }
  return findings;
}

/**
 * `duplicate-condition`: another rule's condition has the same key as this
 * one (`consolidation.conditionKey` — the same parse tree, so the two match the
 * same people before exclusions). Rules of any status are reported.
 *
 * @param doc - The document.
 * @param ctx - The lint context; needs `rules`.
 * @returns At most one finding, naming every duplicate.
 */
export function lintDuplicateCondition(doc: RuleDoc, ctx: LintContext): Finding[] {
  if (!doc.parse.ok || !ctx.rules) return [];
  const key = conditionKey(doc.source);
  if (key === null) return [];
  const ruleIds = otherRules(ctx)
    .filter((rule) => conditionKey(rule.conditionExpression ?? '') === key)
    .map((rule) => rule.id);
  if (ruleIds.length === 0) return [];
  return [{ code: 'duplicate-condition', severity: 'warning', span: null, data: { ruleIds } }];
}
