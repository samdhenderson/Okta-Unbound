/**
 * @module sidepanel/components/groups/detail/GroupRulesSection
 * @description The two rule relationships a group can have, listed separately.
 *
 * A rule either **assigns members into** the group (`assignUserToGroups`) or
 * **consults** it in its condition (`isMemberOfAnyGroup("…")`). Those are opposite
 * facts — one populates the group, the other reads it — and the groups-list badge
 * conflated them by summing the two counts. This section never does: two headed
 * lists, each with its own loading / empty / error state.
 *
 * Presentational; the caller owns
 * {@link sidepanel/hooks/useGroupSource.useGroupSource} and
 * {@link sidepanel/hooks/useGroupRuleReferences.useGroupRuleReferences}.
 *
 * Each row is a {@link RuleCard} — the same row the Rules tab renders — plus a
 * read-only `When` line printing the rule's condition through the shared
 * {@link sidepanel/components/shared/RuleExpressionText}, so "what does that rule
 * actually say?" is answered without leaving the group (`I-031`). Pressing a row
 * opens the rule's own detail rung on the Rules tab.
 *
 * No write verb is wired here: this section cannot activate or deactivate a
 * rule, and the rung that can is one press away.
 *
 * Ticking a row here and ticking the same rule on the Rules tab are one basket
 * entry, keyed by `{kind: 'rule', id}`. `useRungSelection` resolves against the
 * union of both lists, since a rule can appear under either heading. No
 * Select-all: this section has no verb strip to report a refusal on.
 */
import React, { useMemo } from 'react';
import {
  DetailSection,
  ListSelectionControls,
  LoadingSpinner,
  ReadFailureAlert,
  SelectModeScope,
  useSelectMode,
  RuleExpressionText,
  type GroupNameResolver,
} from '../../shared';
import type { ReadFailure } from '../../../../shared/readFailure';
import RuleCard from '../../RuleCard';
import { useRungSelection } from '../../../selection/useRungSelection';
import type { FeedingRule, SourceStatus } from '../../../hooks/useGroupSource';
import type { ReferencingRule } from '../../../hooks/useGroupRuleReferences';
import type { FormattedRule } from '../../../../shared/types';

/** How a rule's row is labelled once it is in the selection basket. */
const ruleName = (rule: FormattedRule) => rule.name;

/**
 * The rule's condition, stated under its row. Read-only by construction: a
 * label, the expression, and nothing pressable except the group badges
 * {@link RuleExpressionText} resolves. It wraps rather than scrolls — a
 * horizontal scroller this narrow hides the end of the line it exists to show.
 */
const RuleConditionLine: React.FC<{
  rule: FormattedRule;
  resolveGroupName?: GroupNameResolver;
}> = ({ rule, resolveGroupName: resolveFromHost }) => {
  /*
    Two sources, per-rule map first. `allGroupNamesMap` is populated only by
    `fetchGroupRulesRequest` with `resolveGroupNames: true`, which this rung's
    loader does not use — so here the host's resolver is what actually answers.
    The map stays first for the paths that do populate it.
  */
  const names = rule.allGroupNamesMap;
  const resolveGroupName = useMemo<GroupNameResolver | undefined>(
    () => (groupId) => names?.[groupId] ?? resolveFromHost?.(groupId),
    [names, resolveFromHost],
  );

  const expression = rule.conditionExpression || rule.condition;
  if (!expression) return null;

  return (
    // Spacing exception: `py-1.5` is a fixed inset for a one-line inline callout, not a
    // ListRow. `--sp-row-y` (8-12px) would grow the callout past the row it annotates.
    <div className="mt-1 flex items-baseline gap-(--sp-inline) rounded-md border border-neutral-200 bg-neutral-50 px-(--sp-inline) py-1.5">
      <span className="shrink-0 text-xs font-medium text-neutral-500">When</span>
      <RuleExpressionText
        text={expression}
        resolveGroupName={resolveGroupName}
        className="min-w-0 flex-1 font-mono text-xs whitespace-pre-wrap text-neutral-900"
      />
    </div>
  );
};

/** One headed rule list with its own async triad. */
const RuleRelationList: React.FC<{
  heading: string;
  hint: string;
  status: SourceStatus;
  failure: ReadFailure | null;
  /** What failed, as the alert's first line. */
  failedSubject: string;
  onRetry?: () => void;
  emptyMessage: string;
  rules: FormattedRule[];
  onNavigateToRule?: (ruleId: string) => void;
  resolveGroupName?: GroupNameResolver;
  selectedRuleIds: Set<string>;
  onToggleSelect: (ruleId: string) => void;
}> = ({
  heading,
  hint,
  status,
  failure,
  failedSubject,
  onRetry,
  emptyMessage,
  rules,
  onNavigateToRule,
  resolveGroupName,
  selectedRuleIds,
  onToggleSelect,
}) => (
  <div>
    <h3 className="text-xs font-medium text-neutral-600">
      {heading}
      {status === 'done' && ` (${rules.length})`}
    </h3>
    <p className="mt-0.5 text-xs text-neutral-500">{hint}</p>
    <div className="mt-2">
      {status === 'loading' || status === 'idle' ? (
        <LoadingSpinner size="sm" message="Loading rules…" centered />
      ) : status === 'error' ? (
        <ReadFailureAlert
          subject={failedSubject}
          failure={failure ?? { code: 'unreported' }}
          onRetry={onRetry}
        />
      ) : rules.length === 0 ? (
        <p className="text-sm text-neutral-500">{emptyMessage}</p>
      ) : (
        <div className="space-y-2">
          {rules.map((rule) => (
            <div key={rule.id}>
              {/* `onOpenInRulesTab`, never `onOpenRule`: this tab's view stack is
                  showing a *group*, so it has no rule rung to push. With neither
                  handler the row is inert by design. */}
              <RuleCard
                rule={rule}
                onOpenInRulesTab={onNavigateToRule}
                selected={selectedRuleIds.has(rule.id)}
                onToggleSelect={onToggleSelect}
              />
              {/* Outside the row, never inside it: the row is covered by a stretched
                  button, and a badge under that overlay would be unreachable. */}
              <RuleConditionLine rule={rule} resolveGroupName={resolveGroupName} />
            </div>
          ))}
        </div>
      )}
    </div>
  </div>
);

/** Props for {@link GroupRulesSection}. */
interface GroupRulesSectionProps {
  /** Rules whose `assignUserToGroups` targets this group. */
  assigningRules: FeedingRule[];
  /** Status of the assigning-rules load. */
  assigningStatus: SourceStatus;
  /** Why the assigning-rules load failed, or `null`. */
  assigningFailure: ReadFailure | null;
  /** Reloads the assigning rules; offered as Retry for a retryable failure. */
  onRetryAssigning?: () => void;
  /** Rules whose condition expression names this group by id. */
  referencingRules: ReferencingRule[];
  /** Status of the referencing-rules load. */
  referencingStatus: SourceStatus;
  /** Why the referencing-rules load failed, or `null`. */
  referencingFailure: ReadFailure | null;
  /** Reloads the referencing rules; offered as Retry for a retryable failure. */
  onRetryReferencing?: () => void;
  /** Opens a rule's detail rung on the Rules tab. Pressing a row is the jump. */
  onNavigateToRule?: (ruleId: string) => void;
  /**
   * Names the group ids inside the conditions rendered here. Supplied by the
   * rung, which owns `useGroupNameResolver`; this section fetches nothing.
   */
  resolveGroupName?: GroupNameResolver;
}

/**
 * Renders the two rule relationships as separate lists: rules that assign into
 * the group, and rules that merely reference it in a condition.
 */
const GroupRulesSection: React.FC<GroupRulesSectionProps> = ({
  assigningRules,
  assigningStatus,
  assigningFailure,
  onRetryAssigning,
  referencingRules,
  referencingStatus,
  referencingFailure,
  onRetryReferencing,
  onNavigateToRule,
  resolveGroupName,
}) => {
  // The full list this rung can tick: the union of both axes, deduped by id, so a
  // rule appearing under both headings resolves consistently wherever it was ticked.
  const allRules = useMemo(() => {
    const byId = new Map<string, FormattedRule>();
    for (const rule of [...assigningRules, ...referencingRules]) byId.set(rule.id, rule);
    return [...byId.values()];
  }, [assigningRules, referencingRules]);

  const { selectedIds: selectedRuleIds, toggleSelect: onToggleSelect } = useRungSelection(
    'rule',
    allRules,
    ruleName,
  );
  // One mode for both lists: they are two halves of one section, and a reader
  // ticking rules does not care which heading a rule sits under.
  const selectMode = useSelectMode();

  return (
    <SelectModeScope mode={selectMode}>
      <DetailSection
        title="Rules"
        // Only once there is a row to tick: a Select over two empty lists is a
        // control with nothing to do.
        actions={
          allRules.length > 0 ? <ListSelectionControls selectMode={selectMode} /> : undefined
        }
      >
        <div className="space-y-4">
          <RuleRelationList
            heading="Assigns members into this group"
            hint="These rules add users here — the group's automated intake."
            status={assigningStatus}
            failure={assigningFailure}
            failedSubject="The rules that assign members did not load."
            onRetry={onRetryAssigning}
            emptyMessage="No rule assigns users to this group. Members are added manually or by app push."
            rules={assigningRules}
            onNavigateToRule={onNavigateToRule}
            resolveGroupName={resolveGroupName}
            selectedRuleIds={selectedRuleIds}
            onToggleSelect={onToggleSelect}
          />

          <RuleRelationList
            heading="References this group in a condition"
            hint="These rules read this group's membership to decide some other group. Only references by group id are detected — a rule matching on group name is not listed."
            status={referencingStatus}
            failure={referencingFailure}
            failedSubject="The rules that reference this group did not load."
            onRetry={onRetryReferencing}
            emptyMessage="No rule condition references this group by id."
            rules={referencingRules}
            onNavigateToRule={onNavigateToRule}
            resolveGroupName={resolveGroupName}
            selectedRuleIds={selectedRuleIds}
            onToggleSelect={onToggleSelect}
          />
        </div>
      </DetailSection>
    </SelectModeScope>
  );
};

export default GroupRulesSection;
