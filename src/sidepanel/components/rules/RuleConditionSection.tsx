/**
 * @module sidepanel/components/rules/RuleConditionSection
 * @description The rule detail rung's *When* card: the condition, the profile
 * attributes it reads, and the way into the condition builder.
 *
 * **Edit condition** sits in this card's `DetailSection.actions` slot, the way
 * *Edit groups* sits in the targets card: its object is this section's data, the
 * condition, so it is not a strip verb (`docs/action-bars.md`). It reads **Draft
 * condition** wherever the builder could not save a changed condition — a pending
 * `putAcceptsExpressionChange`, or a Broken rule — so the label never promises a save
 * the builder will not offer (`ruleBuilderSave.conditionEntryLabel`). When a draft of this rule's condition is held, the slot
 * gives way to a notice in the card that says so and offers **Resume** and
 * **Discard** — the same verb, stated as what it now does.
 */
import React from 'react';
import { Button, DetailSection, RawExpressionWell, type GroupNameResolver } from '../shared';
import type { FormattedRule } from '../../../shared/types';
import type { RuleMatchResult } from '../../../shared/ruleEvaluator';
import { conditionEntryLabel } from './builder/ruleBuilderSave';
import { useRuleConditionFacts } from './builder/useRuleConditionFacts';

/** Props for {@link RuleConditionSection}. */
export interface RuleConditionSectionProps {
  /** The rule being browsed. */
  rule: FormattedRule;
  /** The condition's verdict for the subject in scope; absent until one is chosen. */
  result?: RuleMatchResult;
  /** Names the group ids inside the condition. */
  resolveGroupName?: GroupNameResolver;
  /** Open the condition builder on this rule. Omitted, the card offers no builder. */
  onDraftCondition?: () => void;
  /** Whether a draft of this rule's condition is held. */
  hasDraft?: boolean;
  /** Drop the held draft. Required for the notice to offer **Discard**. */
  onDiscardDraft?: () => void;
}

/**
 * The *When* card.
 *
 * @param props - See {@link RuleConditionSectionProps}.
 */
const RuleConditionSection: React.FC<RuleConditionSectionProps> = ({
  rule,
  result,
  resolveGroupName,
  onDraftCondition,
  hasDraft = false,
  onDiscardDraft,
}) => {
  const showNotice = hasDraft && onDraftCondition !== undefined;
  const entryLabel = conditionEntryLabel(rule.status, useRuleConditionFacts());

  return (
    <DetailSection
      title="When"
      description="The condition Okta evaluates against every user in the org."
      actions={
        onDraftCondition && !showNotice ? (
          <Button variant="secondary" size="sm" icon="pencil" onClick={onDraftCondition}>
            {entryLabel}
          </Button>
        ) : undefined
      }
    >
      {showNotice && (
        <div className="mb-(--sp-card) flex flex-wrap items-center justify-between gap-(--sp-inline) rounded-md border border-primary-highlight bg-info-light p-(--sp-card)">
          <p className="text-sm text-primary-dark">
            Unsaved draft of this condition, held in this panel only.
          </p>
          <div className="flex gap-(--sp-inline)">
            <Button variant="secondary" size="sm" onClick={onDraftCondition}>
              Resume
            </Button>
            {onDiscardDraft && (
              <Button variant="ghost" size="sm" onClick={onDiscardDraft}>
                Discard
              </Button>
            )}
          </div>
        </div>
      )}

      {/*
        The footer states the condition's verdict only once a subject is in
        scope; until then there is no user to evaluate against and it renders
        nothing. The expression still gets the shared renderer's group-id
        badging via `resolveGroupName`.
      */}
      <RawExpressionWell
        expression={rule.conditionExpression || rule.condition}
        result={result}
        resolveGroupName={resolveGroupName}
      />

      {rule.userAttributes.length > 0 && (
        <div className="mt-(--sp-card)">
          <p className="mb-2 text-xs text-neutral-600">Profile attributes it reads</p>
          <div className="flex flex-wrap gap-(--sp-inline)">
            {rule.userAttributes.map((attr) => (
              <span
                key={attr}
                className="rounded-md border border-primary-highlight bg-primary-light px-2.5 py-1 text-sm font-medium text-primary-text"
              >
                {attr}
              </span>
            ))}
          </div>
        </div>
      )}
    </DetailSection>
  );
};

export default RuleConditionSection;
