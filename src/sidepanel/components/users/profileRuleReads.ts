/**
 * @module sidepanel/components/users/profileRuleReads
 * @description Maps each profile attribute to the group rules that **read it and
 * currently grant this user access** — the fact that turns the Profile pane from a
 * data dump into an explanation.
 *
 * A rule qualifies only when it is `ACTIVE` and targets at least one group this
 * user is a member of. "Targets a group they are in" is the honest available test:
 * Okta does not report, per membership, which rule put the user there, so this
 * module deliberately does **not** narrow to `membership.rules`, whose entries are
 * candidates rather than answers under `inferred`/`ambiguous`.
 *
 * Pure and synchronous. The attribute references are the {@link AttributeRead}s
 * {@link explainRuleExpression} collected off the AST — the app's one parse of a
 * rule condition — plus {@link FormattedRule.userAttributes} from the API
 * boundary. Nothing here fetches or re-scans clause text.
 *
 * Keys are filtered through {@link isExcludedProfileField}, so a security or
 * recovery key can never enter the map even if a tenant rule references one.
 */
import type { FormattedRule, GroupMembership, OktaUser } from '../../../shared/types';
import {
  explainRuleExpression,
  type ClauseTreeNode,
} from '../../../shared/rules/explainExpression';
import { isExcludedProfileField } from '../../../shared/utils/profileFields';

/**
 * Which rules read each attribute: attribute **Okta name** to the names of the
 * qualifying rules, de-duplicated.
 *
 * An absent key is the answer *no qualifying rule reads this attribute* — the map
 * is never populated with an empty array, so `name in reads` is a safe test. That
 * makes the map itself unable to say "nobody looked": a producer that could not
 * compute the answer hands consumers `undefined` **instead of** an empty map,
 * never `{}`, which would state a finding about every attribute on the profile.
 */
export type ProfileRuleReads = Record<string, string[]>;

/**
 * The Okta attribute name behind one {@link AttributeRead.path}, or `undefined`
 * for a path this module cannot name. The explainer normalises every read to
 * `user.<identifier>` or `user["<key>"]`, so this un-normalises a known shape
 * rather than parsing tenant text; anything else is skipped.
 */
function attributeNameOf(path: string): string | undefined {
  if (path.startsWith('user.')) return path.slice('user.'.length) || undefined;
  if (path.startsWith('user["') && path.endsWith('"]')) {
    try {
      const parsed: unknown = JSON.parse(path.slice('user['.length, -1));
      return typeof parsed === 'string' && parsed !== '' ? parsed : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** Add every attribute read under one clause-tree node to `into`. */
function collectReads(node: ClauseTreeNode, into: Set<string>): void {
  if (node.node === 'connective') {
    for (const child of node.children) collectReads(child, into);
    return;
  }
  for (const read of node.reads) {
    const name = attributeNameOf(read.path);
    if (name !== undefined) into.add(name);
  }
}

/**
 * The profile attributes one rule's condition reads. Two sources, unioned rather
 * than ranked, because each covers the other's gap: the explainer's AST-derived
 * {@link AttributeRead}s omit a read the evaluator could not resolve for a reason
 * other than absence, and `userAttributes` is the only source that survives an
 * expression the parser rejected outright.
 */
function attributesReadBy(rule: FormattedRule, user: OktaUser): Set<string> {
  const names = new Set<string>();

  const expression = rule.conditionExpression ?? '';
  if (expression !== '') {
    // `rule.condition` is the display string, with `user.` stripped out, so it
    // cannot be parsed for references.
    collectReads(explainRuleExpression(expression, user).tree, names);
  }

  for (const name of rule.userAttributes ?? []) names.add(name);

  return names;
}

/** Whether a rule currently grants this user access. */
function grantsAccess(rule: FormattedRule, memberGroupIds: ReadonlySet<string>): boolean {
  if (rule.status !== 'ACTIVE') return false;
  return rule.groupIds.some((groupId) => memberGroupIds.has(groupId));
}

/**
 * Which rules read each of this user's profile attributes, restricted to the
 * rules that currently grant them access.
 *
 * @param memberships - The user's group memberships. A rule qualifies by feeding
 *   one of these groups.
 * @returns A {@link ProfileRuleReads}: attribute **Okta name** (matching
 *   `AttributeDescriptor.name`) to the names of the qualifying rules that read it,
 *   de-duplicated and in the order the rules were given. Attributes no qualifying
 *   rule reads are absent from the map — never present with an empty array, so
 *   `name in reads` is a safe test. Callers that could not run this function at all
 *   pass `undefined` on rather than `{}`.
 */
export function profileRuleReads(
  rules: readonly FormattedRule[],
  user: OktaUser,
  memberships: readonly GroupMembership[],
): ProfileRuleReads {
  const memberGroupIds = new Set(memberships.map((membership) => membership.group.id));
  const reads: ProfileRuleReads = {};

  for (const rule of rules) {
    if (!grantsAccess(rule, memberGroupIds)) continue;

    for (const name of attributesReadBy(rule, user)) {
      // Defence in depth: the inventory already filters these, but the map is a
      // public return value and must not carry one either.
      if (isExcludedProfileField(name)) continue;
      const named = reads[name] ?? (reads[name] = []);
      if (!named.includes(rule.name)) named.push(rule.name);
    }
  }

  return reads;
}
