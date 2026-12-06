/**
 * @module sidepanel/components/rules/builder/useRuleEnvelope
 * @description The builder's envelope, the rule's name and target groups, as the draft stages
 * them over the rule (or over nothing, for a new rule).
 *
 * @remarks
 * - What shows is the staged value when there is one, else the rule's.
 * - Every edit goes through `RuleDrafts.writeEnvelope`, and a field edited back to where it
 *   started is dropped, so a staged field always means "Okta does not hold this".
 * - The same values feed the lint context, the save gate and the verbs' `next.name` and
 *   `next.groupIds`.
 * - The section's group names come from the rule's own maps, then from whatever the picker
 *   returned, then from the tab's resolver. The resolver is asked only for ids still unnamed,
 *   and only while the rung is on screen.
 *
 * @see docs/rule-builder.md
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormattedRule } from '../../../../shared/types';
import { sameGroupSet } from '../../../../shared/rules/ruleEdit';
import type { GroupNameResolver } from '../../shared';
import type { DraftEnvelope, RuleDraftKey, RuleDrafts } from './useRuleDrafts';

/** Options for {@link useRuleEnvelope}. */
export interface UseRuleEnvelopeOptions {
  /** Which draft this rung edits. */
  draftKey: RuleDraftKey;
  /** The rule being edited; `null` for a new rule. */
  rule: FormattedRule | null;
  /** The tab's draft store. */
  drafts: RuleDrafts;
  /** The held draft's staged envelope, if any (`useRuleBuilder`). */
  staged: DraftEnvelope | undefined;
  /** The condition text the editor started from, which a new draft keeps. */
  baseline: string;
  /** The rung's group-name resolver: the rule's map first, then the tab's. */
  resolveGroupName: GroupNameResolver;
  /** Ask the tab's resolver for ids the section is about to print. */
  requestGroupNames?: (groupIds: readonly string[]) => void;
  /** Whether the rung is on screen; gates the name requests. */
  isActive: boolean;
}

/** What {@link useRuleEnvelope} returns. */
export interface RuleEnvelope {
  /** The name as it stands in the draft. */
  name: string;
  /** Stage a new name. */
  setName: (next: string) => void;
  /** The target group ids as they stand in the draft, in order. */
  groupIds: readonly string[];
  /** Stage a group as a target. A no-op for one already there. */
  addTarget: (group: { id: string; name?: string }) => void;
  /** Stage a target's removal. */
  removeTarget: (groupId: string) => void;
  /** Targets the draft adds; every target, for a new rule. */
  added: readonly string[];
  /** Targets the draft removes from the rule. */
  removed: readonly string[];
  /** Names a target id, or `undefined` when no name is held. */
  nameOf: (groupId: string) => string | undefined;
  /** Display names for every named target, for the verbs' confirm lines. */
  names: Readonly<Record<string, string>>;
}

/** The rule's own names for its targets. */
function ruleNames(rule: FormattedRule | null): Record<string, string> {
  if (!rule) return {};
  const names: Record<string, string> = { ...rule.allGroupNamesMap };
  rule.groupIds.forEach((id, index) => {
    const name = rule.groupNames?.[index];
    // A `groupNames` entry equal to the id is the formatter's "unresolved" marker.
    if (name && name !== id && !names[id]) names[id] = name;
  });
  return names;
}

/**
 * Drive the envelope section.
 *
 * @param options - See {@link UseRuleEnvelopeOptions}.
 */
export function useRuleEnvelope({
  draftKey,
  rule,
  drafts,
  staged,
  baseline,
  resolveGroupName,
  requestGroupNames,
  isActive,
}: UseRuleEnvelopeOptions): RuleEnvelope {
  const startName = rule?.name ?? '';
  const startIds = useMemo<readonly string[]>(() => rule?.groupIds ?? [], [rule]);
  const name = staged?.name ?? startName;
  const groupIds = staged?.groupIds ?? startIds;
  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});

  const stage = useCallback(
    (next: { name: string; groupIds: readonly string[] }) => {
      const envelope: DraftEnvelope = {
        ...(next.name !== startName ? { name: next.name } : {}),
        ...(!sameGroupSet(next.groupIds, startIds) ? { groupIds: next.groupIds } : {}),
      };
      const empty = envelope.name === undefined && envelope.groupIds === undefined;
      drafts.writeEnvelope(draftKey, empty ? undefined : envelope, baseline);
    },
    [drafts, draftKey, baseline, startName, startIds],
  );

  const setName = useCallback((next: string) => stage({ name: next, groupIds }), [stage, groupIds]);

  const addTarget = useCallback(
    (group: { id: string; name?: string }) => {
      if (groupIds.includes(group.id)) return;
      if (group.name) setPicked((prev) => ({ ...prev, [group.id]: group.name as string }));
      stage({ name, groupIds: [...groupIds, group.id] });
    },
    [stage, name, groupIds],
  );

  const removeTarget = useCallback(
    (groupId: string) => stage({ name, groupIds: groupIds.filter((id) => id !== groupId) }),
    [stage, name, groupIds],
  );

  const added = useMemo(() => {
    const held = new Set(startIds);
    return groupIds.filter((id) => !held.has(id));
  }, [groupIds, startIds]);
  const removed = useMemo(() => {
    const next = new Set(groupIds);
    return startIds.filter((id) => !next.has(id));
  }, [groupIds, startIds]);

  const own = useMemo(() => ({ ...ruleNames(rule), ...picked }), [rule, picked]);
  const nameOf = useCallback(
    (groupId: string) => own[groupId] ?? resolveGroupName(groupId),
    [own, resolveGroupName],
  );
  const names = useMemo(() => {
    const out: Record<string, string> = {};
    for (const id of [...groupIds, ...removed]) {
      const known = nameOf(id);
      if (known) out[id] = known;
    }
    return out;
  }, [groupIds, removed, nameOf]);

  const unnamed = useMemo(() => groupIds.filter((id) => !own[id]), [groupIds, own]);
  useEffect(() => {
    if (isActive && unnamed.length > 0) requestGroupNames?.(unnamed);
  }, [isActive, unnamed, requestGroupNames]);

  return { name, setName, groupIds, addTarget, removeTarget, added, removed, nameOf, names };
}
