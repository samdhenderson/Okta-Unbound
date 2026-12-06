/**
 * @module sidepanel/components/users/MembershipRuleEvidence
 * @description One attributed rule inside a Groups-pane row's disclosure: the rule, the profile
 * attributes its condition reads, and the condition itself explained clause by clause against
 * the user.
 *
 * @remarks
 * - With a user, the ledger's per-clause evidence lines state what the rule reads (and omit
 *   reads the evaluator could not resolve). The "Reads" strip renders only when there is no user
 *   and so no ledger.
 * - It carries no caption: the row's verdict badge already says how much the attribution is
 *   worth, and repeating that once per rule stacks hedges.
 * - Rule names and condition text are untrusted Okta data, rendered as escaped React text and
 *   read by the shared rule parser rather than a regex or `eval`.
 */
import React from 'react';
import type jsep from 'jsep';
import { Badge, ClauseLedger, EntityLink, Eyebrow, type GroupNameResolver } from '../shared';
import { parseRuleExpression, type RuleGroupContext } from '../../../shared/ruleEvaluator';
import { conditionExpressionOf } from '../../../shared/membership/ruleExpression';
import type { MembershipRule, OktaUser } from '../../../shared/types';

/** Recursion guard for the attribute walk: conditions are untrusted input. */
const MAX_WALK_DEPTH = 64;

/** Cap on the chips one rule card renders; a pathological condition cannot flood the row. */
const MAX_ATTRIBUTE_CHIPS = 12;

/** Whether an arbitrary node value from the AST is itself an expression node. */
function isExpressionNode(value: unknown): value is jsep.Expression {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string'
  );
}

/**
 * Collect the `user.*` profile attributes a parsed condition reads.
 *
 * Walks the AST rather than pattern-matching the text: `user.department ==
 * "user.title"` names **one** attribute, and any regex over the expression reports
 * two. The tree comes from `parseRuleExpression`, the same memoised parse the
 * evaluator and the clause explainer use.
 *
 * @param found - Accumulator, in first-appearance order.
 */
function collectUserAttributes(node: jsep.Expression, found: Set<string>, depth: number): void {
  if (depth > MAX_WALK_DEPTH || found.size >= MAX_ATTRIBUTE_CHIPS) return;

  if (node.type === 'MemberExpression') {
    const member = node as jsep.MemberExpression;
    const object = member.object;
    const property = member.property;
    if (
      !member.computed &&
      object.type === 'Identifier' &&
      (object as jsep.Identifier).name === 'user' &&
      property.type === 'Identifier'
    ) {
      found.add((property as jsep.Identifier).name);
      return;
    }
  }

  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (isExpressionNode(item)) collectUserAttributes(item, found, depth + 1);
      }
    } else if (isExpressionNode(value)) {
      collectUserAttributes(value, found, depth + 1);
    }
  }
}

/**
 * The profile attributes one condition reads, in the order it reads them. An
 * unparseable condition yields **no** chips rather than an empty "Reads" row,
 * which would state as fact that the rule reads nothing.
 *
 * @returns Attribute names without their `user.` prefix.
 */
function conditionAttributes(expression: string): string[] {
  const parsed = parseRuleExpression(expression);
  if (!parsed.ok) return [];

  const found = new Set<string>();
  try {
    collectUserAttributes(parsed.ast, found, 0);
  } catch {
    // A pathologically nested expression can exhaust the stack: degrade to
    // "no chips", never to a wrong list.
    return [];
  }
  return [...found];
}

/** Props for {@link MembershipRuleEvidence}. */
export interface RuleEvidenceProps {
  /** One rule this membership is attributed to. */
  rule: MembershipRule;
  /** The user to explain the rule's condition against; omitted, the raw condition is shown. */
  user?: OktaUser;
  /**
   * The same user's **complete** group list, so the ledger can resolve
   * `isMemberOf*` instead of reporting "Cannot be determined". Threaded down from
   * the pane, never rebuilt here. **Absent is not empty**: omitted, those clauses
   * stay honestly unevaluated, where a partial list would report groups the user
   * *is* in as clauses they failed.
   */
  groupContext?: RuleGroupContext;
  /**
   * Names the group ids {@link groupContext} cannot: the ones this user is not a
   * member of. Passed straight through to the ledger.
   */
  resolveGroupName?: GroupNameResolver;
}

/** One attributed rule: a link to it, what its condition reads, and the condition. */
const MembershipRuleEvidence: React.FC<RuleEvidenceProps> = ({
  rule,
  user,
  groupContext,
  resolveGroupName,
}) => {
  const expression = conditionExpressionOf(rule);
  // With a user, the ledger's `path → value` evidence lines are the one statement
  // of what the rule reads; the strip is the fallback for the no-user path only.
  const attributes = user ? [] : conditionAttributes(expression);

  return (
    <div className="rounded-md border border-neutral-200 bg-canvas p-(--sp-card)">
      <EntityLink type="rule" id={rule.id} name={rule.name} />

      {attributes.length > 0 && (
        <div className="mt-2">
          <Eyebrow className="mb-1 block">Reads</Eyebrow>
          <div className="flex flex-wrap gap-(--sp-inline)">
            {attributes.map((attribute) => (
              <Badge key={attribute} variant="neutral" className="font-mono">
                {attribute}
              </Badge>
            ))}
          </div>
        </div>
      )}

      <div className="mt-2">
        <Eyebrow className="mb-1 block">Condition</Eyebrow>
        {user ? (
          <ClauseLedger
            expression={expression}
            user={user}
            groupContext={groupContext}
            resolveGroupName={resolveGroupName}
          />
        ) : (
          <code className="block overflow-x-auto whitespace-pre-wrap break-words rounded-md border border-neutral-200 bg-white p-2 font-mono text-xs text-neutral-900">
            {expression || 'No condition expression'}
          </code>
        )}
      </div>
    </div>
  );
};

export default MembershipRuleEvidence;
