/**
 * @module sidepanel/components/rules/builder/preview/RulePreviewSection
 * @description The builder rung's "Who this catches" section: the preview of
 * the condition in the editor, read from Okta and decided by the rule evaluator,
 * before anything is written.
 *
 * A container: {@link useBuilderPreview} owns the preview and the group scope,
 * {@link usePreviewImpact} reads the one-hop impact off the org snapshot, and
 * {@link usePinnedUserCheck} holds the user open in the Okta tab. The render is
 * {@link RulePreviewBody}'s, which the stories exercise state by state.
 */
import React, { useEffect, useMemo } from 'react';
import { useOktaApi } from '../../../../hooks/useOktaApi';
import { DetailSection, type GroupNameResolver } from '../../../shared';
import type { FormattedRule, UserInfo } from '../../../../../shared/types';
import { useBuilderPreview } from './useBuilderPreview';
import { usePreviewImpact } from './usePreviewImpact';
import { withAssignedApps } from './impactModel';
import { usePreviewAppsRead } from './usePreviewAppsRead';
import { usePinnedUserCheck } from './usePinnedUserCheck';
import { SECTION_DESCRIPTION } from './previewCopy';
import RulePreviewBody from './RulePreviewBody';
import type { PreviewSummary } from '../../../../selection/verbs/ruleConditionOutcome';
import type { HeldPopulation } from '../../../../../shared/rules/builder/lint';
import type { GroupHit } from '../../RuleTargetPicker';

/** What the host knows about the live Okta tab, handed to the preview. */
export interface RulePreviewHost {
  /** The connected Okta tab, or `null` when none is. */
  targetTabId: number | null;
  /** The user open in the Okta tab, or `null` when the tab is not a user page. */
  pageUser: UserInfo | null;
}

/** Props for {@link RulePreviewSection}. */
export interface RulePreviewSectionProps extends RulePreviewHost {
  /** The editor's text. Untrusted; never logged. */
  source: string;
  /** The rule being edited; `null` for a new rule. */
  rule: FormattedRule | null;
  /** Whether the rung is on screen. Nothing is read while it is not. */
  isActive: boolean;
  /** The connected org. */
  oktaOrigin?: string | null;
  /** Search the org's groups by name, for the scope picker; absent omits it. */
  searchGroups?: (query: string) => Promise<GroupHit[]>;
  /** Names group ids throughout the section. */
  resolveGroupName?: GroupNameResolver;
  /** Told the finished answer a save's confirm may quote, and told `null` when it goes. */
  onSummaryChange?: (summary: PreviewSummary | null) => void;
  /**
   * Told the users the preview holds, for the data-backed lints, and told `null`
   * when they go. **PII:** the receiver keeps them in React state only.
   */
  onPopulationChange?: (population: HeldPopulation | null) => void;
}

/**
 * The preview section of the builder rung.
 *
 * @param props - See {@link RulePreviewSectionProps}.
 */
const RulePreviewSection: React.FC<RulePreviewSectionProps> = ({
  source,
  rule,
  isActive,
  targetTabId,
  pageUser,
  oktaOrigin,
  resolveGroupName,
  searchGroups,
  onSummaryChange,
  onPopulationChange,
}) => {
  const preview = useBuilderPreview({ source, rule, isActive, targetTabId, oktaOrigin });
  const { summary } = preview;
  useEffect(() => onSummaryChange?.(summary), [summary, onSummaryChange]);
  const { population } = preview;
  useEffect(() => onPopulationChange?.(population), [population, onPopulationChange]);
  // Unmounted (no preview host any more): the lints lose the population with it.
  useEffect(() => () => onPopulationChange?.(null), [onPopulationChange]);
  const targetGroupIds = rule?.groupIds ?? [];
  const snapshotImpact = usePreviewImpact(targetGroupIds, rule?.id ?? null);
  const { makeApiRequest, runOperation, checkCancelled } = useOktaApi({
    targetTabId,
    oktaOrigin: oktaOrigin ?? null,
  });
  const appsApi = useMemo(
    () => (targetTabId === null ? null : { makeApiRequest, runOperation, checkCancelled }),
    [targetTabId, makeApiRequest, runOperation, checkCancelled],
  );
  const appsRead = usePreviewAppsRead({
    api: appsApi,
    targetGroupIds,
    isActive,
    oktaOrigin: oktaOrigin ?? null,
  });
  const impact = useMemo(
    () => withAssignedApps(snapshotImpact, appsRead.read),
    [snapshotImpact, appsRead.read],
  );
  const pinned = usePinnedUserCheck({ pageUser, targetTabId, source, rule });

  return (
    <DetailSection title="Who this catches" description={SECTION_DESCRIPTION}>
      <RulePreviewBody
        view={preview.view}
        impact={impact}
        appsRead={appsRead.view}
        onReadApps={() => void appsRead.start()}
        pinned={pinned.view}
        onRun={preview.run}
        searchGroups={searchGroups}
        onPickScope={preview.pickScope}
        onWalkScope={preview.walkScope}
        onClearScope={preview.clearScope}
        onCancel={preview.cancel}
        onCheckPinned={pinned.check}
        resolveGroupName={resolveGroupName}
      />
    </DetailSection>
  );
};

export default RulePreviewSection;
