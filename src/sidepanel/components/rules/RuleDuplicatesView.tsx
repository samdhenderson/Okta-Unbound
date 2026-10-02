/**
 * @module sidepanel/components/rules/RuleDuplicatesView
 * @description Binds the Duplicates rung to the merge: `useRuleMerge` drives the
 * `VerbRunner` confirm, run and results, and `DuplicatesRung` renders the sets.
 *
 * Split from `RulesTab` so the tab shell stays a coordinator: the tab owns the
 * stack and the header, this owns the merge. The group-name lookup reads the
 * names the loaded rules already carry first and falls back to the tab's
 * resolver, so a target group is named wherever any loaded rule names it, and
 * an id nothing has a name for renders as an id.
 */
import React, { useCallback, useEffect, useMemo } from 'react';
import DuplicatesRung from './DuplicatesRung';
import VerbRunner from '../selection/run/VerbRunner';
import type { FormattedRule } from '../../../shared/types';
import type { DuplicateSet } from '../../../shared/rules/duplicateSets';
import { extractReferencedGroupIds } from '../../../shared/rules/groupRuleIndex';
import type { VerbApi } from '../../selection/verbs/types';
import { useRuleMerge } from '../../hooks/useRuleMerge';
import type { GroupNameLookup } from './ruleMergeCopy';

/** Props for {@link RuleDuplicatesView}. */
interface RuleDuplicatesViewProps {
  /** The duplicate sets found in the loaded rules (`findDuplicateSets`). */
  sets: readonly DuplicateSet[];
  /** Every loaded rule: names for target groups, and the rename's collision check. */
  rules: readonly FormattedRule[];
  /** The tab's one Okta client. */
  api: VerbApi;
  /** Whether an Okta tab is connected. Without one, no set offers **Review merge**. */
  connected: boolean;
  /** The connected org's origin, or `null`. */
  oktaOrigin?: string | null;
  /** The tab's group-name resolver, for ids no loaded rule names. */
  resolveGroupName: GroupNameLookup;
  /** Ask the resolver for ids this rung prints that no loaded rule names. */
  requestGroupNames: (groupIds: readonly string[]) => void;
  /** Push a member rule's detail rung over the Duplicates rung. */
  onViewRule: (rule: FormattedRule) => void;
  /** Reload the rules after a run reached Okta, so a merged set drops out. */
  onSettled: () => void;
}

/**
 * The Duplicates rung with its merge wired.
 *
 * @param props - See {@link RuleDuplicatesViewProps}.
 */
const RuleDuplicatesView: React.FC<RuleDuplicatesViewProps> = ({
  sets,
  rules,
  api,
  connected,
  oktaOrigin,
  resolveGroupName,
  requestGroupNames,
  onViewRule,
  onSettled,
}) => {
  // Every name a loaded rule carries for one of its target groups.
  const knownNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const rule of rules) {
      rule.groupIds.forEach((id, index) => {
        const name = rule.groupNames?.[index];
        if (name && !names.has(id)) names.set(id, name);
      });
    }
    return names;
  }, [rules]);

  const groupName = useCallback<GroupNameLookup>(
    (id) => knownNames.get(id) ?? resolveGroupName(id),
    [knownNames, resolveGroupName],
  );

  // The ids the cards print: target groups, excluded groups, and the groups a
  // shared condition names. Only the ones no loaded rule names go to the resolver.
  const unnamedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const set of sets) {
      for (const id of extractReferencedGroupIds(set.expression)) ids.add(id);
      for (const id of set.unionGroupIds) ids.add(id);
      for (const rule of set.rules) for (const id of rule.excludedGroupIds ?? []) ids.add(id);
    }
    return [...ids].filter((id) => !knownNames.has(id));
  }, [sets, knownNames]);

  useEffect(() => {
    if (unnamedIds.length > 0) requestGroupNames(unnamedIds);
  }, [unnamedIds, requestGroupNames]);

  const merge = useRuleMerge({ api, oktaOrigin, groupName, onSettled });

  return (
    <>
      <DuplicatesRung
        sets={sets}
        allRules={rules}
        merged={merge.merged}
        groupName={groupName}
        onViewRule={onViewRule}
        onReviewMerge={connected ? merge.startMerge : undefined}
        notice={merge.actorNotice}
        onDismissNotice={merge.dismissActorNotice}
      />
      <VerbRunner run={merge.run} basket={merge.basket} />
    </>
  );
};

export default RuleDuplicatesView;
