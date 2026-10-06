/**
 * @module sidepanel/components/rules/RuleBuilderRung
 * @description The Rules tab's condition-builder rung: the pushed wrapper around
 * `RuleBuilderView`, and the tab's handles it needs to preview and save.
 *
 * Kept mounted (hidden) under a rule pushed over it, like the Duplicates rung. Its
 * text lives in the tab's draft store, which outlives it either way. A builder for a
 * rule that is in neither the list nor the stack renders nothing rather than passing
 * for a new rule. Holds the focus target only while it is the rung on screen.
 *
 * Owns the drafts' undo history (`useDraftHistory`): the view remounts per draft key,
 * and this rung does not, so each key keeps its own history across a switch.
 *
 * Loaded lazily (`RulesTabRungs`), so its first mount lands after the push that
 * opened it, and the view stack's focus move has already found nothing to focus.
 * The rung takes focus itself on that first mount when it is the one on screen.
 */
import React, { useEffect, useMemo } from 'react';
import RuleBuilderView from './builder/RuleBuilderView';
import { useDraftHistory } from './builder/useDraftHistory';
import type { RuleDrafts } from './builder/useRuleDrafts';
import type { RuleBuilderSaveHost } from './builder/useRuleConditionRun';
import type { RuleBuilderEntry } from './useRulesTabNav';
import type { FormattedRule, UserInfo } from '../../../shared/types';
import type { useOktaApi } from '../../hooks/useOktaApi';
import { focusIntoView, type ViewStackTransition } from '../../hooks/useViewStack';
import type { GroupNameResolver } from '../shared';

/** Props for {@link RuleBuilderRung}. */
export interface RuleBuilderRungProps {
  /** The builder entry in the stack; `null` when none, which renders nothing. */
  entry: RuleBuilderEntry | null;
  /** Whether the builder is the rung on screen. */
  onScreen: boolean;
  /** The builder's rule, re-resolved against the live list; `null` for a new rule. */
  rule: FormattedRule | null;
  /** The tab's condition drafts. */
  drafts: RuleDrafts;
  /** Direction of the stack's last navigation, for the entrance animation. */
  transition: ViewStackTransition;
  /** The focus target `useViewStack` moves into. */
  viewRef: React.RefObject<HTMLDivElement | null>;
  /** Every loaded rule. */
  rules: FormattedRule[];
  /** The tab's one Okta client. */
  api: ReturnType<typeof useOktaApi>;
  /** Turn a rule on — the tab's lifecycle write. */
  onActivateRule: (ruleId: string) => void;
  /** Open a rule's rung once the list holds it. */
  onOpenRule: (ruleId: string) => void;
  /** Re-read the rules after a write. */
  onWriteSettled: () => void;
  /** Chrome tab id of the connected Okta tab. */
  targetTabId?: number;
  /** Okta org origin. */
  oktaOrigin?: string | null;
  /** The user open in the Okta tab, for the pinned test user; `null` when none. */
  pageUser: UserInfo | null;
  /** Names a group id the rung prints. */
  resolveGroupName: GroupNameResolver;
  /** Ask the resolver for ids the rung is about to print. */
  requestGroupNames: (groupIds: readonly string[]) => void;
  /** Whether the tab is on screen. */
  isActive: boolean;
}

/**
 * The builder rung.
 *
 * @param props - See {@link RuleBuilderRungProps}.
 */
const RuleBuilderRung: React.FC<RuleBuilderRungProps> = ({
  entry,
  onScreen,
  rule,
  drafts,
  transition,
  viewRef,
  rules,
  api,
  onActivateRule,
  onOpenRule,
  onWriteSettled,
  targetTabId,
  oktaOrigin,
  pageUser,
  resolveGroupName,
  requestGroupNames,
  isActive,
}) => {
  const tabId = targetTabId ?? null;
  const history = useDraftHistory();
  const saveHost = useMemo<RuleBuilderSaveHost>(
    () => ({ api, targetTabId: tabId, oktaOrigin, onWriteSettled, onActivateRule, onOpenRule }),
    [api, tabId, oktaOrigin, onWriteSettled, onActivateRule, onOpenRule],
  );

  // Mount-only: later pushes reach an already mounted rung, which the view stack focuses.
  useEffect(() => {
    if (onScreen && viewRef.current) focusIntoView(viewRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!entry || (entry.ruleId !== null && !rule)) return null;
  return (
    <div
      ref={onScreen ? viewRef : undefined}
      tabIndex={-1}
      hidden={!onScreen}
      className={`max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) ${
        transition === 'pop' ? 'animate-pop-in' : 'animate-push-in'
      }`}
    >
      <RuleBuilderView
        key={entry.draftKey}
        draftKey={entry.draftKey}
        rule={rule}
        drafts={drafts}
        history={history}
        resolveGroupName={resolveGroupName}
        requestGroupNames={requestGroupNames}
        isActive={isActive && onScreen}
        sticky={isActive && onScreen}
        getUserProfileSchema={tabId !== null ? api.getUserProfileSchema : undefined}
        oktaOrigin={oktaOrigin}
        rules={rules}
        previewHost={{ targetTabId: tabId, pageUser }}
        saveHost={saveHost}
      />
    </div>
  );
};

export default RuleBuilderRung;
