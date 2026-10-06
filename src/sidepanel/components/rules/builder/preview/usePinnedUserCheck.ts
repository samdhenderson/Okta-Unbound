/**
 * @module sidepanel/components/rules/builder/preview/usePinnedUserCheck
 * @description The preview's pinned test user: the user open in the Okta tab,
 * checked against the draft condition.
 *
 * **Loaded on a press, never on arrival.** Detecting a user page costs nothing;
 * reading the user costs one request and a walk of their groups, so the check is
 * offered with that quote and runs when pressed (the detected-user rule: admin
 * navigation never fetches on its own). Once loaded the verdict is derived from
 * the draft on every render, so it follows each edit at no cost.
 *
 * The subject belongs to the detected user: when the Okta tab moves to another
 * user, the loaded subject is retracted in the same render.
 *
 * The draft is assessed as a synthetic rule: the edited rule (status, exclusions,
 * targets) with the editor's text as its condition, or a new rule with no
 * exclusions. The verdict reads the condition and the exclusion list only; the
 * rule's status is not part of what this check says.
 */
import { useMemo } from 'react';
import type { FormattedRule, MembershipRule, UserInfo } from '../../../../../shared/types';
import { assessRuleForUser } from '../../../../../shared/membership/qualification';
import type { RuleUserVerdict } from '../../../../../shared/membership/qualificationTypes';
import type { RuleGroupContext } from '../../../../../shared/ruleEvaluator';
import type { OktaUser, UserStatus } from '../../../../../shared/types';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
} from '../../../../../shared/rules/ruleConditionFacts';
import {
  useQualificationSubject,
  type QualificationSubjectState,
} from '../../../../hooks/useQualificationSubject';
import type { VerbCost } from '../../../../selection/verbs/types';

/** What loading the pinned user spends: the user, then a walk of their groups. */
export const PINNED_USER_QUOTE: VerbCost = {
  requests: 1,
  walks: [{ count: 1, kind: 'user-membership' }],
  writes: 0,
};

/** Why the pinned user could not be loaded. */
export type PinnedUserFailure = Extract<QualificationSubjectState, { status: 'failed' }>['reason'];

/** The pinned user's state. `null` when no user is open in the Okta tab: nothing renders. */
export type PinnedUserView =
  | null
  | { readonly kind: 'offer'; readonly name: string; readonly quote: VerbCost }
  | { readonly kind: 'loading'; readonly name: string }
  | { readonly kind: 'failed'; readonly name: string; readonly reason: PinnedUserFailure }
  | {
      readonly kind: 'verdict';
      readonly name: string;
      readonly user: OktaUser;
      readonly groupContext: RuleGroupContext;
      readonly verdict: RuleUserVerdict;
      /**
       * Whether a rule reaches a user of their status: `in`, `out` (verified), or
       * `unverified` while `defaultStatusScope` is pending and the status is not
       * ACTIVE, the one status both readings of the fact include.
       */
      readonly statusScope: 'in' | 'out' | 'unverified';
    };

/** What {@link usePinnedUserCheck} returns. */
export interface PinnedUserCheck {
  view: PinnedUserView;
  /** Load the detected user. A no-op with none detected. */
  check: () => void;
}

/** Options for {@link usePinnedUserCheck}. */
export interface UsePinnedUserCheckOptions {
  /** The user open in the Okta tab, or `null`. */
  pageUser: UserInfo | null;
  /** The connected Okta tab, or `null`. */
  targetTabId: number | null;
  /** The draft condition. Untrusted; never logged. */
  source: string;
  /** The rule being edited; `null` for a new rule. */
  rule: FormattedRule | null;
  /** The Okta behaviours the check rests on; a story varies one. */
  facts?: RuleConditionFacts;
}

/** Whether a rule reaches a user of this status, per the fact's state. */
function statusScopeOf(status: UserStatus, facts: RuleConditionFacts): 'in' | 'out' | 'unverified' {
  const scope = facts.defaultStatusScope.state;
  if (scope.status === 'verified') return scope.value.includes(status) ? 'in' : 'out';
  return status === 'ACTIVE' ? 'in' : 'unverified';
}

/** The draft as a rule the qualification engine can assess. */
function draftRule(rule: FormattedRule | null, source: string): MembershipRule {
  const expression = source.trim();
  if (rule) return { ...rule, conditionExpression: expression, conditions: undefined };
  return { id: '', name: '', status: 'INACTIVE', conditionExpression: expression };
}

/**
 * Hold the pinned test user and their verdict on the draft.
 *
 * @param options - See {@link UsePinnedUserCheckOptions}.
 */
export function usePinnedUserCheck({
  pageUser,
  targetTabId,
  source,
  rule,
  facts = RULE_CONDITION_FACTS,
}: UsePinnedUserCheckOptions): PinnedUserCheck {
  const userId = pageUser?.userId ?? null;
  const subject = useQualificationSubject({ targetTabId, scopeKey: userId });
  const { load } = subject;
  const state = subject.state;

  const names = rule?.allGroupNamesMap;
  const groupNames = useMemo(() => (names ? new Map(Object.entries(names)) : undefined), [names]);
  const draft = useMemo(() => draftRule(rule, source), [rule, source]);

  const view = useMemo((): PinnedUserView => {
    if (!pageUser) return null;
    const name = pageUser.userName || pageUser.userId;
    switch (state.status) {
      case 'idle':
        return { kind: 'offer', name, quote: PINNED_USER_QUOTE };
      case 'loading':
        return { kind: 'loading', name };
      case 'failed':
        return { kind: 'failed', name, reason: state.reason };
      case 'loaded':
        return {
          kind: 'verdict',
          name,
          user: state.user,
          groupContext: state.groupContext,
          verdict: assessRuleForUser(
            draft,
            { user: state.user, groupContext: state.groupContext },
            groupNames,
          ),
          statusScope: statusScopeOf(state.user.status, facts),
        };
    }
  }, [pageUser, state, draft, groupNames, facts]);

  return {
    view,
    check: () => {
      if (userId) load(userId);
    },
  };
}
