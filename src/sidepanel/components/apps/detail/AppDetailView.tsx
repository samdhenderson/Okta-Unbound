/**
 * @module sidepanel/components/apps/detail/AppDetailView
 * @description The app detail rung pushed onto the Apps tab's view stack: who
 * gets an app and on what basis (Access), which individual assignments a group
 * could hold instead (Profiles), and who changed it (Activity).
 *
 * Modelled on `groups/detail/GroupDetailView`: rendered as a **sibling** of the
 * hidden, still-mounted apps list, so the list's search, filters and selection
 * survive the round trip. The header describes the app — its facts come from
 * the same reads as the Access pane, which is why those reads are held by the
 * Apps tab ({@link module:sidepanel/components/apps/detail/useAppDetail}) and
 * handed in here rather than owned by this view. The body never repeats the
 * header.
 *
 * `activeTab` is page-local state, moved by a deep link's {@link AppArrival}
 * ({@link module:sidepanel/components/apps/detail/useAppArrival}), which can
 * also ask for the Profiles scan to start once its offer is up. The Activity read waits for its pane: it is
 * issued the first time Activity is open while the Apps tab is visible. So does
 * the Profiles preflight; its scan runs only when asked, and its state is held
 * here rather than in the pane, so a scan keeps going — and its result stays —
 * while the reader looks at another pane. The Access health check counting
 * individual assignments links into Profiles: that link is the way in.
 *
 * *Add N users to {group}* runs through this rung's one `VerbRunner`, on the
 * Apps tab's one Okta client.
 */
import React, { useCallback, useMemo } from 'react';
import { Tabs, type TabItem } from '../../shared';
import type { OktaAppListItem } from '../../../../shared/schemas/okta';
import type { VerbApi } from '../../../selection/verbs/types';
import VerbRunner from '../../selection/run/VerbRunner';
import { useWorkingSetEntry } from '../../../hooks/useWorkingSetEntry';
import { useRefreshSubject } from '../../../hooks/useRefreshSubject';
import { appDisplayLabel } from '../appFilters';
import AppActionBar from './AppActionBar';
import AppAccessPane from './AppAccessPane';
import AppUsePicture from '../../entityActivity/appUse/AppUsePicture';
import EntityActivityPane from '../../entityActivity/EntityActivityPane';
import { isAppDetailTab } from './appDetailTab';
import { useAppDetailPane, useArrivalScan, type AppArrival } from './useAppArrival';
import type { UseAppDetailResult } from './useAppDetail';
import { useEntityActivityPane } from '../../entityActivity/useEntityActivityPane';
import { useSnapshotRuleNames } from '../../entityActivity/ruleNames';
import ActivityPivotStack from '../../entityActivity/ActivityPivotStack';
import ProfilesPane from '../profiles/ProfilesPane';
import { useAssignmentProfiles } from '../profiles/useAssignmentProfiles';
import { useProfileAddRun } from '../profiles/useProfileAddRun';
import type { FitGroup } from '../profiles/profilesModel';

/** Tab strip for the body. Access is where an app opens. */
const APP_DETAIL_TABS: TabItem[] = [
  { key: 'access', label: 'Access' },
  { key: 'profiles', label: 'Profiles' },
  { key: 'activity', label: 'Activity' },
];

/** Props for {@link AppDetailView}. */
export interface AppDetailViewProps {
  /** The app being described. */
  app: OktaAppListItem;
  /** The rung's reads, held by the Apps tab — see {@link useAppDetail}. */
  detail: Pick<UseAppDetailResult, 'access' | 'people' | 'refresh'>;
  /** Connected Okta tab id; reads are idle while it is `null`. */
  targetTabId: number | null;
  /** Okta org origin, for the working-set entry. */
  oktaOrigin?: string | null;
  /** Whether the Apps tab is the visible one. Every read waits on it. */
  isActive?: boolean;
  /**
   * The Apps tab's one Okta client: the Activity page read, the Profiles scan,
   * and the add verb's context all go through it — never a second instance.
   */
  api: VerbApi;
  /**
   * The latest deep-link landing on this rung: its pane opens, and its scan
   * request is spent once. `null` when the rung was opened from a row.
   */
  arrival?: AppArrival | null;
}

/** Detail view for one app: Access (default), Profiles and Activity. */
const AppDetailView: React.FC<AppDetailViewProps> = ({
  app,
  detail,
  targetTabId,
  oktaOrigin,
  isActive = true,
  api,
  arrival = null,
}) => {
  const { activeTab, selectTab, scanOwed, spendScan } = useAppDetailPane(app.id, arrival);
  const label = appDisplayLabel(app);
  const connected = targetTabId !== null;

  useWorkingSetEntry({
    origin: oktaOrigin,
    kind: 'app',
    id: app.id,
    name: label,
    pane: APP_DETAIL_TABS.find((tab) => tab.key === activeTab)?.label,
    enabled: isActive,
  });

  const activityScope = useMemo(() => ({ by: 'app' as const, id: app.id }), [app.id]);
  const activity = useEntityActivityPane({
    scope: activityScope,
    viewpoint: 'app',
    readActivity: api.readActivity,
    ready: isActive && connected && activeTab === 'activity',
    origin: oktaOrigin ?? null,
  });
  const ruleNames = useSnapshotRuleNames(oktaOrigin ?? null);

  const { resolveGroupName, resolveGroupType } = detail.access;
  const profiles = useAssignmentProfiles({
    appId: app.id,
    api,
    ready: isActive && connected && activeTab === 'profiles',
    typeOf: resolveGroupType,
  });
  useArrivalScan({
    owed: scanOwed,
    ready: isActive && activeTab === 'profiles',
    connected,
    state: profiles.state,
    scan: profiles.scan,
    spend: spendScan,
  });
  const addRun = useProfileAddRun({ api, oktaOrigin, onWrote: profiles.markStale });
  const { start: startAdd } = addRun;
  const addUsers = useCallback(
    (fit: FitGroup) =>
      startAdd({
        app: { id: app.id, label },
        group: { id: fit.groupId, name: resolveGroupName(fit.groupId) ?? null },
        users: fit.users,
      }),
    [startAdd, app.id, label, resolveGroupName],
  );
  const openProfiles = useCallback(() => selectTab('profiles'), [selectTab]);

  const { refresh } = detail;
  const { state: activityState, reload: reloadActivity } = activity;
  const refreshRung = useCallback(() => {
    refresh();
    // A pane never opened owes nothing; re-reading it would spend a request unasked.
    if (activityState.kind !== 'idle') reloadActivity();
  }, [refresh, activityState.kind, reloadActivity]);

  // Named by the app, not deictically: the panel top describes the live Okta tab,
  // which may be on another entity.
  useRefreshSubject(label, refreshRung, isActive);

  return (
    <div className="space-y-(--sp-rung)" data-testid="app-detail-view">
      <AppActionBar appLabel={label} />

      <div>
        <Tabs
          tabs={APP_DETAIL_TABS}
          activeKey={activeTab}
          onChange={(key) => {
            if (isAppDetailTab(key)) selectTab(key);
          }}
          variant="underline"
          ariaLabel="App detail sections"
        />

        <div className="mt-(--sp-rung)">
          {activeTab === 'access' && (
            <div role="tabpanel" aria-label="Access">
              <AppAccessPane
                appLabel={label}
                state={detail.access.state}
                count={detail.people.state}
                knownTotal={detail.people.knownTotal}
                onCount={detail.people.run}
                onRetry={connected ? detail.access.reload : undefined}
                resolveGroupName={resolveGroupName}
                onOpenProfiles={openProfiles}
              />
            </div>
          )}

          {activeTab === 'profiles' && (
            <div role="tabpanel" aria-label="Profiles">
              <ProfilesPane
                appLabel={label}
                state={profiles.state}
                results={profiles.results}
                connected={connected}
                resolveGroupName={resolveGroupName}
                convert={{ oktaOrigin, appId: app.id, appName: app.name }}
                onScan={profiles.scan}
                onRescan={profiles.rescan}
                onRetryPrepare={profiles.retryPrepare}
                onAdd={addUsers}
                active={isActive}
              />
            </div>
          )}

          {activeTab === 'activity' && (
            <div role="tabpanel" aria-label="Activity">
              <ActivityPivotStack
                rootLabel={label}
                readActivity={api.readActivity}
                connected={connected}
                isActive={isActive}
                ruleNames={ruleNames}
              >
                {(onPivot) => (
                  <EntityActivityPane
                    subjectLabel={label}
                    state={activity.state}
                    connected={connected}
                    viewpoint="app"
                    preset={activity.preset}
                    onPresetChange={activity.setPreset}
                    category={activity.category}
                    onCategoryChange={activity.setCategory}
                    emptyTitle={(since) => `No changes to ${label} since ${since}`}
                    scopeNote="Assignment, status and settings changes. Sign-ins to the app are left out."
                    onReadMore={activity.readMore}
                    onRetry={activity.reload}
                    onPivot={onPivot}
                    ruleNames={ruleNames}
                    picture={
                      <AppUsePicture
                        appId={app.id}
                        appLabel={label}
                        state={activity.state}
                        readLogQueries={connected ? api.readLogQueries : undefined}
                        listAppAssignees={connected ? api.listAppAssignees : undefined}
                        knownTotal={detail.people.knownTotal}
                      />
                    }
                  />
                )}
              </ActivityPivotStack>
            </div>
          )}
        </div>
      </div>

      <VerbRunner run={addRun.run} basket={addRun.basket} />
    </div>
  );
};

export default AppDetailView;
