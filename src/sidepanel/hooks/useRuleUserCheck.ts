/**
 * @module sidepanel/hooks/useRuleUserCheck
 * @description The rule rung's "Check user" verb: a user picker, a qualification subject
 * scoped to the rule, and the verdict of that rule against that subject.
 *
 * @remarks
 * - The verdict is derived, not stored (`useMemo` over the live rule and the held subject), so
 *   a refreshed rule re-answers at once, and a rule change retracts the subject, and with it
 *   the verdict, in the same render.
 */

import { useCallback, useMemo } from 'react';
import type { FormattedRule } from '../../shared/types';
import { assessRuleForUser } from '../../shared/membership/qualification';
import type { RuleUserVerdict } from '../../shared/membership/qualificationTypes';
import { useQualificationSubject, type QualificationSubjectState } from './useQualificationSubject';
import { useUserPicker, type UseUserPickerReturn } from './useUserPicker';

/** Options for {@link useRuleUserCheck}. */
export interface UseRuleUserCheckOptions {
  rule: FormattedRule;
  /** `null` when no Okta tab is available; the verb is then not offered. */
  targetTabId: number | null;
  /** Whether the owning tab is visible; gates the picker's search. */
  enabled: boolean;
}

/** Return shape of {@link useRuleUserCheck}. */
export interface UseRuleUserCheckReturn {
  picker: UseUserPickerReturn;
  subject: QualificationSubjectState;
  /** Present exactly when the subject is loaded. */
  verdict: RuleUserVerdict | null;
  /** Open the picker. `undefined` with no tab: the verb is omitted, never disabled. */
  openPicker: (() => void) | undefined;
  /**
   * Check one user by id, exactly as a pick in the picker would, for a link that
   * arrives naming the user. `undefined` with no tab, like {@link openPicker}.
   */
  checkUser: ((userId: string) => void) | undefined;
  /** Drop the subject and its verdict. */
  clear: () => void;
  /** Load the failed subject again (the status line's Retry). */
  retry: () => void;
}

/** Hook behind the rule rung's "Check user" verb and its section. */
export function useRuleUserCheck({
  rule,
  targetTabId,
  enabled,
}: UseRuleUserCheckOptions): UseRuleUserCheckReturn {
  const {
    state: subject,
    load,
    clear,
    retry,
  } = useQualificationSubject({
    targetTabId,
    scopeKey: rule.id,
  });

  const onPick = useCallback((user: { id: string }) => load(user.id), [load]);
  const picker = useUserPicker({ targetTabId, onPick, enabled });

  const names = rule.allGroupNamesMap;
  const groupNames = useMemo(() => (names ? new Map(Object.entries(names)) : undefined), [names]);

  const verdict = useMemo(
    () =>
      subject.status === 'loaded'
        ? assessRuleForUser(
            rule,
            { user: subject.user, groupContext: subject.groupContext },
            groupNames,
            rule.missingGroupIds,
          )
        : null,
    [rule, subject, groupNames],
  );

  return {
    picker,
    subject,
    verdict,
    openPicker: targetTabId === null ? undefined : picker.open,
    checkUser: targetTabId === null ? undefined : load,
    clear,
    retry,
  };
}
