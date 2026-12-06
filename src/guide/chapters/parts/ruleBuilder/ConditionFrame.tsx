/**
 * @module guide/chapters/parts/ruleBuilder/ConditionFrame
 * @description The Condition section of the Rules chapter's builder scenes.
 * @see docs/guide.md
 */
import React from 'react';
import ConditionEditor from '../../../../sidepanel/components/rules/builder/ConditionEditor';
import type { LintContext } from '../../../../shared/rules/builder/lint';
import { DEMO_USER_PROFILE_SCHEMA } from '../../../../sidepanel/demo/profileSchema';
import { formattedRules } from '../ruleBuilderFixtures';
import { useGuideLint, type GuideBuilder } from './useGuideBuilder';

/** Names a demo rule id a finding points at. */
const ruleNames = new Map(formattedRules.map((rule) => [rule.id, rule.name]));

interface ConditionFrameProps {
  work: GuideBuilder;
  ctx: LintContext;
  /** Why Save or Create is withheld, or `null` when it is offered. */
  notice: string | null;
}

/** The Condition section, wired to the guide's draft, described the way the rung describes it. */
export const ConditionFrame: React.FC<ConditionFrameProps> = ({ work, ctx, notice }) => {
  const lintResult = useGuideLint(work, ctx);
  const { rule, builder, history, suggestions, mode } = work;
  const base = rule
    ? 'Okta evaluates this against every user in the org.'
    : 'The condition a new rule would evaluate against every user in the org.';
  return (
    <ConditionEditor
      description={notice ? `${base} ${notice}` : base}
      mode={mode}
      builder={{ ...builder, setSource: history.edit }}
      history={history}
      isActive={false}
      suggestions={suggestions}
      lint={lintResult}
      schema={DEMO_USER_PROFILE_SCHEMA}
      ruleNameById={(id) => ruleNames.get(id)}
    />
  );
};
