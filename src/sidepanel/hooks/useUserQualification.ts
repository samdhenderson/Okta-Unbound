/**
 * @module sidepanel/hooks/useUserQualification
 * @description The user rung's two qualification verbs, *Check rule* and *Why not a member*,
 * over the user, memberships and rule inventory the rung already holds. It makes zero
 * evaluation requests: the subject is the rung's own user.
 *
 * @remarks
 * - The picked rule or group is tagged with the user it was picked for and retracted during
 *   render when the user changes. The verdict is a `useMemo` over the live memberships and
 *   inventory, so an add-to-group refresh flips `not-qualified` to `already-member` with no
 *   further action.
 * - A check whose inputs have not loaded is `pending`, never a verdict. A verdict over
 *   `memberships === undefined` would read every group as not held.
 * - A group forwarded without its type (a link from Home, whose chooser picks a group by name)
 *   is read once, by id, before it is assessed, because its type decides how membership can
 *   arise. A read that cannot state the type is `unavailable`, with the reason, never a
 *   verdict.
 *
 * @see docs/claims.md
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
import { useOktaApi } from './useOktaApi';
import { useEntityFacts } from './useEntityFacts';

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
  /** The connected org, keying the read of a group forwarded without its type. */
  oktaOrigin: string | null;
  /** Whether the rung is visible; gates the group picker's search. */
  enabled: boolean;
}

/** What the rung has been asked, and what it can say. */
export type UserQualificationCheck =
  | { readonly kind: 'none' }
  /** Asked, but an input has not loaded. Never a verdict. */
  | { readonly kind: 'pending'; readonly reason: 'memberships' | 'inventory' }
  /** Asked about a group whose type is being read. Never a verdict. */
  | { readonly kind: 'pending'; readonly reason: 'group'; readonly groupName: string }
  /** Asked about a group whose type could not be read; why, as a code. */
  | {
      readonly kind: 'unavailable';
      readonly reason: 'group-missing' | 'group-unread' | 'group-type-unreported';
      readonly groupName: string;
    }
  | { readonly kind: 'rule'; readonly rule: FormattedRule; readonly verdict: RuleUserVerdict }
  | {
      readonly kind: 'group';
      readonly group: QualificationGroup;
      readonly verdict: GroupUserVerdict;
    };

/** Return shape of {@link useUserQualification}. */
export interface UseUserQualificationReturn {
  /** The rule picker's open state and the inventory it filters; `[]` until available. */
  rulePicker: {
    isOpen: boolean;
    open: () => void;
    close: () => void;
    rules: readonly FormattedRule[];
  };
  groupPicker: UseGroupPickerReturn;
  check: UserQualificationCheck;
  /** Open the rule picker. `undefined` until the inventory is available; the verb is omitted. */
  openRulePicker: (() => void) | undefined;
  /** Open the group picker. `undefined` with no tab, and the verb is omitted. */
  openGroupPicker: (() => void) | undefined;
  pickRule: (rule: FormattedRule) => void;
  /**
   * Check the user against a group the reader did not pick here, such as a forwarded
   * link that already names it. Takes only what the verdict reads; a group
   * without its type is read first.
   */
  checkGroup: (group: QualificationGroup | UntypedGroup) => void;
  /** Drop the check. */
  clear: () => void;
}

/** The fields of a group a membership check reads: identity, a name to show, and its type. */
export type QualificationGroup = Pick<GroupSearchResult, 'id' | 'name' | 'type'>;

/** A group named by a link that did not carry its type: read before it is assessed. */
export type UntypedGroup = Pick<GroupSearchResult, 'id' | 'name'> & { type?: undefined };

type Picked =
  | { readonly userId: string; readonly target: { kind: 'rule'; rule: FormattedRule } }
  | { readonly userId: string; readonly target: { kind: 'group'; group: QualificationGroup } }
  | { readonly userId: string; readonly target: { kind: 'untyped-group'; group: UntypedGroup } };

/** Hook behind `UserQualificationSurface` and the strip's two check verbs. */
export function useUserQualification({
  user,
  memberships,
  rules,
  targetTabId,
  oktaOrigin,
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
  const checkGroup = useCallback(
    (group: QualificationGroup | UntypedGroup) => {
      if (!user) return;
      setHeld(
        group.type === undefined
          ? { userId: user.id, target: { kind: 'untyped-group', group } }
          : { userId: user.id, target: { kind: 'group', group } },
      );
    },
    [user],
  );
  const groupPicker = useGroupPicker({ targetTabId, onPick: onPickGroup, enabled });

  // One read of a forwarded group's own record, cache-first, for its type.
  const { makeApiRequest } = useOktaApi({ targetTabId });
  const api = useMemo(() => ({ makeApiRequest }), [makeApiRequest]);
  const untyped = picked?.target.kind === 'untyped-group' ? picked.target.group : null;
  const groupRead = useEntityFacts(
    api,
    oktaOrigin,
    untyped ? { kind: 'group', id: untyped.id } : null,
    enabled && untyped !== null && targetTabId !== null,
  );

  const clear = useCallback(() => setHeld(null), []);

  // Names every group the user holds; a rule's own map fills in its targets.
  const heldNames = useMemo(
    () => new Map((memberships ?? []).map((m) => [m.group.id, m.group.profile.name] as const)),
    [memberships],
  );

  // The group to assess: picked with its type, or read for it.
  const resolved = useMemo<
    | { kind: 'group'; group: QualificationGroup }
    | Extract<UserQualificationCheck, { groupName: string }>
    | null
  >(() => {
    if (!picked || picked.target.kind === 'rule') return null;
    if (picked.target.kind === 'group') return { kind: 'group', group: picked.target.group };
    const { group } = picked.target;
    const groupName = group.name;
    const { lookup } = groupRead;
    if (lookup?.kind === 'missing')
      return { kind: 'unavailable', reason: 'group-missing', groupName };
    if (lookup?.kind === 'found' && lookup.facts.kind === 'group') {
      const { type, name } = lookup.facts;
      if (type === null) return { kind: 'unavailable', reason: 'group-type-unreported', groupName };
      return { kind: 'group', group: { id: group.id, name, type } };
    }
    if (groupRead.failed) return { kind: 'unavailable', reason: 'group-unread', groupName };
    return { kind: 'pending', reason: 'group', groupName };
  }, [picked, groupRead.lookup, groupRead.failed]);

  const check = useMemo<UserQualificationCheck>(() => {
    if (!picked || !user) return { kind: 'none' };
    if (resolved && resolved.kind !== 'group') return resolved;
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

    if (!resolved) return { kind: 'none' };
    const { group } = resolved;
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
  }, [picked, resolved, user, memberships, rules, heldNames]);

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
    checkGroup,
    clear,
  };
}
