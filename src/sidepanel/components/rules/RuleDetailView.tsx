/**
 * @module sidepanel/components/rules/RuleDetailView
 * @description The rule detail rung: one rule's condition, the attributes it reads, the groups it
 * feeds, its conflicts and its provenance, under the rung's own `ActionBar`.
 *
 * @remarks
 * - It is a `DetailSection` stack, not tabbed panes: a rule has one condition and three facts
 *   about it, all already in hand.
 * - **In Okta** holds the rule's created and updated dates, which the header does not state,
 *   and the way to Okta's rules page.
 * - It fetches nothing on arrival. Everything here is on the `FormattedRule` the list was
 *   rendering, so `RulesTab` pushes the rung straight from a row with no loading state.
 * - Requests happen only when asked for: a user evaluated against the rule, a target-group edit
 *   (`RuleTargetsEditor`) searched, reviewed and saved through the house `VerbRunner`, or a target
 *   group moved to another loaded rule (`RuleMovePicker`, `useRuleTargetMove`) through that same
 *   runner.
 */
import React, { useMemo } from 'react';
import {
  AlertMessage,
  DetailSection,
  Rung,
  TimestampFacts,
  type GroupNameResolver,
} from '../shared';
import Icon from '../shared/Icon';
import RuleActionBar from './RuleActionBar';
import RuleConditionSection from './RuleConditionSection';
import RuleTargetsEditor from './RuleTargetsEditor';
import RuleUserCheckSection from './RuleUserCheckSection';
import UserPickerModal from '../qualification/UserPickerModal';
import VerbRunner from '../selection/run/VerbRunner';
import { useOktaApi } from '../../hooks/useOktaApi';
import { useRuleUserCheck } from '../../hooks/useRuleUserCheck';
import { useRuleTargetEdit } from '../../hooks/useRuleTargetEdit';
import { useRuleTargetRun } from './useRuleTargetRun';
import { useRuleTargetMove } from './useRuleTargetMove';
import { useRuleArrival, type RuleArrival } from './useRuleArrival';
import RuleMovePicker from './RuleMovePicker';
import type { FormattedRule } from '../../../shared/types';
import { getRelativeTime } from '../../../shared/utils/dateFormat';

/** Props for {@link RuleDetailView}. */
export interface RuleDetailViewProps {
  /** The rule being browsed. */
  rule: FormattedRule;
  /** Okta org origin, for the Admin Console rules-page link. */
  oktaOrigin?: string | null;
  /**
   * Names the group ids inside the condition. Supplied by `RulesTab`, which owns
   * `useGroupNameResolver`; this rung fetches nothing. `rule.allGroupNamesMap`
   * is the first source when the load path populated it.
   */
  resolveGroupName?: GroupNameResolver;
  /** Open the read-only impact preview. Omitted when the rule targets no groups. */
  onPreviewImpact?: () => void;
  /**
   * The tab whose content script serves a qualification check's two requests.
   * `null` (the default) offers no *Check user* verb at all.
   */
  targetTabId?: number | null;
  /** Whether the tab is visible. Gates the picker's search. Defaults to `true`. */
  isActive?: boolean;
  /** Whether the strip's disclosure tier is open. */
  tierOpen: boolean;
  onTierOpenChange: (open: boolean) => void;
  /** True while a confirmed lifecycle write is in flight. */
  isLifecycleLoading?: boolean;
  /** Whether the activation confirm is armed. */
  isConfirmingActivate: boolean;
  onRequestActivate: () => void;
  onCancelActivate: () => void;
  onConfirmActivate: () => void;
  /** Request deactivation. Opens `RuleImpactModal`, which is this verb's confirm. */
  onRequestDeactivate: () => void;
  /**
   * Reload the rules after a target-group write, so the rung states what Okta
   * now holds. With {@link RuleDetailViewProps.onResumeRule}, required for the
   * card to offer **Edit groups** at all.
   */
  onTargetsSaved?: () => void;
  /** Resume (activate) a rule an edit left paused. Required for **Edit groups**. */
  onResumeRule?: (ruleId: string) => void;
  /**
   * Every rule the tab has loaded: the destinations a target group can move
   * to, filtered in memory. Omitted, the edit rows offer no move.
   */
  rules?: readonly FormattedRule[];
  /**
   * Open the condition builder on this rule. Omitted, the *When* card offers no
   * **Draft condition**.
   */
  onDraftCondition?: () => void;
  /** Whether a draft of this rule's condition is held; turns the verb into a notice. */
  hasConditionDraft?: boolean;
  /** Drop the held condition draft, from the notice's **Discard**. */
  onDiscardConditionDraft?: () => void;
  /** Defaults to `true`; pass `false` in a story, where there is nothing to scroll. */
  sticky?: boolean;
  /** A link's destination on this rule: a verb to land on arrival (`useRuleArrival`). */
  arrival?: RuleArrival | null;
  /** Called once {@link RuleDetailViewProps.arrival} has landed or been withheld. */
  onArrivalSpent?: () => void;
}

/**
 * The rule detail rung.
 *
 * The header is not here: `RulesTab` keeps one `PageHeader` and feeds it {@link ruleIdentity}. This
 * opens on the strip and then on its first real section, and never repeats the rule's name, status,
 * id or counts.
 */
const RuleDetailView: React.FC<RuleDetailViewProps> = ({
  rule,
  oktaOrigin,
  resolveGroupName: resolveFromHost,
  onPreviewImpact,
  targetTabId = null,
  isActive = true,
  tierOpen,
  onTierOpenChange,
  isLifecycleLoading,
  isConfirmingActivate,
  onRequestActivate,
  onCancelActivate,
  onConfirmActivate,
  onRequestDeactivate,
  onTargetsSaved,
  onResumeRule,
  rules,
  onDraftCondition,
  hasConditionDraft,
  onDiscardConditionDraft,
  sticky = true,
  arrival = null,
  onArrivalSpent,
}) => {
  const hasConflicts = Boolean(rule.conflicts && rule.conflicts.length > 0);
  // `getRelativeTime` is null for an absent or unparseable date, as in `TimestampFacts`.
  const hasDates = Boolean(getRelativeTime(rule.created) ?? getRelativeTime(rule.lastUpdated));

  // Per-rule map first, host resolver second. `allGroupNamesMap` is populated
  // only when the rules were fetched with `resolveGroupNames: true` and the
  // org's group walk had rows, so a cold snapshot falls through to the resolver.
  const names = rule.allGroupNamesMap;
  const resolveGroupName = useMemo<GroupNameResolver>(
    () => (groupId: string) => names?.[groupId] ?? resolveFromHost?.(groupId),
    [names, resolveFromHost],
  );

  // A subject chosen ad hoc for this rule — the rung fetches nothing about
  // people until asked, and drops it on a rule change.
  const check = useRuleUserCheck({ rule, targetTabId, enabled: isActive });

  // The *Then add to groups* draft, and the run that saves it. `RulesTab` keys
  // this view by rule, so a different rule starts with a clean draft.
  const edit = useRuleTargetEdit(rule);
  // One client for the rung, handed to every hook that writes rather than each
  // mounting its own: a second would be a second `wrapOperation` island, and the
  // ActivityBar's one cancel control could then target the wrong operation.
  const api = useOktaApi({ targetTabId, oktaOrigin: oktaOrigin ?? null });
  const targets = useRuleTargetRun({
    rule,
    edit,
    api,
    targetTabId,
    oktaOrigin,
    onTargetsSaved,
    onResumeRule,
  });
  const move = useRuleTargetMove({ rule, rules, targets, onTargetsSaved, onResumeRule });
  useRuleArrival({
    arrival,
    isActive,
    checkUser: check.checkUser,
    canEdit: targets.canEdit,
    beginEdit: edit.begin,
    previewImpact: onPreviewImpact,
    onSpent: onArrivalSpent,
  });

  return (
    <Rung
      strip={
        <RuleActionBar
          rule={rule}
          onPreviewImpact={onPreviewImpact}
          onCheckUser={check.openPicker}
          tierOpen={tierOpen}
          onTierOpenChange={onTierOpenChange}
          isLifecycleLoading={isLifecycleLoading}
          isConfirmingActivate={isConfirmingActivate}
          onRequestActivate={onRequestActivate}
          onCancelActivate={onCancelActivate}
          onConfirmActivate={onConfirmActivate}
          onRequestDeactivate={onRequestDeactivate}
          sticky={sticky}
        />
      }
    >
      {/* A Broken rule's card offers no edit; this says why, once, under the strip. */}
      {rule.status === 'INVALID' && (
        <AlertMessage
          message={{
            text: 'This rule is Broken. Okta won’t accept edits to its target groups until its condition is fixed in Okta.',
            type: 'danger',
          }}
        />
      )}

      {/* An edit saved the groups and the resume did not land: the rule adds no
          one until it is turned back on, which is the one thing to do next. */}
      {targets.leftPaused && (
        <AlertMessage
          message={{
            text: 'The groups were saved. This rule is inactive and adds no one until it is activated.',
            type: 'danger',
          }}
          action={targets.resume ? { label: 'Activate rule', onClick: targets.resume } : undefined}
        />
      )}

      {targets.actorNotice && (
        <AlertMessage message={targets.actorNotice} onDismiss={targets.dismissActorNotice} />
      )}

      <RuleConditionSection
        rule={rule}
        result={check.verdict?.condition}
        resolveGroupName={resolveGroupName}
        onDraftCondition={onDraftCondition}
        hasDraft={hasConditionDraft}
        onDiscardDraft={onDiscardConditionDraft}
      />

      {check.subject.status !== 'idle' && (
        <RuleUserCheckSection
          subject={check.subject}
          verdict={check.verdict}
          resolveGroupName={resolveGroupName}
          onClear={check.clear}
          onRetry={check.retry}
        />
      )}

      <RuleTargetsEditor
        rule={rule}
        edit={edit}
        canEdit={targets.canEdit}
        onReview={targets.review}
        searchGroups={targets.searchGroups}
        onMove={move.open}
        flash={targets.flash}
        onFlashEnd={targets.endFlash}
      />

      {hasConflicts && (
        <DetailSection
          title="Conflicts"
          description="Other loaded rules whose conditions overlap this one."
        >
          <div className="space-y-2">
            {rule.conflicts!.map((conflict, idx) => (
              <div
                key={idx}
                className="rounded-md border border-warning bg-warning-light p-(--sp-card)"
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-bold uppercase ${
                      conflict.severity === 'high'
                        ? 'border border-danger-light bg-danger-light text-danger-text'
                        : 'border border-warning bg-warning-light text-warning-text'
                    }`}
                  >
                    {conflict.severity}
                  </span>
                  <div className="flex-1">
                    <div className="mb-1 text-sm text-neutral-900">
                      Conflicts with: <span className="font-semibold">{conflict.rule2.name}</span>
                    </div>
                    <div className="text-xs text-neutral-600">{conflict.reason}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </DetailSection>
      )}

      {(hasDates || oktaOrigin) && (
        <DetailSection title="In Okta">
          <TimestampFacts
            facts={[
              { label: 'Created', date: rule.created },
              { label: 'Updated', date: rule.lastUpdated, recency: true },
            ]}
          />
          {oktaOrigin && (
            <div className={hasDates ? 'mt-4' : undefined}>
              {/*
                A real `<a>`, not an `OpenInOktaLink` and not a strip descriptor.
                Okta's Admin Console has **no per-rule route**, so the honest target
                is the org's rules list and the copy says so.
              */}
              <a
                href={`${oktaOrigin}/admin/groups#rules`}
                target="_blank"
                rel="noopener noreferrer"
                className="press inline-flex items-center gap-2 rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium text-neutral-900 hover:border-neutral-500 hover:bg-neutral-50"
              >
                <span>Open the rules page</span>
                <Icon type="external-link" size="sm" />
              </a>
              <p className="mt-2 text-xs text-neutral-500">
                Okta has no direct link to a single rule, so this opens the org&rsquo;s rules list.
                Search it for <span className="font-medium text-neutral-700">{rule.name}</span>.
              </p>
            </div>
          )}
        </DetailSection>
      )}

      <UserPickerModal
        picker={check.picker}
        title="Check user"
        hint="Reads the user and their groups — two requests, writes nothing."
      />

      <RuleMovePicker {...move.picker} />

      <VerbRunner run={targets.run} basket={targets.basket} />
    </Rung>
  );
};

export default RuleDetailView;
