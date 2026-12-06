/**
 * @module sidepanel/components/groups/detail/groupDetailView/useGroupRungRefresh
 * @description The group rung's refresh: the app-level refresh control and the reload that
 * follows a 401 once the session is back.
 * @see docs/page-shell.md
 */
import { useCallback } from 'react';
import { useRefreshSubject } from '../../../../hooks/useRefreshSubject';
import { useReloadAfterSignIn } from '../../../../hooks/useReloadAfterSignIn';
import { invalidateGroupDetail } from '../../../../cache/rungInvalidation';
import type { UseGroupSourceReturn } from '../../../../hooks/useGroupSource';
import type { UseGroupRuleReferencesReturn } from '../../../../hooks/useGroupRuleReferences';
import type { UseGroupAccessGrantsReturn } from '../../../../hooks/useGroupAccessGrants';
import type { GroupSummary } from '../../../../../shared/types';

interface UseGroupRungRefreshOptions {
  group: GroupSummary;
  source: UseGroupSourceReturn;
  references: UseGroupRuleReferencesReturn;
  accessGrants: UseGroupAccessGrantsReturn;
  isActive: boolean;
}

export function useGroupRungRefresh({
  group,
  source,
  references,
  accessGrants,
  isActive,
}: UseGroupRungRefreshOptions): void {
  /*
    The app-level refresh control: drop the group's cache entries
    (`invalidateGroupDetail` holds the exact key set), then re-run every load the
    rung performs on open.

    The member walk is re-run conditionally. It is the only expensive read here,
    and re-walking it unasked would spend exactly the budget
    `AUTO_LOAD_MEMBER_CAP`'s gate exists to withhold. `memberStatus === 'idle'`
    is precisely "never paid for".
  */
  const membersLoaded = source.memberStatus !== 'idle';
  const refreshRung = useCallback(() => {
    invalidateGroupDetail(group.id);
    source.refreshRules();
    references.reload();
    accessGrants.reload();
    if (membersLoaded) source.analyzeMembers();
  }, [group.id, source, references, accessGrants, membersLoaded]);

  // Named by the group, not deictically: the chrome band describes the live Okta
  // tab, which may be on a different entity, so "Refresh this group" would be
  // ambiguous. The name reaches the tooltip and accessible name only.
  useRefreshSubject(group.name, refreshRung, isActive);
  // Reads the 401 interrupted reload once when the session is back.
  useReloadAfterSignIn(source.rulesFailure, source.refreshRules, isActive);
  useReloadAfterSignIn(source.memberFailure, source.analyzeMembers, isActive);
}
