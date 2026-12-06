/**
 * @module shared/rules/builder/lint/envelope
 * @description Lints on the rule around the condition: its name (blank, over the length
 * limit, or already another rule's) and its target groups (none, or over the limit).
 *
 * @remarks
 * - The limits are Okta's: 50 characters for a rule name and 100 target groups. They are
 *   declared in `shared/rules/ruleEdit`.
 * - The name is trimmed exactly as `planTargetEdit` trims it, so a draft the lint passes is
 *   not refused by the planner for the same reason.
 *
 * @see docs/rule-builder.md
 */

import { RULE_TARGET_FACTS } from '../../ruleTargetFacts';
import { MAX_RULE_NAME_LENGTH, MAX_RULE_TARGETS } from '../../ruleTargets';
import type { Finding, LintContext } from './types';

/**
 * Name and target findings for the draft's envelope. `name-taken` also needs
 * `ctx.rules`, and is checked only while Okta's rule names are held unique
 * (`RULE_TARGET_FACTS.namesAreUnique`).
 *
 * @param ctx - The lint context; needs `envelope`.
 * @returns The envelope's findings, name first.
 */
export function lintEnvelope(ctx: LintContext): Finding[] {
  if (!ctx.envelope) return [];
  const findings: Finding[] = [];
  const name = ctx.envelope.name.trim();
  if (name.length === 0) {
    findings.push({ code: 'name-empty', severity: 'danger', span: null });
  } else if (name.length > MAX_RULE_NAME_LENGTH) {
    findings.push({
      code: 'name-too-long',
      severity: 'danger',
      span: null,
      data: { length: name.length, limit: MAX_RULE_NAME_LENGTH },
    });
  }
  if (name.length > 0 && ctx.rules && RULE_TARGET_FACTS.namesAreUnique) {
    const folded = name.toLowerCase();
    const ruleIds = ctx.rules
      .filter((rule) => rule.id !== ctx.ruleId && rule.name.trim().toLowerCase() === folded)
      .map((rule) => rule.id);
    if (ruleIds.length > 0) {
      findings.push({ code: 'name-taken', severity: 'danger', span: null, data: { ruleIds } });
    }
  }
  const count = new Set(ctx.envelope.groupIds).size;
  if (count === 0) {
    findings.push({ code: 'targets-none', severity: 'danger', span: null });
  } else if (count > MAX_RULE_TARGETS) {
    findings.push({
      code: 'targets-over-limit',
      severity: 'danger',
      span: null,
      data: { count, limit: MAX_RULE_TARGETS },
    });
  }
  return findings;
}
