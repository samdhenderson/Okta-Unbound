/**
 * @module sidepanel/selection/verbs/ruleAdminTargets
 * @description The rule builder's admin-group preflight: what reading a target group's admin
 * roles found, and the sentences the confirm and the builder state from it.
 *
 * @remarks
 * - Only targets the draft adds are read, and only when Save or Create is pressed, never per
 *   pick. The cost is one `GET /api/v1/groups/{id}/roles` per added group, per press.
 * - A group that holds admin roles blocks the save: the builder shows it beside the target with
 *   a remove fix, and the confirm refuses. What Okta itself does with such a rule is the pending
 *   fact `adminGroupTargetRejected`, worded by its own `adminTargetNote`.
 * - A read Okta refused (`403`) or that failed is stated as not checked, never as clear.
 * - Codes only drive the gate. Every sentence here is built from a code, never read back
 *   (`docs/claims.md`).
 *
 * @see docs/rule-builder.md
 */
import {
  RULE_CONDITION_FACTS,
  adminTargetNote,
  type RuleConditionFacts,
} from '@/shared/rules/ruleConditionFacts';

/** What reading one target group's admin roles found. */
export type AdminTargetCheck =
  /** The group holds admin roles; their labels as Okta reported them. */
  | { readonly kind: 'admin'; readonly roles: readonly string[] }
  /** The read succeeded and the group holds no admin role. */
  | { readonly kind: 'clear' }
  /**
   * The read did not complete. `forbidden`: Okta answered `403` for this session.
   * `failed`: any other failure, or the read never ran.
   */
  | { readonly kind: 'not-checked'; readonly reason: 'forbidden' | 'failed' };

/** Each read group's check, by group id. */
export type AdminTargetReport = ReadonlyMap<string, AdminTargetCheck>;

/** Read the admin roles of the given groups. Resolves; a failed read is `not-checked`. */
export type CheckAdminTargets = (groupIds: readonly string[]) => Promise<AdminTargetReport>;

/** A group id's display name, or the id itself. */
const nameOf = (id: string, names: Readonly<Record<string, string>>) => names[id] ?? id;

/**
 * The sentence for a group whose roles were not read.
 *
 * @param groupName - The group's display name.
 * @param reason - Why the read did not complete.
 */
export function adminNotCheckedText(groupName: string, reason: 'forbidden' | 'failed'): string {
  return reason === 'forbidden'
    ? `Admin roles on ${groupName}: not checked. Okta refused this session’s read of the group’s roles (403).`
    : `Admin roles on ${groupName}: not checked. The read of the group’s roles failed.`;
}

/**
 * The sentence for a group that holds admin roles: the roles as read, Okta's
 * response per the pending fact, and what to do.
 *
 * @param groupName - The group's display name.
 * @param facts - Defaults to `RULE_CONDITION_FACTS`.
 */
export function adminTargetBlockText(
  groupName: string,
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string {
  return `${adminTargetNote(groupName, facts)} Remove it from the rule’s target groups to save.`;
}

/** The added targets the report found holding admin roles, in the order given. */
export function adminTargetIds(report: AdminTargetReport, groupIds: readonly string[]): string[] {
  return groupIds.filter((id) => report.get(id)?.kind === 'admin');
}

/** What the preflight does with a report. */
export type AdminPreflight =
  | { readonly blocked: true; readonly message: string; readonly lines: readonly string[] }
  | { readonly blocked: false; readonly lines: readonly string[] };

/**
 * Read the added targets and say what the confirm must: a refusal when any holds
 * admin roles, else one line per group that was not checked.
 *
 * @param check - The builder's read; absent, nothing is read and nothing said.
 * @param added - The target ids this save adds.
 * @param names - Display names by id.
 * @param facts - Defaults to `RULE_CONDITION_FACTS`.
 */
export async function adminPreflight(
  check: CheckAdminTargets | undefined,
  added: readonly string[],
  names: Readonly<Record<string, string>>,
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): Promise<AdminPreflight> {
  if (!check || added.length === 0) return { blocked: false, lines: [] };
  const report = await check(added);
  const admins = adminTargetIds(report, added);
  if (admins.length > 0) {
    return {
      blocked: true,
      message:
        admins.length === 1
          ? 'A group this save adds holds admin roles, so nothing will be saved.'
          : `${admins.length} groups this save adds hold admin roles, so nothing will be saved.`,
      lines: admins.map((id) => adminTargetBlockText(nameOf(id, names), facts)),
    };
  }
  const lines = added.flatMap((id) => {
    const found = report.get(id) ?? { kind: 'not-checked', reason: 'failed' };
    return found.kind === 'not-checked'
      ? [adminNotCheckedText(nameOf(id, names), found.reason)]
      : [];
  });
  return { blocked: false, lines };
}
