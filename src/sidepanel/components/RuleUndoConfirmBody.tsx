/**
 * @module sidepanel/components/RuleUndoConfirmBody
 * @description The two rule confirm bodies of `AuditLogUndoModal`: what an undo of a rule
 * target-group edit ({@link RuleTargetsConfirmBody}) or a rule condition edit
 * ({@link RuleConditionConfirmBody}) will write back.
 *
 * @remarks
 * - A target-group edit is stated as counts and the previous name, since the history holds
 *   group ids, not names.
 * - A condition edit shows the definition going back (name, groups and expression) through
 *   `RuleDefinitionChange`, and states what happens to memberships through the
 *   `conditionEditRemovesNonMatching` fact's copy, which asserts once that fact is verified and
 *   names the absence while it is pending.
 * - Rule names and expressions are tenant data rendered through React's escaping. Nothing here
 *   logs.
 */
import React from 'react';
import type {
  UpdateRuleConditionMetadata,
  UpdateRuleTargetsMetadata,
} from '../../shared/undoTypes';
import RuleDefinitionChange from './RuleDefinitionChange';
import { diffGroupIds } from '../../shared/rules/ruleTargets';
import {
  RULE_CONDITION_FACTS,
  conditionRestoreConsequence,
  type RuleConditionFacts,
} from '../../shared/rules/ruleConditionFacts';
import { pluralize, type NounForms } from '../../shared/utils/plural';

/** The noun for a group count. */
const GROUP: NounForms = { one: 'target group', other: 'target groups' };

/** Props for {@link RuleTargetsConfirmBody}. */
export interface RuleTargetsConfirmBodyProps {
  /** The target-group edit being undone. */
  metadata: UpdateRuleTargetsMetadata;
}

/**
 * The confirm body for a rule target-group edit: how many groups go back, what
 * that adds and removes, and the previous name when the edit renamed the rule.
 */
export const RuleTargetsConfirmBody: React.FC<RuleTargetsConfirmBodyProps> = ({ metadata }) => {
  const { added, removed } = diffGroupIds(metadata.after.groupIds, metadata.before.groupIds);
  const changes = [
    added.length > 0 ? `adds back ${pluralize(added.length, GROUP)}` : null,
    removed.length > 0 ? `removes ${pluralize(removed.length, GROUP)}` : null,
  ].filter((part): part is string => part !== null);

  return (
    <div className="space-y-(--sp-card)">
      <p className="text-sm text-pretty text-neutral-700">
        {metadata.after.name} will be set back to the{' '}
        {pluralize(metadata.before.groupIds.length, GROUP)} it had before this edit
        {changes.length > 0 ? `, which ${changes.join(' and ')}` : ''}.
      </p>
      {metadata.before.name !== metadata.after.name && (
        <p className="text-sm text-pretty text-neutral-700">
          Its name will be set back to {metadata.before.name}.
        </p>
      )}
      <p className="text-xs text-pretty text-neutral-600">
        An active rule is deactivated while its groups are saved, then activated again. This is a
        new write rather than a reversal, with its own entry in this history linked to the one it
        undoes.
      </p>
    </div>
  );
};

/** Props for {@link RuleConditionConfirmBody}. */
export interface RuleConditionConfirmBodyProps {
  /** The condition edit being undone. */
  metadata: UpdateRuleConditionMetadata;
  /** The facts the membership sentence branches on; defaults to `RULE_CONDITION_FACTS`. */
  facts?: RuleConditionFacts;
}

/**
 * The confirm body for a rule condition edit: the definition the edit left, the
 * one it will be set back to, and what that means for memberships.
 */
export const RuleConditionConfirmBody: React.FC<RuleConditionConfirmBodyProps> = ({
  metadata,
  facts = RULE_CONDITION_FACTS,
}) => (
  <div className="space-y-(--sp-card)">
    <p className="text-sm text-pretty text-neutral-700">
      {metadata.after.name} will be set back to the definition it had before this edit.
    </p>
    <RuleDefinitionChange from={metadata.after} to={metadata.before} direction="restore" />
    <p className="text-sm text-pretty text-neutral-700">{conditionRestoreConsequence(facts)}</p>
    <p className="text-xs text-pretty text-neutral-600">
      An active rule is deactivated while it is saved, then activated again. This is a new write
      rather than a reversal, with its own entry in this history linked to the one it undoes.
    </p>
  </div>
);
