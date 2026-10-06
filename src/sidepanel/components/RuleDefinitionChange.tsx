/**
 * @module sidepanel/components/RuleDefinitionChange
 * @description The difference between two moments of one rule's definition —
 * its name, its target groups, and its match expression — as the action history
 * and its undo confirmation show it.
 *
 * Only what changed is listed, except the expression: a condition edit is about
 * the condition, so it always prints — both sides when they differ, once and
 * marked unchanged when they do not. Which part changed is decided by
 * `diffRuleDefinition`, never by comparing rendered text.
 *
 * The history holds group **ids**, not names, so target groups print as counts
 * and the expression's group literals stay in their raw quoted form.
 *
 * Security: rule names and expressions are tenant configuration rendered through
 * React's escaping via `RuleExpressionText`. This component logs nothing.
 */
import React from 'react';
import { RuleExpressionText } from './shared';
import type { RuleDefinitionState } from '../../shared/undoTypes';
import { diffRuleDefinition } from '../../shared/rules/ruleDefinitionDiff';
import { pluralize, type NounForms } from '../../shared/utils/plural';

/**
 * Which way the change reads: `edit` is what an edit did (`from` is the rule
 * before it); `restore` is what an undo will do (`from` is what the edit left).
 */
export type RuleDefinitionChangeDirection = 'edit' | 'restore';

/** The two side labels per direction. */
const SIDE_LABEL: Record<RuleDefinitionChangeDirection, { from: string; to: string }> = {
  edit: { from: 'Before', to: 'After' },
  restore: { from: 'Set by this edit', to: 'Will be restored' },
};

/** The noun for a group count. */
const GROUP: NounForms = { one: 'target group', other: 'target groups' };

/** Props for {@link RuleDefinitionChange}. */
export interface RuleDefinitionChangeProps {
  /** The earlier side: the rule before the edit, or — for a restore — as the edit left it. */
  from: RuleDefinitionState;
  /** The later side: the rule after the edit, or — for a restore — as it will be put back. */
  to: RuleDefinitionState;
  /** How the two sides are labelled. See {@link RuleDefinitionChangeDirection}. */
  direction: RuleDefinitionChangeDirection;
}

/** One labelled entry in the change list. */
const Entry: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="space-y-1">
    <dt className="text-xs font-medium text-neutral-600">{label}</dt>
    <dd className="text-sm text-pretty break-words text-neutral-900">{children}</dd>
  </div>
);

/** `from → to` with the arrow announced in words. */
const Arrow: React.FC = () => (
  <>
    <span aria-hidden="true"> → </span>
    <span className="sr-only"> to </span>
  </>
);

/**
 * A rule definition's change between two moments: name and target groups when
 * they moved, and the condition always.
 *
 * @param props - See {@link RuleDefinitionChangeProps}.
 */
const RuleDefinitionChange: React.FC<RuleDefinitionChangeProps> = ({ from, to, direction }) => {
  const diff = diffRuleDefinition(from, to);
  const labels = SIDE_LABEL[direction];
  const groupsChanged = diff.addedGroupIds.length > 0 || diff.removedGroupIds.length > 0;
  const groupDelta = [
    diff.addedGroupIds.length > 0 ? `${diff.addedGroupIds.length} added` : null,
    diff.removedGroupIds.length > 0 ? `${diff.removedGroupIds.length} removed` : null,
  ].filter((part): part is string => part !== null);

  return (
    <dl className="space-y-2">
      {diff.renamed && (
        <Entry label="Name">
          {from.name}
          <Arrow />
          {to.name}
        </Entry>
      )}

      {groupsChanged && (
        <Entry label="Target groups">
          {pluralize(from.groupIds.length, GROUP)}
          <Arrow />
          {pluralize(to.groupIds.length, GROUP)} ({groupDelta.join(', ')})
        </Entry>
      )}

      {diff.expressionChanged ? (
        <>
          <Entry label={`Condition — ${labels.from}`}>
            <RuleExpressionText text={from.expression} tone="subdued" />
          </Entry>
          <Entry label={`Condition — ${labels.to}`}>
            <RuleExpressionText text={to.expression} />
          </Entry>
        </>
      ) : (
        <Entry label="Condition (unchanged)">
          <RuleExpressionText text={to.expression} />
        </Entry>
      )}
    </dl>
  );
};

export default RuleDefinitionChange;
