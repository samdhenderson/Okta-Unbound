/**
 * @module sidepanel/components/rules/RuleDetailView
 * @description The rule detail rung: one rule's condition, the attributes it
 * reads, the groups it feeds, its conflicts and its provenance — under the
 * rung's own `ActionBar`.
 *
 * A `DetailSection` **stack**, not tabbed panes: the tabbed shape is for a rung
 * answering several questions about one entity, and a rule has one condition and
 * three facts about it, all already in hand.
 *
 * **It fetches nothing.** Everything here is on the `FormattedRule` the list was
 * rendering, which is what lets `RulesTab` push the rung straight from a row
 * with no loading state.
 */
import React, { useMemo } from 'react';
import { DetailSection, EntityLink, RawExpressionWell, type GroupNameResolver } from '../shared';
import Icon from '../shared/Icon';
import RuleActionBar from './RuleActionBar';
import MissingGroupChip from './MissingGroupChip';
import RuleUserCheckSection from './RuleUserCheckSection';
import UserPickerModal from '../qualification/UserPickerModal';
import { useRuleUserCheck } from '../../hooks/useRuleUserCheck';
import type { FormattedRule } from '../../../shared/types';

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
   * `null` (the default) offers no *Evaluate user* verb at all.
   */
  targetTabId?: number | null;
  /** Whether the tab is visible — gates the picker's search. Defaults to `true`. */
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
  /** Request deactivation — opens `RuleImpactModal`, which is this verb's confirm. */
  onRequestDeactivate: () => void;
  /** Start the consolidation wizard. Omitted when not wired. */
  onAddTargetGroup?: () => void;
  /** Defaults to `true`; pass `false` in a story, where there is nothing to scroll. */
  sticky?: boolean;
}

/**
 * The rule detail rung.
 *
 * The header is not here — `RulesTab` keeps one `PageHeader` and feeds it
 * {@link ruleIdentity} — so this opens on the strip and then on its first real
 * section, and never repeats the rule's name, status, id or counts.
 *
 * @param props - See {@link RuleDetailViewProps}.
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
  onAddTargetGroup,
  sticky = true,
}) => {
  const hasConflicts = Boolean(rule.conflicts && rule.conflicts.length > 0);
  const missingTargetCount = rule.missingGroupIds?.length ?? 0;

  // Per-rule map first, host resolver second. `allGroupNamesMap` is populated
  // only when the rules were fetched with `resolveGroupNames: true` and the
  // org's group walk had rows, so a cold snapshot falls through to the resolver.
  const names = rule.allGroupNamesMap;
  const resolveGroupName = useMemo<GroupNameResolver>(
    () => (groupId: string) => names?.[groupId] ?? resolveFromHost?.(groupId),
    [names, resolveFromHost],
  );

  // A subject chosen ad hoc for this rule — the rung fetches nothing about
  // people until asked, and drops it on a rule change (ADR-0010).
  const check = useRuleUserCheck({ rule, targetTabId, enabled: isActive });

  return (
    <div className="space-y-(--sp-rung)">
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
        onAddTargetGroup={onAddTargetGroup}
        sticky={sticky}
      />

      <DetailSection
        title="When"
        description="The condition Okta evaluates against every user in the org."
      >
        {/*
          The footer states the condition's verdict only once a subject is in
          scope; until then there is no user to evaluate against and it renders
          nothing. The expression still gets the shared renderer's group-id
          badging via `resolveGroupName`.
        */}
        <RawExpressionWell
          expression={rule.conditionExpression || rule.condition}
          result={check.verdict?.condition}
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

      {check.subject.status !== 'idle' && (
        <RuleUserCheckSection
          subject={check.subject}
          verdict={check.verdict}
          resolveGroupName={resolveGroupName}
          onClear={check.clear}
        />
      )}

      <DetailSection
        title="Then add to groups"
        description={
          rule.groupIds.length > 0
            ? missingTargetCount > 0
              ? `Everyone the condition matches is added to each of these. ${missingTargetCount === 1 ? 'One target no longer exists' : `${missingTargetCount} targets no longer exist`}, so that part of the rule does nothing.`
              : 'Everyone the condition matches is added to each of these.'
            : undefined
        }
      >
        {rule.groupIds.length > 0 ? (
          <div className="flex flex-wrap gap-(--sp-inline)">
            {rule.groupIds.map((groupId, index) => {
              const groupName = rule.groupNames?.[index];
              // A `groupNames` entry equal to the id is the upstream formatter's own
              // "unresolved" marker, not a name.
              const resolvedName = groupName !== groupId ? groupName : undefined;
              // Only the producer knows whether the group inventory was complete
              // enough to read an absence as a deletion, so this reads its
              // verdict rather than re-deriving one (D-061).
              const isMissing = rule.missingGroupIds?.includes(groupId) ?? false;

              if (isMissing) return <MissingGroupChip key={groupId} groupId={groupId} />;

              return resolvedName ? (
                <EntityLink
                  key={groupId}
                  type="group"
                  id={groupId}
                  name={resolvedName}
                  copyId
                  copyIdLabel={`Copy group id ${groupId}`}
                />
              ) : (
                /*
                  Known only by id. `EntityLink` with no `name` states the
                  absence, shows the id, and still opens the group: a valid id is
                  a valid destination whether or not this view learned its name
                  (I-017).
                */
                <EntityLink
                  key={groupId}
                  type="group"
                  id={groupId}
                  unresolvedReason="This rule assigns to this group id. No name for it was loaded into this view."
                />
              );
            })}
          </div>
        ) : (
          /*
            Stated, not omitted. A rule with no target groups matches users and
            does nothing with them, which is a finding — and it is why the strip
            omits *Preview impact* here.
          */
          <p className="text-sm text-neutral-500">
            This rule assigns to no groups, so it adds nobody anywhere. Its condition is evaluated
            and the result is discarded.
          </p>
        )}
      </DetailSection>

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

      {oktaOrigin && (
        <DetailSection title="In Okta">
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
        </DetailSection>
      )}

      <UserPickerModal
        picker={check.picker}
        title="Evaluate user"
        hint="Reads the user and their groups — two requests, writes nothing."
      />
    </div>
  );
};

export default RuleDetailView;
