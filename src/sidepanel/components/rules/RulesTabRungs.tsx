/**
 * @module sidepanel/components/rules/RulesTabRungs
 * @description The Rules tab's pushed rungs — the **Duplicates** rung, the condition
 * **builder** (`RuleBuilderRung`) and a rule's detail rung — and the `RuleImpactModal` both lifecycle
 * gates open.
 *
 * Each rung is a **sibling** of the list rather than its replacement, which is what
 * lets the list keep its scroll offset, filter and reveal window while a rung is on
 * screen. The stack itself is `useRulesTabNav`'s; this renders what it says is up.
 *
 * Owns the rule strip's disclosure tier and its one armed confirm, reset whenever the
 * rung changes, and the impact preview (`useRuleImpact`) that gates deactivation
 * (Feature B).
 */
import React, { lazy, Suspense, useCallback, useState } from 'react';
import RuleImpactModal from '../RuleImpactModal';
import RuleDetailView from './RuleDetailView';
import RuleDuplicatesView from './RuleDuplicatesView';
import { ruleDraftKey, type RuleDrafts } from './builder/useRuleDrafts';
import type { RuleBuilderEntry } from './useRulesTabNav';
import type { RuleArrival } from './useRuleArrival';
import type { FormattedRule, UserInfo } from '../../../shared/types';
import type { DuplicateSet } from '../../../shared/rules/duplicateSets';
import type { useOktaApi } from '../../hooks/useOktaApi';
import type { useRuleLifecycle } from '../../hooks/useRuleLifecycle';
import { useRuleImpact } from '../../hooks/useRuleImpact';
import type { RuleImpactInput } from '../../hooks/useOktaApi/ruleImpact';
import type { ViewStackTransition } from '../../hooks/useViewStack';
import type { GroupNameResolver } from '../shared';

/**
 * The builder carries the parser, the linter, the suggester and the preview engine, a
 * module graph the list never uses. It is fetched the first time a builder entry
 * reaches the stack, so opening the Rules tab does not pay for it.
 */
const RuleBuilderRung = lazy(() => import('./RuleBuilderRung'));

/** Props for {@link RulesTabRungs}. */
interface RulesTabRungsProps {
  /** The rule rung on screen, re-resolved against the live list; `null` otherwise. */
  openRule: FormattedRule | null;
  /** Whether the Duplicates rung is the one on screen. */
  onDuplicates: boolean;
  /** Whether the Duplicates rung is anywhere in the stack (kept mounted, hidden). */
  duplicatesInStack: boolean;
  /** The builder entry in the stack (kept mounted, hidden under a pushed rule); `null` when none. */
  builderEntry: RuleBuilderEntry | null;
  /** Whether the builder rung is the one on screen. */
  onBuilder: boolean;
  /** The builder's rule, re-resolved against the live list; `null` for a new rule. */
  builderRule: FormattedRule | null;
  /** The tab's condition drafts, which outlive every rung. */
  drafts: RuleDrafts;
  /** Push the builder rung. */
  onOpenBuilder: (target: Omit<RuleBuilderEntry, 'kind'>) => void;
  /** Direction of the stack's last navigation, for the entrance animation. */
  transition: ViewStackTransition;
  /** The focus target `useViewStack` moves into; held by the rung on screen. */
  viewRef: React.RefObject<HTMLDivElement | null>;
  /** Every loaded rule. */
  rules: FormattedRule[];
  /** The duplicate sets found in the loaded rules. */
  duplicateSets: readonly DuplicateSet[];
  /** The tab's one Okta client. */
  api: ReturnType<typeof useOktaApi>;
  /** The tab's rule lifecycle writes. */
  lifecycle: Pick<ReturnType<typeof useRuleLifecycle>, 'activateRule' | 'deactivateRule'>;
  /** Chrome tab id of the connected Okta tab. */
  targetTabId?: number;
  /** Okta org origin. */
  oktaOrigin?: string | null;
  /** The user open in the Okta tab, for the builder's pinned test user; `null` when none. */
  pageUser?: UserInfo | null;
  /** Names a group id a rung prints. */
  resolveGroupName: GroupNameResolver;
  /** Ask the resolver for ids a rung is about to print. */
  requestGroupNames: (groupIds: readonly string[]) => void;
  /** Push a member rule's rung over the Duplicates rung. */
  onViewRule: (rule: FormattedRule) => void;
  /** Open a rule's rung by id once the list holds it (after a builder save). */
  onOpenRule: (ruleId: string) => void;
  /** Re-read the rules after a write a rung made. */
  onWriteSettled: () => void;
  /** Whether the tab is on screen; gates the rule rung's fetches and stickiness. */
  isActive: boolean;
  /** Deep-link to a group in the Groups tab, from the impact modal. */
  onNavigateToGroup?: (groupId: string) => void;
  /** A link's destination waiting for the open rule's rung; `null` when none. */
  arrival?: RuleArrival | null;
  /** Called once the arrival has landed or been withheld, so it is spent. */
  onArrivalSpent?: () => void;
}

/** Build the minimal rule shape the impact preview needs. */
const toRuleImpactInput = (rule: FormattedRule): RuleImpactInput => ({
  id: rule.id,
  name: rule.name,
  groupIds: rule.groupIds,
  groupNames: rule.groupNames,
});

/**
 * The Rules tab's pushed rungs and impact modal.
 *
 * @param props - See {@link RulesTabRungsProps}.
 */
const RulesTabRungs: React.FC<RulesTabRungsProps> = ({
  openRule,
  onDuplicates,
  duplicatesInStack,
  builderEntry,
  onBuilder,
  builderRule,
  drafts,
  onOpenBuilder,
  transition,
  viewRef,
  rules,
  duplicateSets,
  api,
  lifecycle,
  targetTabId,
  oktaOrigin,
  pageUser = null,
  resolveGroupName,
  requestGroupNames,
  onViewRule,
  onOpenRule,
  onWriteSettled,
  isActive,
  onNavigateToGroup,
  arrival = null,
  onArrivalSpent,
}) => {
  // The rule strip's disclosure tier, and its one armed confirm. Both are properties of
  // the strip you are looking at rather than of the rule, so they reset on a rung change
  // (see the adjust-during-render block below) and neither is persisted.
  const [tierOpen, setTierOpen] = useState(false);
  const [isConfirmingActivate, setIsConfirmingActivate] = useState(false);

  const impact = useRuleImpact(api.captureRuleImpact);

  // Latched: once the builder has been needed it stays mounted, because the rung owns
  // the drafts' undo history and must outlive its entry the way it did before it was lazy.
  const [builderNeeded, setBuilderNeeded] = useState(false);
  if (builderEntry && !builderNeeded) setBuilderNeeded(true);

  // Collapse the strip's tier and disarm any confirm whenever the rung changes. Adjusted
  // during render rather than in an effect, so React re-renders immediately instead of
  // committing a frame with the previous rule's tier open over the new one's verbs.
  const [tierRung, setTierRung] = useState<string | null>(null);
  const openRuleKey = openRule?.id ?? null;
  if (tierRung !== openRuleKey) {
    setTierRung(openRuleKey);
    setTierOpen(false);
    setIsConfirmingActivate(false);
  }

  // `impact` itself is a fresh object every render (its hook returns a plain object
  // literal), so depending on it would defeat the point — only `impact.open` needs to
  // be stable, and it already is (memoised inside `useRuleImpact`).
  const handlePreviewImpact = useCallback(
    (rule: FormattedRule) => impact.open(toRuleImpactInput(rule), 'preview'),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see the note above.
    [impact.open],
  );

  /** Gate deactivation behind the impact preview; commit only after confirm. */
  const handleRequestDeactivate = useCallback(
    (ruleId: string) => {
      const rule = rules.find((r) => r.id === ruleId);
      if (rule) impact.open(toRuleImpactInput(rule), 'deactivate');
    },
    // Same as `handlePreviewImpact` above: `impact.open` is the only stable piece of
    // `impact` this callback needs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rules, impact.open],
  );

  const { activateRule } = lifecycle;
  const handleActivateRule = useCallback(
    (ruleId: string) => void activateRule(ruleId),
    [activateRule],
  );

  const handleConfirmDeactivate = () => {
    const ruleId = impact.rule?.id;
    impact.close();
    if (ruleId) void lifecycle.deactivateRule(ruleId);
  };

  // Activation is confirm-gated because it is asymmetric: Okta's rule engine only ever
  // adds, so activating writes memberships into every target group and pausing the rule
  // again removes none of them (D-052). Deactivation keeps `RuleImpactModal` as its
  // confirm — a dialog that names who is affected beats a sentence describing it.
  const handleConfirmActivate = () => {
    const ruleId = openRule?.id;
    setIsConfirmingActivate(false);
    if (ruleId) void lifecycle.activateRule(ruleId);
  };

  return (
    <>
      {/* The Duplicates rung: a sibling of the list, hidden rather than unmounted while a
          member rule is pushed over it. `tabIndex={-1}` is the focus target
          `useViewStack` moves to; held only while this is the rung on screen. */}
      {duplicatesInStack && (
        <div
          ref={onDuplicates ? viewRef : undefined}
          tabIndex={-1}
          hidden={!onDuplicates}
          className={`max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) ${
            transition === 'pop' ? 'animate-pop-in' : 'animate-push-in'
          }`}
        >
          <RuleDuplicatesView
            sets={duplicateSets}
            rules={rules}
            api={api}
            connected={targetTabId != null}
            oktaOrigin={oktaOrigin}
            resolveGroupName={resolveGroupName}
            requestGroupNames={requestGroupNames}
            onViewRule={onViewRule}
            onSettled={onWriteSettled}
          />
        </div>
      )}

      {builderNeeded && (
        <Suspense fallback={null}>
          <RuleBuilderRung
            entry={builderEntry}
            onScreen={onBuilder}
            rule={builderRule}
            drafts={drafts}
            transition={transition}
            viewRef={viewRef}
            rules={rules}
            api={api}
            onActivateRule={handleActivateRule}
            onOpenRule={onOpenRule}
            onWriteSettled={onWriteSettled}
            targetTabId={targetTabId}
            oktaOrigin={oktaOrigin}
            pageUser={pageUser}
            resolveGroupName={resolveGroupName}
            requestGroupNames={requestGroupNames}
            isActive={isActive}
          />
        </Suspense>
      )}

      {openRule && (
        <div
          ref={viewRef}
          tabIndex={-1}
          className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) animate-push-in"
        >
          <RuleDetailView
            // Keyed by rule, so a target-group draft never carries to the next rule.
            key={openRule.id}
            rule={openRule}
            oktaOrigin={oktaOrigin}
            onPreviewImpact={
              openRule.groupIds.length > 0 ? () => handlePreviewImpact(openRule) : undefined
            }
            tierOpen={tierOpen}
            onTierOpenChange={setTierOpen}
            isConfirmingActivate={isConfirmingActivate}
            onRequestActivate={() => setIsConfirmingActivate(true)}
            onCancelActivate={() => setIsConfirmingActivate(false)}
            onConfirmActivate={handleConfirmActivate}
            onRequestDeactivate={() => handleRequestDeactivate(openRule.id)}
            // A target-group write changes the rule, so the list re-reads; a rule the
            // edit left paused resumes through the same lifecycle write as Activate.
            onTargetsSaved={onWriteSettled}
            onResumeRule={handleActivateRule}
            // The loaded rules are the move's destinations, filtered in memory.
            rules={rules}
            resolveGroupName={resolveGroupName}
            // The condition draft: offered to open, and stated when one is held.
            onDraftCondition={() =>
              onOpenBuilder({ ruleId: openRule.id, draftKey: ruleDraftKey(openRule.id) })
            }
            hasConditionDraft={drafts.get(ruleDraftKey(openRule.id)) !== undefined}
            onDiscardConditionDraft={() => drafts.discard(ruleDraftKey(openRule.id))}
            targetTabId={targetTabId ?? null}
            isActive={isActive}
            sticky={isActive}
            arrival={arrival}
            onArrivalSpent={onArrivalSpent}
          />
        </div>
      )}

      <RuleImpactModal
        isOpen={impact.rule !== null}
        ruleName={impact.rule?.name ?? ''}
        mode={impact.mode}
        status={impact.status}
        summary={impact.summary}
        failure={impact.failure}
        progress={impact.progress}
        onClose={impact.close}
        onConfirmDeactivate={handleConfirmDeactivate}
        onRetry={
          impact.rule ? () => impact.rule && impact.open(impact.rule, impact.mode) : undefined
        }
        onNavigateToGroup={
          onNavigateToGroup
            ? (groupId) => {
                impact.close();
                onNavigateToGroup(groupId);
              }
            : undefined
        }
      />
    </>
  );
};

export default RulesTabRungs;
