/**
 * @module sidepanel/components/rules/useRulesTabNav
 * @description The Rules tab's rung stack: which rung is on screen, how one is
 * pushed, and the requests that push one from outside the list.
 *
 * Owns the `useViewStack` instance and its crumb label/key, the open rule
 * (re-resolved against the live list), the list's scroll capture before a push,
 * the group-name resolver for the open rule's condition, and the effect that opens
 * a requested rule — a cross-tab deep-link or a local "View" press.
 *
 * The stack holds three kinds of rung ({@link RulesViewEntry}): a rule's detail, the
 * **Duplicates** rung that **View duplicates** pushes, and the condition **builder**. A
 * rule viewed from the Duplicates rung is pushed over it, so back returns to the sets
 * as they were left; the builder is kept mounted under a pushed rule the same way.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { FormattedRule } from '../../../shared/types';
import { extractReferencedGroupIds } from '../../../shared/rules/groupRuleIndex';
import { useViewStack, type ViewStack } from '../../hooks/useViewStack';
import { useGroupNameResolver } from '../../hooks/useGroupNameResolver';
import { useScrollPreservation } from '../../hooks/useScrollPreservation';
import type { GroupNameResolver } from '../shared';
import type { RuleDraftKey } from './builder/useRuleDrafts';
import { builderEntryLabel } from './builder/ruleBuilderSave';
import { useRuleConditionFacts } from './builder/useRuleConditionFacts';
import type { RuleConditionFacts } from '../../../shared/rules/ruleConditionFacts';
import { createLogger } from '../../../shared/utils/logger';

const log = createLogger('RulesTab');

/** The builder rung's entry: which rule's condition it drafts, and under which key. */
export interface RuleBuilderEntry {
  kind: 'builder';
  /** The rule being drafted against; `null` for a new rule. */
  ruleId: string | null;
  /**
   * The draft this rung reads and writes (`useRuleDrafts`). A new rule seeded from
   * another tab carries its seed in this draft (`useRuleSeedRequest`).
   */
  draftKey: RuleDraftKey;
}

/**
 * One pushed rung of the Rules tab's stack: a rule's **detail**, the **Duplicates**
 * rung, or the condition **builder**. The house shape for a stack holding more than
 * one kind of entry (`UsersViewEntry`).
 */
export type RulesViewEntry =
  | {
      kind: 'rule';
      /** The rule as it was pushed. Re-resolved against the live list on render. */
      rule: FormattedRule;
    }
  | { kind: 'duplicates' }
  | RuleBuilderEntry;

/** Breadcrumb label for a pushed rung; the builder's follows its save gate. */
const viewCrumbLabel = (
  entry: RulesViewEntry,
  rules: readonly FormattedRule[],
  facts: RuleConditionFacts,
): string => {
  switch (entry.kind) {
    case 'rule':
      return entry.rule.name;
    case 'duplicates':
      return 'Duplicates';
    case 'builder':
      return builderEntryLabel(entry.ruleId, rules, facts);
  }
};

/** Stable key for a pushed rung. */
const viewCrumbKey = (entry: RulesViewEntry): string => {
  switch (entry.kind) {
    case 'rule':
      return `rule:${entry.rule.id}`;
    case 'duplicates':
      return 'duplicates';
    case 'builder':
      return `builder:${entry.draftKey}`;
  }
};

/** The builder entry nearest the top of the stack, if any. */
function lastBuilderEntry(entries: readonly RulesViewEntry[]): RuleBuilderEntry | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.kind === 'builder') return entry;
  }
  return null;
}

/** The rule a detail entry in the stack was pushed with, if any. */
function pushedRule(entries: readonly RulesViewEntry[], ruleId: string): FormattedRule | null {
  for (const entry of entries) {
    if (entry.kind === 'rule' && entry.rule.id === ruleId) return entry.rule;
  }
  return null;
}

/** Options for {@link useRulesTabNav}. */
interface UseRulesTabNavOptions {
  /** Every loaded rule: the open rung re-resolves against these. */
  rules: FormattedRule[];
  /** Chrome tab id of the connected Okta tab, for the group-name resolver. */
  targetTabId?: number;
  /** Okta org origin, for the group-name resolver's snapshot read. */
  oktaOrigin?: string | null;
  /** Whether the tab is on screen; gates the resolver's fetches. */
  isActive: boolean;
  /** The app's one scroller, whose list offset is captured before a push. */
  scrollRootRef?: React.RefObject<HTMLElement | null>;
  /** Rule id requested from another tab, opened once it is loaded. */
  selectedRuleId?: string | null;
  /** Called once the requested rule has been shown, so the parent can clear it. */
  onRuleSelected?: () => void;
}

/** What {@link useRulesTabNav} returns. */
export interface RulesTabNav {
  /** The stack itself: entries, trail, transition, `pop`. */
  nav: ViewStack<RulesViewEntry>;
  /** The focus target `useViewStack` moves into on a push. */
  viewRef: React.RefObject<HTMLDivElement | null>;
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
  /** The builder's rule, re-resolved against the live list; `null` for a new rule or no builder. */
  builderRule: FormattedRule | null;
  /** The rule a local press or a deep-link asked for, highlighted in the list. */
  activeRuleId: string | null;
  /** Ask for a rule to be opened from inside the tab (an analysis panel's View). */
  focusRule: (ruleId: string | null) => void;
  /** Push a rule's rung without capturing the list scroll (from a pushed rung). */
  pushRule: (rule: FormattedRule) => void;
  /** Push a rule's detail rung, remembering where the list was. */
  openRuleRung: (rule: FormattedRule) => void;
  /** Push the Duplicates rung, remembering where the list was. */
  openDuplicates: () => void;
  /** Push the builder rung; remembers where the list was when pushed from it. */
  openBuilder: (target: Omit<RuleBuilderEntry, 'kind'>) => void;
  /** Names a group id the open rung prints, once the resolver knows it. */
  resolveRuleGroupName: GroupNameResolver;
  /** Ask the resolver for ids a rung is about to print. */
  requestGroupNames: (groupIds: readonly string[]) => void;
}

/**
 * Own the Rules tab's rung stack and the requests that push onto it.
 *
 * @param options - See {@link UseRulesTabNavOptions}.
 */
export function useRulesTabNav({
  rules,
  targetTabId,
  oktaOrigin,
  isActive,
  scrollRootRef,
  selectedRuleId,
  onRuleSelected,
}: UseRulesTabNavOptions): RulesTabNav {
  // Local "scroll to this rule" focus (e.g. from the merge banner's View link),
  // combined with the cross-tab deep-link so both drive one highlight path.
  const [focusRuleId, setFocusRuleId] = useState<string | null>(null);
  const activeRuleId = selectedRuleId ?? focusRuleId;

  // The rung stack. The list stays mounted and hidden behind a pushed rule: unmounting
  // it would throw away the reveal window, the filter state and the focus-restore
  // target, and "back" would return to a reset list.
  const viewRef = useRef<HTMLDivElement>(null);
  const facts = useRuleConditionFacts();
  const getLabel = useCallback(
    (entry: RulesViewEntry) => viewCrumbLabel(entry, rules, facts),
    [rules, facts],
  );
  const nav = useViewStack<RulesViewEntry>({
    rootLabel: 'Group Rules',
    getLabel,
    getKey: viewCrumbKey,
    viewRef,
  });
  const { push: pushView, currentEntry } = nav;
  const pushRule = useCallback(
    (rule: FormattedRule) => pushView({ kind: 'rule', rule }),
    [pushView],
  );
  const onDuplicates = currentEntry?.kind === 'duplicates';
  // The Duplicates rung stays mounted (hidden) while a rule is pushed over it, so its
  // choices — the kept rule, a typed name, the merged sets — survive the round trip.
  const duplicatesInStack = nav.entries.some((entry) => entry.kind === 'duplicates');
  // The builder, like the Duplicates rung, stays mounted under a rule pushed over it.
  // Its text lives in the tab's draft store either way; mounting keeps its caret.
  const builderEntry = lastBuilderEntry(nav.entries);
  const onBuilder = currentEntry?.kind === 'builder';
  const builderRuleId = builderEntry?.ruleId ?? null;
  const builderRule = builderRuleId
    ? (rules.find((r) => r.id === builderRuleId) ??
      // A rule that vanished mid-draft: fall back to the copy its detail rung holds.
      pushedRule(nav.entries, builderRuleId))
    : null;

  const captureListScroll = useScrollPreservation(scrollRootRef ?? viewRef, nav.isRoot);

  // Re-resolve the pushed rule against the live list rather than the snapshot taken at
  // push time: a refresh, activate or merge replaces the objects in `rules`, and a rung
  // showing the pre-write copy would state the old status. Falls back to the pushed
  // entry so the rung survives a rule vanishing mid-read.
  const openRule =
    currentEntry?.kind === 'rule'
      ? (rules.find((r) => r.id === currentEntry.rule.id) ?? currentEntry.rule)
      : null;

  // Names the groups the open rule's condition points at — `isMemberOfGroup("00g…")`
  // is about a group nothing on this rung already holds the name of, so this is the one
  // condition surface that needs the resolver's fetch. Bounded to the rule on screen.
  const { resolveGroupName: resolveRuleGroupName, request: requestGroupNames } =
    useGroupNameResolver({ targetTabId, oktaOrigin, enabled: isActive });

  const referencedGroupIds = React.useMemo(
    () =>
      openRule
        ? [
            ...new Set(
              extractReferencedGroupIds(openRule.conditionExpression || openRule.condition),
            ),
          ]
        : [],
    [openRule],
  );

  useEffect(() => {
    if (referencedGroupIds.length > 0) requestGroupNames(referencedGroupIds);
  }, [referencedGroupIds, requestGroupNames]);

  /** Push a rule's detail rung, remembering where the list was. */
  const openRuleRung = useCallback(
    (ruleToOpen: FormattedRule) => {
      captureListScroll();
      pushRule(ruleToOpen);
    },
    [captureListScroll, pushRule],
  );

  const openDuplicates = useCallback(() => {
    captureListScroll();
    pushView({ kind: 'duplicates' });
  }, [captureListScroll, pushView]);

  const { isRoot } = nav;
  const openBuilder = useCallback(
    (target: Omit<RuleBuilderEntry, 'kind'>) => {
      if (isRoot) captureListScroll();
      pushView({ kind: 'builder', ...target });
    },
    [isRoot, captureListScroll, pushView],
  );

  // A requested rule — a cross-tab deep-link, or a "View" press inside an analysis
  // panel — opens its rung. The rung does not care what the list is filtered to, so no
  // filter clearing or scroll-to-row is needed to make the target reachable.
  //
  // A cross-tab deep link targets the rule's *rung*, as Groups' and Users' do: it pops
  // whatever rung is open first, so the arrival is one level deep. The panel's Back,
  // not this tab's trail, is the way to where the reader came from. A "View" inside
  // the tab is a step further down, so it pushes over the rung it was pressed on.
  const { reset: resetNav } = nav;
  useEffect(() => {
    if (!activeRuleId) return;
    const target = rules.find((r) => r.id === activeRuleId);
    if (!target) return; // not loaded yet; the loader effect above handles it
    if (openRule?.id === activeRuleId) return; // already showing it
    log.debug('Opening rule rung:', activeRuleId);
    captureListScroll();
    if (selectedRuleId) resetNav();
    pushRule(target);
    onRuleSelected?.();
    setFocusRuleId(null);
  }, [
    activeRuleId,
    selectedRuleId,
    rules,
    openRule,
    captureListScroll,
    resetNav,
    pushRule,
    onRuleSelected,
  ]);

  return {
    nav,
    viewRef,
    openRule,
    onDuplicates,
    duplicatesInStack,
    builderEntry,
    onBuilder,
    builderRule,
    activeRuleId,
    focusRule: setFocusRuleId,
    pushRule,
    openRuleRung,
    openDuplicates,
    openBuilder,
    resolveRuleGroupName,
    requestGroupNames,
  };
}
