/**
 * @module sidepanel/components/groups/compare/GroupComparisonView
 * @description The Groups tab's comparison rung: the memberships of 2 to 5 groups, pushed
 * like the user comparison rather than opened in a modal.
 *
 * @remarks
 * - Entered from a 2 to 5 tick on the list, or from the group rung's picker.
 * - The rung reads each group's members once, only while it is on screen
 *   ({@link useGroupComparisonRun}), then shows the overlap.
 * - Back is the tab's header. The list it returns to keeps its ticks, because it was hidden,
 *   never unmounted.
 * - The tab's `PageHeader` names the comparison. This body opens on the answer.
 */
import React, { useCallback } from 'react';
import { EmptyState, LoadingSpinner } from '../../shared';
import GroupComparisonResults from './GroupComparisonResults';
import { buildGroupComparisonCsv } from './groupComparisonCsv';
import { useGroupComparisonRun, type CompareGroups } from '../../../hooks/useGroupComparisonRun';
import type { GroupSummary, OktaUser } from '../../../../shared/types';
import { downloadCSV, getDateForFilename } from '../../../../shared/utils/csvUtils';
import { pluralNoun } from '../../../../shared/utils/plural';

/** Props for {@link GroupComparisonView}. */
export interface GroupComparisonViewProps {
  /** The 2–5 groups to compare, as picked. */
  groups: GroupSummary[];
  /** `useOktaApi`'s `compareGroups`. */
  compareGroups: CompareGroups;
  /** Members already read this session, keyed by group id. */
  memberCache: Map<string, OktaUser[]>;
  /** `false` while the Groups tab is hidden: the read waits. */
  isActive: boolean;
}

/** Renders the comparison rung's body: the read, its failure, or the answer. */
const GroupComparisonView: React.FC<GroupComparisonViewProps> = ({
  groups,
  compareGroups,
  memberCache,
  isActive,
}) => {
  const { state, retry } = useGroupComparisonRun({ groups, compareGroups, memberCache, isActive });

  const download = useCallback(() => {
    if (state.status !== 'done') return;
    downloadCSV(
      buildGroupComparisonCsv(state.result),
      `group_comparison_${getDateForFilename()}.csv`,
    );
  }, [state]);

  if (state.status === 'failed') {
    return (
      <EmptyState
        icon="alert"
        title="The comparison didn't finish"
        description="A group's members could not be read, so no overlap is shown: figures from some of the groups would understate every one of them."
        actions={[{ label: 'Try again', onClick: retry }]}
      />
    );
  }

  if (state.status === 'running') {
    return (
      <LoadingSpinner
        size="lg"
        centered
        message={`Reading the members of ${state.total} ${pluralNoun(state.total, 'group')} — ${state.loaded} of ${state.total} read.`}
      />
    );
  }

  return <GroupComparisonResults result={state.result} onDownload={download} />;
};

export default GroupComparisonView;
