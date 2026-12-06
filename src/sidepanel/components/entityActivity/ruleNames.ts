/**
 * @module sidepanel/components/entityActivity/ruleNames
 * @description Group-rule names for the Activity panes, read from the org snapshot the
 * background already holds. It makes zero requests.
 *
 * @remarks
 * - A rule the snapshot does not hold is linked by id, with its name stated as not loaded.
 *
 * @see docs/activity.md
 */
import { createContext, useContext, useMemo } from 'react';
import { useOrgSnapshot } from '../../cache/useOrgSnapshot';
import type { OktaGroupRule } from '../../../shared/types';

/** Rule names by id, as far as the snapshot knows them. */
export const RuleNamesContext = createContext<ReadonlyMap<string, string>>(new Map());

/** The rule names in scope. */
export function useRuleNames(): ReadonlyMap<string, string> {
  return useContext(RuleNamesContext);
}

/**
 * Read rule names from the snapshot. Never syncs: the snapshot is read as it
 * stands, so opening an Activity pane spends no request on names.
 *
 * @param origin - The connected org's origin; `null` reads nothing.
 */
export function useSnapshotRuleNames(origin: string | null): ReadonlyMap<string, string> {
  const { rows } = useOrgSnapshot<OktaGroupRule>('rules', origin, null, { enabled: false });
  return useMemo(() => new Map(rows.map((rule) => [rule.id, rule.name])), [rows]);
}
