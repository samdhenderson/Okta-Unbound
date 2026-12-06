/**
 * @module sidepanel/components/groups/detail/groupDetailView/useRuleGroupNames
 * @description Resolves the group ids named inside the rule conditions the group rung prints,
 * so the Rules pane and the user check read names rather than raw ids.
 * @see docs/state-management.md
 */
import { useEffect, useMemo } from 'react';
import { useGroupNameResolver } from '../../../../hooks/useGroupNameResolver';
import { extractReferencedGroupIds } from '../../../../../shared/rules/groupRuleIndex';
import type { FeedingRule } from '../../../../hooks/useGroupSource';
import type { ReferencingRule } from '../../../../hooks/useGroupRuleReferences';

interface UseRuleGroupNamesOptions {
  feedingRules: FeedingRule[];
  referencingRules: ReferencingRule[];
  targetTabId: number | null;
  oktaOrigin?: string | null;
  isActive: boolean;
}

export function useRuleGroupNames({
  feedingRules,
  referencingRules,
  targetTabId,
  oktaOrigin,
  isActive,
}: UseRuleGroupNamesOptions) {
  /*
    Names for the group ids inside the rule conditions this rung prints. Rules
    reaching this view are formatted by `formatRuleForDisplay`, which never
    populates `allGroupNamesMap`, so without this resolver every referenced
    group reads as a raw id.
  */
  const rulesOnScreen = useMemo(
    () => [...feedingRules, ...referencingRules],
    [feedingRules, referencingRules],
  );
  const { resolveGroupName: resolveRuleGroupName, request: requestGroupNames } =
    useGroupNameResolver({ targetTabId, oktaOrigin, enabled: isActive });

  const referencedGroupIds = useMemo(
    () => [
      ...new Set(
        rulesOnScreen.flatMap((rule) =>
          extractReferencedGroupIds(rule.conditionExpression || rule.condition),
        ),
      ),
    ],
    [rulesOnScreen],
  );

  useEffect(() => {
    if (referencedGroupIds.length > 0) requestGroupNames(referencedGroupIds);
  }, [referencedGroupIds, requestGroupNames]);

  return resolveRuleGroupName;
}
