/**
 * @module sidepanel/hooks/useUserQualification
 * @description The user rung's two qualification verbs — *Check rule* and *Why
 * not a member* — over the user, memberships and rule inventory the rung
 * already holds. Zero evaluation requests: the subject is the rung's own user
 * (ADR-0010).
 *
 * The picked rule or group is tagged with the user it was picked for and
 * retracted during render when the user changes. The verdict is a `useMemo`
 * over the live memberships and inventory, so an add-to-group refresh flips
 * `not-qualified` to `already-member` with no further action.
 *
 * A check whose inputs have not loaded is `pending`, never a verdict: a
 * verdict over `memberships === undefined` would read every group as not held.
 */

import { useCallback, useMemo, useState } from 'react';
import type { FormattedRule, GroupMembership, OktaUser } from '../../shared/types';
import type { RuleInventoryState } from './useUserMemberships';
import { assessGroupForUser, assessRuleForUser } from '../../shared/membership/qualification';
import type { GroupUserVerdict, RuleUserVerdict } from '../../shared/membership/qualificationTypes';
import { groupContextOf } from '../../shared/membership/groupContext';
import { targetGroupIdsOf } from '../../shared/membership/ruleExpression';
import type { GroupSearchResult } from './useAddToGroup';
import { useGroupPicker, type UseGroupPickerReturn } from './useGroupPicker';

/** Options for {@link useUserQualification}. */
export interface UseUserQualificationOptions {
  /** The rung's user, or `null` on the search rung. */
  user: OktaUser | null;
  /** The user's complete, classified memberships; `undefined` until loaded. */
  memberships: GroupMembership[] | undefined;
  /** The org's rule inventory, three-state. */
  rules: RuleInventoryState;
  /** `null` when no tab can serve the group search. */
  targetTabId: number | null;
  /** Whether the rung is visible; gates the group picker's search. */
  enabled: boolean;
}

/** What the rung has been asked, and what it can say. */
export type UserQualificationCheck =
  | { readonly kind: 'none' }
  /** Asked, but an input has not loaded. Never a verdict. */
  | { readonly kind: 'pending'; readonly reason: 'memberships' | 'inventory' }
  | { readonly kind: 'rule'; readonly rule: FormattedRule; readonly verdict: RuleUserVerdict }
  | {
      readonly kind: 'group';
      readonly group: QualificationGroup;
      readonly verdict: GroupUserVerdict;
    };

/** Return shape of {@link useUserQualification}. */
export interface UseUserQualificationReturn {
  /** The rule picker's open state and the inventory it filters — `[]` until available. */
  rulePicker: {
    isOpen: boolean;
    open: () => void;
    close: () => void;
    rules: readonly FormattedRule[];
  };
  groupPicker: UseGroupPickerReturn;
  check: UserQualificationCheck;
  /** Open the rule picker. `undefined` until the inventory is available — the verb is omitted. */
  openRulePicker: (() => void) | undefined;
  /** Open the group picker. `undefined` with no tab — the verb is omitted. */
  openGroupPicker: (() => void) | undefined;
  pickRule: (rule: FormattedRule) => void;
  /**
   * Check the user against a group the reader did not pick here — a forwarded
   * link that already names it. Takes only what the verdict reads.
   */
  checkGroup: (group: QualificationGroup) => void;
  /** Drop the check. */
  clear: () => void;
}

/** The fields of a group a membership check reads: identity, a name to show, and its type. */
export type QualificationGroup = Pick<GroupSearchResult, 'id' | 'name' | 'type'>;

type Picked =
  | { readonly userId: string; readonly target: { kind: 'rule'; rule: FormattedRule } }
  | { readonly userId: string; readonly target: { kind: 'group'; group: QualificationGroup } };

/** Hook behind `UserQualificationSurface` and the strip's two check verbs. */
export function useUserQualification({
  user,
  memberships,
  rules,
  targetTabId,
  enabled,
}: UseUserQualificationOptions): UseUserQualificationReturn {
  const [held, setHeld] = useState<Picked | null>(null);
  const [ruleOpen, setRuleOpen] = useState(false);

  // Retracted during render: a rule picked for one user never survives a frame
  // against the next.
  const picked = held && user && held.userId === user.id ? held : null;

  const pickRule = useCallback(
    (rule: FormattedRule) => {
      setRuleOpen(false);
      if (user) setHeld({ userId: user.id, target: { kind: 'rule', rule } });
    },
    [user],
  );

  const onPickGroup = useCallback(
    (group: QualificationGroup) => {
      if (user) setHeld({ userId: user.id, target: { kind: 'group', group } });
    },
    [user],
  );
  const groupPicker = useGroupPicker({ targetTabId, onPick: onPickGroup, enabled });

  const clear = useCallback(() => setHeld(null), []);

  // Names every group the user holds; a rule's own map fills in its targets.
  const heldNames = useMemo(
    () => new Map((memberships ?? []).map((m) => [m.group.id, m.group.profile.name] as const)),
    [memberships],
  );

  const check = useMemo<UserQualificationCheck>(() => {
    if (!picked || !user) return { kind: 'none' };
    if (memberships === undefined) return { kind: 'pending', reason: 'memberships' };
    const subject = { user, groupContext: groupContextOf(memberships) };

    if (picked.target.kind === 'rule') {
      const { rule } = picked.target;
      const names = new Map(heldNames);
      for (const [id, name] of Object.entries(rule.allGroupNamesMap ?? {})) names.set(id, name);
      return {
        kind: 'rule',
        rule,
        verdict: assessRuleForUser(rule, subject, names, rule.missingGroupIds),
      };
    }

    const { group } = picked.target;
    if (rules.status === 'unresolved') return { kind: 'pending', reason: 'inventory' };
    const feedingRules =
      rules.status === 'available'
        ? rules.rules.filter((rule) => targetGroupIdsOf(rule).includes(group.id))
        : null;
    const names = new Map(heldNames);
    names.set(group.id, group.name);
    return {
      kind: 'group',
      group,
      verdict: assessGroupForUser({
        group: { id: group.id, type: group.type },
        feedingRules,
        subject,
        groupNames: names,
      }),
    };
  }, [picked, user, memberships, rules, heldNames]);

  const openRule = useCallback(() => setRuleOpen(true), []);
  const closeRule = useCallback(() => setRuleOpen(false), []);

  return {
    rulePicker: {
      isOpen: ruleOpen,
      open: openRule,
      close: closeRule,
      rules: rules.status === 'available' ? rules.rules : [],
    },
    groupPicker,
    check,
    openRulePicker: user && rules.status === 'available' ? openRule : undefined,
    openGroupPicker: user && targetTabId !== null ? groupPicker.open : undefined,
    pickRule,
    checkGroup: onPickGroup,
    clear,
  };
}
