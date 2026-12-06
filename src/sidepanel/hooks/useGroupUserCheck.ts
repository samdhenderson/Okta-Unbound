/**
 * @module sidepanel/hooks/useGroupUserCheck
 * @description The group rung's "Check user" verb: a user picker, a qualification subject scoped
 * to the group, and the verdict of every rule feeding the group against that subject.
 *
 * @remarks
 * - The feeding rules are the rung's own (`useGroupSource`); only the subject is fetched.
 * - A rules load still in flight is `pending`, never a verdict: an empty list read as "no
 *   feeding rule" would be a confident wrong answer.
 * - A failed rules load is `feedingRules: null`, which the engine reports as
 *   `inventory-unavailable`.
 */

import { useCallback, useMemo } from 'react';
import type { GroupSummary } from '../../shared/types';
import { assessGroupForUser } from '../../shared/membership/qualification';
import type { GroupUserVerdict } from '../../shared/membership/qualificationTypes';
import type { FeedingRule, SourceStatus } from './useGroupSource';
import { useQualificationSubject, type QualificationSubjectState } from './useQualificationSubject';
import { useUserPicker, type UseUserPickerReturn } from './useUserPicker';

/** Options for {@link useGroupUserCheck}. */
export interface UseGroupUserCheckOptions {
  group: GroupSummary;
  feedingRules: readonly FeedingRule[];
  rulesStatus: SourceStatus;
  /** `null` when no Okta tab is available; the verb is then not offered. */
  targetTabId: number | null;
  /** Whether the owning tab is visible; gates the picker's search. */
  enabled: boolean;
}

/** The answer, or why there is none yet. */
export type GroupUserCheck =
  | { readonly kind: 'none' }
  /** Subject loaded, feeding rules still loading. Never a verdict. */
  | { readonly kind: 'pending' }
  | { readonly kind: 'verdict'; readonly verdict: GroupUserVerdict };

/** Return shape of {@link useGroupUserCheck}. */
export interface UseGroupUserCheckReturn {
  picker: UseUserPickerReturn;
  subject: QualificationSubjectState;
  check: GroupUserCheck;
  /** Open the picker. `undefined` with no tab: the verb is omitted, never disabled. */
  openPicker: (() => void) | undefined;
  clear: () => void;
  /** Load the failed subject again (the status line's Retry). */
  retry: () => void;
}

/** Hook behind the group rung's "Check user" verb and its section. */
export function useGroupUserCheck({
  group,
  feedingRules,
  rulesStatus,
  targetTabId,
  enabled,
}: UseGroupUserCheckOptions): UseGroupUserCheckReturn {
  const {
    state: subject,
    load,
    clear,
    retry,
  } = useQualificationSubject({
    targetTabId,
    scopeKey: group.id,
  });

  const onPick = useCallback((user: { id: string }) => load(user.id), [load]);
  const picker = useUserPicker({ targetTabId, onPick, enabled });

  const check = useMemo<GroupUserCheck>(() => {
    if (subject.status !== 'loaded') return { kind: 'none' };
    if (rulesStatus === 'idle' || rulesStatus === 'loading') return { kind: 'pending' };
    const names = new Map<string, string>([[group.id, group.name]]);
    for (const rule of feedingRules) {
      for (const [id, name] of Object.entries(rule.allGroupNamesMap ?? {})) names.set(id, name);
    }
    return {
      kind: 'verdict',
      verdict: assessGroupForUser({
        group: { id: group.id, type: group.type },
        feedingRules: rulesStatus === 'error' ? null : feedingRules,
        subject: { user: subject.user, groupContext: subject.groupContext },
        groupNames: names,
      }),
    };
  }, [subject, rulesStatus, feedingRules, group.id, group.name, group.type]);

  return {
    picker,
    subject,
    check,
    openPicker: targetTabId === null ? undefined : picker.open,
    clear,
    retry,
  };
}
