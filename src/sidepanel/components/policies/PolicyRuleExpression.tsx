/**
 * @module sidepanel/components/policies/PolicyRuleExpression
 * @description An `ACCESS_POLICY` rule's custom expression on the Policies tab: read as
 * sentences, with the expression as written beneath, and a draft to copy on request.
 *
 * @remarks
 * - The expression is one condition among the rule's others (Okta: "All policy conditions, as
 *   well as conditions for at least one rule must be met"), so the view states only what the
 *   expression requires, never the rule's verdict.
 * - An `elCondition` the panel cannot read is named as such, never shown as none, and an empty
 *   one is named empty.
 * - The policy's kind decides the reading. An app sign-in policy reads the sign-in context; the
 *   Okta account management policy also reads `accessRequest`.
 * - A policy that does not state its kind is read neutrally over every source either reads,
 *   and no draft is offered for it.
 */

import React, { useId, useMemo, useState } from 'react';
import type { AccessPolicyKind, PolicyRuleCustomExpression } from '../../../shared/schemas/okta';
import { Button, Eyebrow } from '../shared';
import RawExpressionWell from '../shared/RawExpressionWell';
import { KEPT_REASON_TEXT } from '../rules/builder/sentence/sentenceLabels';
import CustomExpressionDraft from './CustomExpressionDraft';
import { customExpressionLines, type CustomExpressionSurface } from './customExpressionLines';
import { NO_EXPRESSION_SCHEMA, type CustomExpressionSchema } from './customExpressionTypes';

/** Props for {@link PolicyRuleExpression}. */
export interface PolicyRuleExpressionProps {
  /** The rule's custom expression, as read from its conditions. */
  custom: PolicyRuleCustomExpression;
  /** The profile schema: `contains` on a profile attribute reads by its type. */
  schema?: CustomExpressionSchema;
  /**
   * The policy's kind, from its `_embedded.resourceType`. Absent when the policy does not state
   * it.
   */
  policyKind?: AccessPolicyKind;
}

/** Indentation per nesting depth; deeper nesting stays at the last step. */
const INDENT = ['pl-0', 'pl-4', 'pl-8', 'pl-12'] as const;

/** The root line's words for a policy whose kind is not stated. */
const NEUTRAL_PHRASE = 'Matches when';

/** **Draft a change** and the draft it opens. */
const DraftToggle: React.FC<{
  text: string;
  schema: CustomExpressionSchema;
  surface: CustomExpressionSurface;
}> = ({ text, schema, surface }) => {
  const [drafting, setDrafting] = useState(false);
  const draftId = useId();
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        expanded={drafting}
        controls={draftId}
        onClick={() => setDrafting((open) => !open)}
      >
        {drafting ? 'Close the draft' : 'Draft a change'}
      </Button>
      <div id={draftId}>
        {drafting && <CustomExpressionDraft initial={text} schema={schema} surface={surface} />}
      </div>
    </>
  );
};

/** The read view for an expression the panel holds. */
const ExpressionReadout: React.FC<{
  text: string;
  schema: CustomExpressionSchema;
  policyKind?: AccessPolicyKind;
}> = ({ text, schema, policyKind }) => {
  // Unstated kind: read over every source either kind reads, so nothing is
  // kept as "outside" a surface the policy may well be.
  const surface: CustomExpressionSurface = policyKind === 'app' ? 'appSignIn' : 'accountManagement';
  const lines = useMemo(
    () =>
      customExpressionLines(text, schema.types, surface, policyKind ? undefined : NEUTRAL_PHRASE),
    [text, schema.types, surface, policyKind],
  );

  return (
    <div className="space-y-2" data-testid="policy-rule-expression">
      <Eyebrow as="h3">Custom expression</Eyebrow>
      <ul className="space-y-1 text-sm text-neutral-900">
        {lines.map((line, i) => (
          <li key={i} className={INDENT[Math.min(line.depth, INDENT.length - 1)]}>
            {line.kept ? (
              <>
                <span className="font-mono text-xs break-all">{line.text}</span>
                <span className="block text-xs text-neutral-600">
                  Kept as written. {KEPT_REASON_TEXT[line.kept]}
                </span>
              </>
            ) : (
              line.text
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-neutral-600">
        The rule’s other conditions, such as who and which network, apply as well.
      </p>
      <RawExpressionWell expression={text} />
      {policyKind === undefined ? (
        <p className="text-xs text-neutral-600">
          This policy does not state whether it is an app sign-in policy or the account management
          policy, so no draft is offered.
        </p>
      ) : (
        <DraftToggle text={text} schema={schema} surface={surface} />
      )}
    </div>
  );
};

/** A rule's custom expression: nothing, a named absence, or the read view. */
const PolicyRuleExpression: React.FC<PolicyRuleExpressionProps> = ({
  custom,
  schema = NO_EXPRESSION_SCHEMA,
  policyKind,
}) => {
  if (custom.kind === 'none') return null;
  if (custom.kind === 'unreadable') {
    return (
      <p className="text-xs text-neutral-600" data-testid="policy-rule-expression-unreadable">
        This rule has a custom expression the panel cannot read: its condition is not text.
      </p>
    );
  }
  if (custom.kind === 'blank') {
    return (
      <p className="text-xs text-neutral-600" data-testid="policy-rule-expression-blank">
        This rule’s custom expression is set, and empty.
      </p>
    );
  }
  return <ExpressionReadout text={custom.text} schema={schema} policyKind={policyKind} />;
};

export default PolicyRuleExpression;
