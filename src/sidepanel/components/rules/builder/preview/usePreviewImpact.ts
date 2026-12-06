/**
 * @module sidepanel/components/rules/builder/preview/usePreviewImpact
 * @description The preview's one-hop impact, read from the panel's org snapshot index.
 *
 * @remarks
 * - Zero requests. It never syncs and never fetches.
 * - A collection that has not finished a walk is stated as such by {@link buildImpact}.
 */
import { useMemo } from 'react';
import { useOrgEntityIndexIfMounted } from '../../../../contexts/OrgEntityIndexContext';
import { buildImpact, type ImpactSnapshot, type PreviewImpact } from './impactModel';

/**
 * The one-hop impact for the rule's target groups.
 *
 * @param targetGroupIds - The groups the rule assigns into.
 * @param editedRuleId - The rule being edited; `null` for a new rule.
 */
export function usePreviewImpact(
  targetGroupIds: readonly string[],
  editedRuleId: string | null,
): PreviewImpact {
  const index = useOrgEntityIndexIfMounted();
  const appGroups = index?.appGroups;
  const apps = index?.apps;
  const rules = index?.rules;

  const snapshot = useMemo((): ImpactSnapshot | null => {
    if (!appGroups || !apps || !rules) return null;
    const appNames = new Map<string, string>();
    for (const app of apps.rows) {
      const label = app.label || app.name;
      if (app.id && label) appNames.set(app.id, label);
    }
    return {
      appGroupRecordIds: appGroups.records.map((record) => record.id),
      appGroupsComplete: appGroups.complete,
      appGroupsWalkedAt: appGroups.lastFullWalkAt,
      appNames,
      rules: rules.rows,
      rulesComplete: rules.complete,
      rulesWalkedAt: rules.lastFullWalkAt,
    };
  }, [appGroups, apps, rules]);

  const key = targetGroupIds.join(',');
  return useMemo(
    () => buildImpact(key ? key.split(',') : [], editedRuleId, snapshot),
    [key, editedRuleId, snapshot],
  );
}
