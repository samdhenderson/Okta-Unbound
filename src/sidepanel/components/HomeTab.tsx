/**
 * @module sidepanel/components/HomeTab
 * @description The side panel's first tab: a search, and what the panel can do in the reader's
 * Okta org, by kind.
 *
 * @remarks
 * - Top to bottom: the **search**, the jump bar over the org while Home is live
 *   ({@link module:sidepanel/hooks/useHomeSearch}), first because it takes focus when Home
 *   opens; the **guide invitation**, on first run only, until it is answered; the **spine**,
 *   the kinds down the left edge with the chosen kind's task rows in the body
 *   ({@link module:sidepanel/components/home/spine/taskRegistry},
 *   {@link module:sidepanel/hooks/useHomeTasks}), whose foot offers the Okta tab's user or
 *   group as Home's subject ({@link module:sidepanel/hooks/useHomeSubject}); the **contract
 *   line**, one sentence saying what every row does; **Pinned**, the reader's pins when there
 *   are any ({@link module:sidepanel/hooks/useHomePinned}); and the help row, the user guide
 *   and the feedback form.
 * - Nothing on Home reads Okta until the reader asks: the subject's member count is read when
 *   a group is pulled in, and a chooser searches as the reader types. Every read is gated on
 *   `isActive`.
 * - With no Okta tab, or with the Okta session signed out or the tab not answering, the search
 *   is not drawn, the rows are plain text and the chip is not offered: nothing on Home
 *   promises what cannot run. The panel top states the connection once, for every section.
 * - Home has no `PageHeader` (one could only say "Home"). It carries a visually hidden `<h1>`,
 *   as every header rung does, and publishes a section-only address while active.
 *
 * @see docs/home-feature-list.md
 */
import React, { useCallback, useId, useRef } from 'react';
import JumpBar from './home/JumpBar';
import PinnedCard from './home/pinned/PinnedCard';
import GuideLinkRow from './home/GuideLinkRow';
import GuideInvite from './home/GuideInvite';
import TaskSpine from './home/spine/TaskSpine';
import SubjectFoot from './home/spine/SubjectFoot';
import KindChooser from './home/spine/KindChooser';
import ContractLine from './home/spine/ContractLine';
import type { Picked } from './home/spine/taskRegistry';
import type { FirstRun } from '../hooks/useFirstRun';
import { useHomePinned } from '../hooks/useHomePinned';
import { useHomeSubject } from '../hooks/useHomeSubject';
import { useHomeTasks } from '../hooks/useHomeTasks';
import { useSessionExpiry } from '../hooks/useSessionExpiry';
import type { TabEntity } from '../hooks/useHoleCandidates';
import type { ConnectionStatus } from '../hooks/useOktaTabContext';
import { useOktaApi } from '../hooks/useOktaApi';
import { useWorkingSet } from '../hooks/useWorkingSet';
import { useSnapshotTopUp } from '../hooks/useSnapshotTopUp';
import type { JumpResult } from '../hooks/useJumpResolver';
import { useHomeSearch } from '../hooks/useHomeSearch';
import { useEntitySearchSources } from '../hooks/useEntitySearchSources';
import { useEntityNavigation } from '../contexts/NavigationContext';
import { usePublishAddress, type PanelAddress } from '../contexts/PanelAddressContext';
import { useOrgEntityIndex } from '../contexts/OrgEntityIndexContext';
import { navigationTarget } from './home/jumpDestinations';
import type { WorkingSetRef } from '../../shared/storage/workingSetStore';

/** Props for {@link HomeTab}. */
export interface HomeTabProps {
  /**
   * Whether this tab is the one on screen. Every tab stays mounted, so this gates
   * every read, the search and the snapshot top-up: a hidden tab issues no Okta
   * traffic.
   */
  isActive: boolean;
  /** Browser tab hosting the Okta session; every request is routed to it. */
  targetTabId: number | null;
  /** Okta org origin, for deep links and for scoping the org snapshot. */
  oktaOrigin?: string | null;
  /**
   * The entity the live Okta tab is on, as the shell detected it. A user or group
   * is offered as Home's subject; nothing is read for it until the reader uses it.
   */
  tabEntity?: TabEntity | null;
  /** The guide invitation's state and its answers. The shell holds it because ⌘K replays it. */
  firstRun: Pick<FirstRun, 'invite' | 'openGuide' | 'dismissInvite' | 'browseGuide'>;
  /**
   * Whether the Okta tab answered the panel's probe. `error` (the tab is there but
   * not answering) makes the rows plain text, as a signed-out session does.
   * Defaults to `connected`.
   */
  connection?: ConnectionStatus;
}

/**
 * The kinds Home's jump bar fans out over: two, not the five the launchpad
 * searches, because every kind added here is another endpoint queried per settle.
 * Module-level because {@link module:sidepanel/hooks/useEntitySearchSources}
 * memoizes on this reference; an inline literal would re-issue the fan-out every
 * render.
 */
const HOME_JUMP_KINDS = ['group', 'user'] as const;

/**
 * The kinds a chooser and an Ask slot search: one kind per search, only once the
 * reader types. Module-level for the same reason.
 */
const PICK_KINDS = ['user', 'group', 'app', 'rule', 'policy'] as const;

/** Home's address: the section alone. Home has no view stack, so no trail and no entity. */
const HOME_ADDRESS: PanelAddress = {
  tabId: 'home',
  section: 'Home',
  trail: [],
  blurb: 'Search the org, or choose a task by kind',
};

/** The org's host, for the subject panel's kind line. */
function hostOf(origin: string | null | undefined): string | null {
  if (!origin) return null;
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

const HomeTab: React.FC<HomeTabProps> = ({
  isActive,
  targetTabId,
  oktaOrigin,
  tabEntity,
  firstRun,
  connection = 'connected',
}) => {
  const api = useOktaApi({ targetTabId, oktaOrigin });
  const nav = useEntityNavigation();
  usePublishAddress(HOME_ADDRESS, isActive);

  // The shell's one mount, read here rather than opened here: the provider gates the
  // sync on Home being on screen, so `isActive` still decides whether this tab drives
  // org traffic.
  const index = useOrgEntityIndex();
  const workingSet = useWorkingSet(oktaOrigin);
  const connected = targetTabId !== null;
  useSnapshotTopUp({ index, enabled: isActive, connected });

  // A signed-out session or a tab that does not answer cannot honour a row either.
  const expired = useSessionExpiry(targetTabId);
  const live = connected && !expired && connection !== 'error';

  const { searchers, fetchers } = useEntitySearchSources({
    api,
    index,
    kinds: HOME_JUMP_KINDS,
    oktaOrigin,
  });
  // Where focus goes when what held it has gone: the selected kind.
  const spineRef = useRef<HTMLDivElement>(null);
  const focusKind = useCallback(
    () =>
      spineRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus(),
    [],
  );
  const search = useHomeSearch({
    index,
    searchers,
    fetchers,
    isActive,
    live,
    connected,
    connection,
    focusKind,
  });
  const { searchers: pickSearchers } = useEntitySearchSources({
    api,
    index,
    kinds: PICK_KINDS,
    oktaOrigin,
  });

  const home = useHomeSubject({ api, oktaOrigin, targetTabId, tabEntity, isActive });

  const pinned = useHomePinned({ workingSet });
  const tasks = useHomeTasks({ nav, home });

  const handleSelect = (result: JumpResult) => {
    nav.navigateTo({ type: navigationTarget(result.kind), id: result.id });
  };
  const handleOpenEntry = (entry: WorkingSetRef) => {
    nav.navigateTo({ type: entry.kind, id: entry.id });
  };

  const contractId = `${useId()}-contract`;

  // What a chooser offers before the reader types: the Okta tab's entity, then pins.
  const tabKind = tabEntity?.kind;
  const chooserTab: Picked | null =
    live && tabEntity && tabKind && tabKind !== 'unknown'
      ? { kind: tabKind, id: tabEntity.id, name: tabEntity.label }
      : null;
  const pins: Picked[] = workingSet.pinned.map(({ kind, id, name }) => ({ kind, id, name }));
  const chooserId = `${contractId}-chooser`;
  const { chooser } = tasks;
  let chooserNode: React.ReactNode = null;
  if (chooser && live) {
    chooserNode = (
      <KindChooser
        // A new pick is a new chooser: its search starts empty and takes focus.
        key={`${chooser.rowId}:${chooser.step}`}
        id={chooserId}
        kind={chooser.kind}
        title={chooser.title}
        note={chooser.note}
        search={pickSearchers[chooser.kind]}
        searchEnabled={isActive}
        tabEntity={chooserTab}
        pins={pins}
        exclude={chooser.exclude}
        returnFocusTo={tasks.chooserRowRef}
        onPick={tasks.pick}
        onClose={tasks.closeChooser}
      />
    );
  }

  return (
    <div className="tab-content active">
      <div className="w-full max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        <h1 className="sr-only">Home</h1>
        {search.shown && (
          <div {...search.focusProps}>
            <JumpBar
              jump={search.jump}
              onSelect={handleSelect}
              canReach={(kind) => nav.canNavigateTo(navigationTarget(kind))}
              oktaOrigin={oktaOrigin}
              autoFocus={search.autoFocus}
            />
          </div>
        )}

        {firstRun.invite === 'open' && (
          <GuideInvite onOpenGuide={firstRun.openGuide} onDismiss={firstRun.dismissInvite} />
        )}

        <div ref={spineRef} className="space-y-3">
          <TaskSpine
            kind={tasks.kind}
            onKindChange={tasks.setKind}
            view={tasks.view}
            subjectName={home.subject?.name ?? null}
            plain={!live}
            onPress={tasks.press}
            openRowId={live ? (chooser?.rowId ?? null) : null}
            chooser={chooserNode}
            chooserId={chooserId}
            rowRef={tasks.rowRef}
            describedBy={contractId}
            foot={
              live ? (
                <SubjectFoot
                  home={{ ...home, use: tasks.use }}
                  host={hostOf(oktaOrigin)}
                  onOpenPage={() => {
                    if (home.subject)
                      nav.navigateTo({ type: home.subject.kind, id: home.subject.id });
                  }}
                  onChipGone={focusKind}
                />
              ) : undefined
            }
          />
          <ContractLine
            id={contractId}
            state={live ? 'live' : connected ? 'unreachable' : 'no-tab'}
          />
        </div>

        <PinnedCard
          pinned={pinned}
          canOpen={(kind) => nav.canNavigateTo(kind)}
          onOpen={handleOpenEntry}
        />

        <GuideLinkRow onOpenGuide={firstRun.browseGuide} />
      </div>
    </div>
  );
};

export default HomeTab;
