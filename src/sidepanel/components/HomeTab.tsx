/**
 * @module sidepanel/components/HomeTab
 * @description The side panel's first tab: a jump bar over the org.
 *
 * The reader says what they want, and every fact on the tab either arrives free,
 * arrives in one list request, or is a button. This component composes and does not
 * fetch: it owns the wiring (which searchers exist, where a result goes) and
 * delegates behaviour to {@link module:sidepanel/hooks/useJumpResolver} and the
 * request cost to the shell's
 * {@link module:sidepanel/contexts/OrgEntityIndexContext}, which the ⌘K palette
 * reads too.
 *
 * `searchers` is built from `canNavigateTo`, so this build searches exactly the kinds
 * it can open and the bar cannot return a row that does nothing when pressed. Ids are
 * exempt: a pasted id is always resolved, and an unreachable one still gets an
 * "Open in Okta" route.
 *
 * `useHomeReports` owns no sync ladder; `useOrgFigures` owns the single top-up Home
 * is allowed to spend per mount, and a second consumer would double it. Home has no
 * `PageHeader`: a header here could only say "Home", so the jump bar is the first
 * thing in the scroller.
 */
import React, { useState } from 'react';
import JumpBar from './home/JumpBar';
import WorkingSet from './home/WorkingSet';
import OrgSnapshotCard from './home/OrgSnapshotCard';
import ReportsCard from './home/ReportsCard';
import GuideLinkRow from './home/GuideLinkRow';
import { useOktaApi } from '../hooks/useOktaApi';
import { useWorkingSet } from '../hooks/useWorkingSet';
import { useOrgFigures } from '../hooks/useOrgFigures';
import { useHomeReports } from '../hooks/useHomeReports';
import { useJumpResolver, type JumpResult } from '../hooks/useJumpResolver';
import { useEntitySearchSources } from '../hooks/useEntitySearchSources';
import { useStaggerReveal } from '../hooks/useStaggerReveal';
import { useEntityNavigation } from '../contexts/NavigationContext';
import { useOrgEntityIndex } from '../contexts/OrgEntityIndexContext';
import { navigationTarget } from './home/jumpDestinations';
import type { WorkingSetRef } from '../../shared/storage/workingSetStore';
import type { ListViewRequest, ListViewTab } from '../listViewRequest';
import { openGuide } from '../../shared/guide';

/** Props for {@link HomeTab}. */
export interface HomeTabProps {
  /**
   * Whether this tab is the one on screen. Every tab stays mounted, so this gates
   * the search and the snapshot sync: a hidden tab issues no Okta traffic.
   */
  isActive: boolean;
  /** Browser tab hosting the Okta session; every request is routed to it. */
  targetTabId: number | null;
  /** Okta org origin, for deep links and for scoping the org snapshot. */
  oktaOrigin?: string | null;
  /**
   * Open a list tab with one filter already applied: what the org card's
   * sub-counts do. See {@link module:sidepanel/listViewRequest}.
   */
  onOpenListView: (request: ListViewRequest) => void;
  /** Open a list tab unfiltered: what an org card headline does. */
  onOpenTab: (tab: ListViewTab) => void;
  /**
   * Open a group's Insights pane with its MFA-coverage scan armed and un-run:
   * where the reports card's launcher sends a chosen group.
   *
   * A prop rather than a `navigateTo` call: the navigation context addresses
   * *entities*, and which pane of a group's detail view a push lands on is not a
   * property of the group. `App.tsx` owns that route.
   */
  onScanGroupMfa: (groupId: string) => void;
}

/**
 * The kinds Home's jump bar fans out over: two, not the five the ⌘K palette
 * searches, because every kind added here is another endpoint queried per settle.
 * Module-level because {@link module:sidepanel/hooks/useEntitySearchSources}
 * memoizes on this reference; an inline literal would re-issue the fan-out every
 * render.
 */
const HOME_JUMP_KINDS = ['group', 'user'] as const;

const HomeTab: React.FC<HomeTabProps> = ({
  isActive,
  targetTabId,
  oktaOrigin,
  onOpenListView,
  onOpenTab,
  onScanGroupMfa,
}) => {
  const api = useOktaApi({ targetTabId, oktaOrigin });
  const nav = useEntityNavigation();

  // The shell's one mount, read here rather than opened here: the provider gates the
  // sync on Home being on screen, so `isActive` still decides whether this tab drives
  // org traffic.
  const index = useOrgEntityIndex();
  const workingSet = useWorkingSet(oktaOrigin);
  const orgFigures = useOrgFigures({
    index,
    enabled: isActive,
    connected: targetTabId !== null,
  });
  // No `enabled` and no sync of its own: the report is a join over the rows
  // `useOrgFigures` already mounted, and that hook owns the single top-up.
  const { reports, groupChoices, groupChoicesStatus } = useHomeReports({ index });

  // Captured once, at mount: `autoFocus` applies on mount only and the tab is never
  // unmounted, so this cannot re-steal focus on a later return to Home. Gated on
  // visibility because an open-but-hidden panel must not pull focus.
  const [autoFocus] = useState(() => isActive && document.visibilityState === 'visible');

  const { searchers, fetchers } = useEntitySearchSources({ api, index, kinds: HOME_JUMP_KINDS });

  const jump = useJumpResolver({ index, searchers, fetchers, enabled: isActive });

  // Holds the four cards until the stack scrolls into view, then cascades them on one
  // `--dur-travel` budget rather than letting each pop in on its own mount.
  const setStaggerRef = useStaggerReveal();

  const handleSelect = (result: JumpResult) => {
    nav.navigateTo({ type: navigationTarget(result.kind), id: result.id });
  };

  const handleOpenEntry = (entry: WorkingSetRef) => {
    nav.navigateTo({ type: entry.kind, id: entry.id });
  };

  return (
    <div className="tab-content active">
      <div
        ref={setStaggerRef}
        data-testid="home-card-stack"
        className="w-full max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung) rise-in-stagger"
      >
        <JumpBar
          jump={jump}
          onSelect={handleSelect}
          canReach={(kind) => nav.canNavigateTo(navigationTarget(kind))}
          oktaOrigin={oktaOrigin}
          autoFocus={autoFocus}
        />

        <WorkingSet
          pinned={workingSet.pinned}
          recent={workingSet.recent}
          onOpen={handleOpenEntry}
          onUnpin={(entry) => workingSet.forget(entry.kind, entry.id)}
          onForget={(entry) => workingSet.forget(entry.kind, entry.id)}
        />

        <OrgSnapshotCard
          boxes={orgFigures.boxes}
          readAt={orgFigures.readAt}
          isRefreshing={orgFigures.isRefreshing}
          onRefresh={orgFigures.refresh}
          canRefresh={orgFigures.canRefresh}
          onOpenTab={onOpenTab}
          onOpenListView={onOpenListView}
        />

        <ReportsCard
          reports={reports}
          onOpenGroup={(id) => nav.navigateTo({ type: 'group', id })}
          groupChoices={groupChoices}
          groupChoicesStatus={groupChoicesStatus}
          onScanGroupMfa={onScanGroupMfa}
        />

        <GuideLinkRow onOpenGuide={() => void openGuide('welcome')} />
      </div>
    </div>
  );
};

export default HomeTab;
