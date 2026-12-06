/**
 * @module sidepanel/components/RulesTab
 * @description The Rules tab: browse, search, filter, and manage group rules.
 *
 * @remarks
 * - A thin coordinator. It owns cross-cutting shell state (error, the on-open and refresh
 *   loads) and composes the rule hooks (`useRulesData` for load and cache, `useRuleLifecycle`
 *   for activate and deactivate, `useRulesListState` for search, filter and TabState
 *   persistence, `useRulesTabNav` for the rung stack and deep-link navigation) with the rungs:
 *   `RulesListRung` at the root, and `RulesTabRungs` for the pushed Duplicates and rule rungs
 *   plus the `RuleImpactModal`.
 * - Deactivation is gated behind `RuleImpactModal`.
 * - One `PageHeader` serves every rung. The stack holds three kinds of rung
 *   (`RulesViewEntry`): a rule's detail, the **Duplicates** rung that **View duplicates**
 *   pushes, and the condition **builder**.
 * - The builder's drafts (`useRuleDrafts`) live here, so they survive popping the builder and
 *   switching tabs; they are never persisted.
 * - Another tab can open the builder on a seeded new rule (`ruleSeed`, through
 *   `useRuleSeedRequest`).
 */
import React, { useState, useCallback } from 'react';
import PageHeader from './shared/PageHeader';
import { ruleIdentity } from './rules/ruleIdentity';
import { ruleBuilderIdentity } from './rules/builder/ruleBuilderIdentity';
import { useRuleDrafts } from './rules/builder/useRuleDrafts';
import { duplicatesMeta } from './rules/ruleMergeCopy';
import RulesListRung from './rules/RulesListRung';
import RulesTabRungs from './rules/RulesTabRungs';
import { useRulesListState } from './rules/useRulesListState';
import { useRulesTabNav } from './rules/useRulesTabNav';
import { useRuleSeedRequest } from './rules/useRuleSeedRequest';
import type { RuleBuilderSeed } from './rules/builder/ruleBuilderSeed';
import type { RuleDestination } from '../contexts/NavigationContext';
import { findDuplicateSets } from '../../shared/rules/duplicateSets';
import type { UserInfo } from '../../shared/types';
import { useOktaApi } from '../hooks/useOktaApi';
import type { OperationResult } from '../hooks/useOktaApi/types';
import { useOwedLoad } from '../hooks/useOwedLoad';
import { useRefreshSubject } from '../hooks/useRefreshSubject';
import { useReloadAfterSignIn } from '../hooks/useReloadAfterSignIn';
import { useRulesData } from '../hooks/useRulesData';
import { useRuleLifecycle } from '../hooks/useRuleLifecycle';

interface RulesTabProps {
  /** Chrome tab id of the connected Okta tab; required to fetch or mutate rules. */
  targetTabId?: number;
  /** Id of the currently detected group; enables the "Current group" filter. */
  currentGroupId?: string;
  /** Okta org origin passed to each {@link RuleCard} for its "View in Okta" link. */
  oktaOrigin?: string | null;
  /** Rule id to open the detail rung for when navigated here from another tab. */
  selectedRuleId?: string | null;
  /**
   * Where inside {@link RulesTabProps.selectedRuleId} to land: one of the rule page's
   * own verbs, pressed on arrival. Read when the rule is selected; a one-shot.
   */
  selectedRuleDestination?: RuleDestination;
  /** Called once the requested rule has been shown, so the parent can clear it. */
  onRuleSelected?: () => void;
  /**
   * A new rule another tab asked to draft: the group it feeds, and what else that tab
   * established. Opens the builder on a fresh new-rule draft, once.
   */
  ruleSeed?: RuleBuilderSeed | null;
  /** Called once the seeded builder is open, so the parent can clear the request. */
  onRuleSeedOpened?: () => void;
  /** Deep-link to a group in the Groups tab (from a rule's target groups). */
  onNavigateToGroup?: (groupId: string) => void;
  /**
   * Open the Export tab on the whole-org Group Rules descriptor. Absent → the strip
   * omits the verb entirely rather than shipping it disabled.
   */
  onExportRules?: () => void;
  /**
   * Whether this is the selected top-level tab. The tab stays mounted while hidden, so
   * anything that means "on arrival" rather than "on mount" keys off this. Scroll is
   * not this component's concern; {@link sidepanel/components/TabPanel} preserves the
   * shared scroller's offset per tab. Defaults to `true`.
   */
  isActive?: boolean;
  /**
   * The app's one scroller, handed down so the list rung's offset can be captured before
   * a push and restored on pop. The detail rung is shorter than the list, so the shared
   * scroller clamps rather than remembering.
   */
  scrollRootRef?: React.RefObject<HTMLElement | null>;
  /** The user open in the Okta tab, for the builder's pinned test user; `null` when none. */
  pageUser?: UserInfo | null;
}

const RulesTab: React.FC<RulesTabProps> = ({
  targetTabId,
  currentGroupId,
  oktaOrigin,
  selectedRuleId,
  selectedRuleDestination,
  onRuleSelected,
  ruleSeed,
  onRuleSeedOpened,
  onNavigateToGroup,
  onExportRules,
  isActive = true,
  scrollRootRef,
  pageUser = null,
}) => {
  const [error, setError] = useState<string | null>(null);
  // A dismissed load failure stays hidden until a different one arrives. Keyed by
  // value, because the hook may hand back a fresh object for the same reason.
  const [dismissedFailureKey, setDismissedFailureKey] = useState<string | null>(null);

  // Single error channel; '' clears it. Stable so the hooks below keep their
  // memoized identities (useOktaApi in particular memoizes on this callback).
  const handleError = useCallback((message: string) => setError(message || null), []);

  // Must be stable: useOktaApi memoizes its operations on this callback's identity.
  const handleResult = useCallback(({ message, type }: OperationResult) => {
    if (type === 'error') setError(message || null);
  }, []);

  // `oktaOrigin` lets `captureRuleImpact` read the org snapshot's rules instead of
  // re-paginating `/api/v1/groups/rules`.
  const api = useOktaApi({
    targetTabId: targetTabId ?? null,
    oktaOrigin,
    onResult: handleResult,
  });
  const data = useRulesData({ targetTabId, onError: handleError, oktaOrigin, isActive });
  const { rules, stats, loadRules } = data;
  const lifecycle = useRuleLifecycle({
    targetTabId,
    rules,
    reload: loadRules,
    onError: handleError,
  });
  // Sets of rules sharing a condition, mergeable or not. The list does not carry
  // `people.groups.include`, so these are candidates: a merge re-reads every member
  // raw and re-checks before it writes (`useRuleMerge`).
  const duplicateSets = React.useMemo(() => findDuplicateSets(rules), [rules]);

  const listState = useRulesListState({
    rules,
    stats,
    lastFetchTime: data.lastFetchTime,
    hydrate: data.hydrate,
    currentGroupId,
    isActive,
  });

  const rulesNav = useRulesTabNav({
    rules,
    targetTabId,
    oktaOrigin,
    isActive,
    scrollRootRef,
    selectedRuleId,
    selectedRuleDestination,
    onRuleSelected,
  });
  const { nav, openRule, onDuplicates, builderEntry, openBuilder } = rulesNav;

  // Condition drafts, held for the life of the panel and never persisted.
  const drafts = useRuleDrafts();
  const { nextNewKey } = drafts;
  const handleNewRule = useCallback(
    () => openBuilder({ ruleId: null, draftKey: nextNewKey() }),
    [openBuilder, nextNewKey],
  );
  useRuleSeedRequest({
    request: ruleSeed,
    drafts,
    openBuilder,
    isActive,
    onConsumed: onRuleSeedOpened,
  });

  // The header's identity, from a pure per-entity builder. Its presence is also what
  // every branch in the header below switches on — one test for "am I on an entity
  // rung", rather than four.
  const identity =
    rulesNav.onBuilder && builderEntry
      ? ruleBuilderIdentity(rulesNav.builderRule, builderEntry.draftKey)
      : openRule
        ? ruleIdentity(openRule)
        : null;

  /**
   * Load rules on demand from the empty-state prompt inside the list panel, the one
   * place an initial load lives. Stabilised so it does not hand `RuleCard`'s memoised
   * siblings a fresh function identity on every render.
   */
  const handleLoadFromEmptyState = useCallback(() => {
    loadRules(false);
  }, [loadRules]);

  /*
    The rung fetches when it is opened rather than waiting for a press. Tabs stay
    mounted, so a plain mount effect would fire while the reader is on Groups and fire
    nothing on the actual switch; `useOwedLoad` owes the load against `(tab, target)`,
    defers it while hidden, and pays it once on the first render where the tab is on
    screen. Snapshot-first, so a walked org makes the arrival free, and the empty
    state below keeps its own prompt so a failed fetch is not a dead end.

    Readiness carries three conditions beyond `isActive`: the persisted-state restore
    must have been attempted, the list must be empty, and no load may be in flight. The
    latch means a fetch that legitimately returns nothing does not retry in a loop.
  */
  useOwedLoad(
    targetTabId == null ? null : `rules:${targetTabId}`,
    isActive && listState.restoreAttempted && rules.length === 0 && !data.isLoading,
    () => {
      void loadRules(false);
    },
  );

  // The rung's answer to the app-level refresh control. Forced, so the chrome control
  // means "again" rather than "serve me the cache I already have". Gated on `isActive`:
  // a hidden tab must not own the refresh.
  const reloadRules = useCallback(() => {
    void loadRules(true);
  }, [loadRules]);
  useRefreshSubject('the rules list', reloadRules, isActive);
  useReloadAfterSignIn(data.loadFailure, reloadRules, isActive);
  const failureKey = data.loadFailure === null ? null : JSON.stringify(data.loadFailure);
  // A load that succeeds forgets the dismissal, so the next failure shows.
  if (failureKey === null && dismissedFailureKey !== null) setDismissedFailureKey(null);

  // After a write this panel made. Not forced: the write already invalidated the
  // org-rules source, so a plain read reflects it, and a forced one would turn a
  // snapshot-backed list into a walk of the whole org.
  const reloadAfterWrite = useCallback(() => {
    void loadRules(false);
  }, [loadRules]);

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      {/* One `PageHeader` for every rung, swapping its contents as a rule is pushed
          and popped — never a second header inside the detail view, and never a second
          identity card inside its body. The list's verbs live in the strip, and
          `ruleIdentity` emits no `link` because Okta has no per-rule route. */}
      <PageHeader
        title={identity ? identity.name : onDuplicates ? 'Duplicate rules' : 'Group Rules'}
        subtitle={
          identity
            ? undefined
            : onDuplicates
              ? // Counts of what is loaded; with nothing loaded there is nothing to count.
                duplicateSets.length > 0
                ? duplicatesMeta(duplicateSets)
                : undefined
              : 'Analyze group rules and detect potential conflicts'
        }
        onBack={nav.isRoot ? undefined : nav.pop}
        sticky={isActive}
        tabId="rules"
        isActive={isActive}
        descriptor={identity ?? undefined}
        trail={nav.trail}
      />

      <RulesListRung
        hidden={!nav.isRoot}
        transition={nav.transition}
        rules={rules}
        stats={stats}
        listState={listState}
        apiCost={data.apiCost}
        isLoading={data.isLoading}
        onLoad={handleLoadFromEmptyState}
        duplicateSetCount={duplicateSets.length}
        onViewDuplicates={rulesNav.openDuplicates}
        onNewRule={handleNewRule}
        currentGroupId={currentGroupId}
        onExportRules={onExportRules}
        onOpenRule={rulesNav.openRuleRung}
        onFocusRule={rulesNav.focusRule}
        activeRuleId={rulesNav.activeRuleId}
        error={error}
        onDismissError={() => {
          setError(null);
          setDismissedFailureKey(failureKey);
        }}
        loadFailure={
          failureKey !== null && failureKey === dismissedFailureKey ? null : data.loadFailure
        }
        onRetryLoad={reloadRules}
        actorNotice={lifecycle.actorNotice}
        onDismissActorNotice={lifecycle.dismissActorNotice}
      />

      <RulesTabRungs
        openRule={openRule}
        onDuplicates={onDuplicates}
        duplicatesInStack={rulesNav.duplicatesInStack}
        builderEntry={builderEntry}
        onBuilder={rulesNav.onBuilder}
        builderRule={rulesNav.builderRule}
        drafts={drafts}
        onOpenBuilder={openBuilder}
        transition={nav.transition}
        viewRef={rulesNav.viewRef}
        rules={rules}
        duplicateSets={duplicateSets}
        api={api}
        lifecycle={lifecycle}
        targetTabId={targetTabId}
        oktaOrigin={oktaOrigin}
        pageUser={pageUser}
        resolveGroupName={rulesNav.resolveRuleGroupName}
        requestGroupNames={rulesNav.requestGroupNames}
        onViewRule={rulesNav.pushRule}
        onOpenRule={rulesNav.focusRule}
        onWriteSettled={reloadAfterWrite}
        isActive={isActive}
        onNavigateToGroup={onNavigateToGroup}
        arrival={rulesNav.arrival}
        onArrivalSpent={rulesNav.spendArrival}
      />
    </div>
  );
};

export default RulesTab;
