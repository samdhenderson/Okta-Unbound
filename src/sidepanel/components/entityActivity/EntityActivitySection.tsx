/**
 * @module sidepanel/components/entityActivity/EntityActivitySection
 * @description One entity's Activity tab, wired: its System Log read, the pivot stack
 * investigations open over it, and rule names from the org snapshot. The User, Group and
 * App rungs mount this with their own scope and copy. Everything below it is shared.
 *
 * @remarks
 * - Reads go through `useOktaApi`, which is the scheduler path, or through the rung's own client
 *   (`client`) where one tab holds a single client for the activity bar's one cancel.
 * - The opening read waits for the pane's last-used filters, so a restored kind or range is
 *   read once, not twice.
 * - `reloadSignal` re-reads a pane that has already been read when it changes (the rung's Refresh).
 * - Events stay in this component's memory and are discarded when it unmounts.
 *
 * @see docs/activity.md
 */
import React, { useEffect, useRef, useState } from 'react';
import EntityActivityPane from './EntityActivityPane';
import ActivityPivotStack from './ActivityPivotStack';
import { useEntityActivityPane } from './useEntityActivityPane';
import type { EntityActivityState, ReadLogQueries } from './useEntityActivity';
import { useSnapshotRuleNames } from './ruleNames';
import { useOktaApi } from '../../hooks/useOktaApi';
import { useReloadAfterSignIn } from '../../hooks/useReloadAfterSignIn';
import type { ActivityScope } from '../../activity/activityScope';
import type { ActivityViewpoint } from '../../activity/activitySentences';
import type { ActivityRangePreset } from '../../activity/activityWindow';
import type { ViewSurface } from '../../activity/savedViewStore';
import type { VerbApi } from '../../selection/verbs/types';

/** Props for {@link EntityActivitySection}. */
export interface EntityActivitySectionProps {
  scope: ActivityScope;
  viewpoint: ActivityViewpoint;
  /** The entity's display label. */
  subjectLabel: string;
  targetTabId?: number | null;
  oktaOrigin?: string | null;
  /** The tab is visible and this pane is on screen. */
  isActive: boolean;
  /** Where the pane lives, for its last-used filters and saved views. */
  surface: ViewSurface;
  emptyTitle: (since: string) => string;
  /** What the view leaves out, stated beside the count. */
  note?: string;
  /** The rung's own client; without it the section mounts one. */
  client?: Pick<VerbApi, 'readActivity' | 'readLogQueries'>;
  /** A change re-reads the pane, unless it has not been read yet. */
  reloadSignal?: number;
  leading?: React.ReactNode;
  initialPreset?: ActivityRangePreset;
  /** The scope is an actor: chips leave the actor out. */
  hideActor?: boolean;
  /** The view's picture, drawn above the list from the read it shares. */
  picture?: (read: {
    state: EntityActivityState;
    readLogQueries: ReadLogQueries;
    ruleNames: ReadonlyMap<string, string>;
    /** Reads a group's apps; absent when no Okta tab is connected. */
    listGroupApps?: ReturnType<typeof useOktaApi>['listGroupApps'];
  }) => React.ReactNode;
}

/** The section. */
const EntityActivitySection: React.FC<EntityActivitySectionProps> = ({
  scope,
  viewpoint,
  subjectLabel,
  targetTabId,
  oktaOrigin,
  isActive,
  surface,
  emptyTitle,
  note,
  client,
  reloadSignal = 0,
  leading,
  initialPreset,
  hideActor = false,
  picture,
}) => {
  const own = useOktaApi({ targetTabId: targetTabId ?? null });
  const { listGroupApps } = own;
  const { readActivity, readLogQueries } = client ?? own;
  const connected = targetTabId != null;
  const [filtersReady, setFiltersReady] = useState(false);
  const activity = useEntityActivityPane({
    scope,
    viewpoint,
    readActivity,
    ready: isActive && connected && filtersReady,
    initialPreset,
    origin: oktaOrigin ?? null,
  });
  const ruleNames = useSnapshotRuleNames(oktaOrigin ?? null);
  const { reload, state } = activity;
  // A read that failed because the session ended reads again once it is back.
  useReloadAfterSignIn(state.kind === 'failed' ? state.failure : null, reload, isActive);
  const seenSignal = useRef(reloadSignal);
  const readOnce = state.kind !== 'idle';
  useEffect(() => {
    if (seenSignal.current === reloadSignal) return;
    seenSignal.current = reloadSignal;
    // A pane never opened owes nothing; re-reading it would spend a request unasked.
    if (readOnce) reload();
  }, [reloadSignal, readOnce, reload]);

  return (
    <ActivityPivotStack
      rootLabel={subjectLabel}
      readActivity={readActivity}
      connected={connected}
      isActive={isActive}
      ruleNames={ruleNames}
      range={{ kind: 'preset', preset: activity.preset }}
      oktaOrigin={oktaOrigin ?? null}
    >
      {(onPivot) => (
        <EntityActivityPane
          subjectLabel={subjectLabel}
          state={activity.state}
          connected={connected}
          viewpoint={viewpoint}
          hideActor={hideActor}
          preset={activity.preset}
          onPresetChange={activity.setPreset}
          onCategoryChange={activity.setCategory}
          emptyTitle={emptyTitle}
          note={note}
          surface={surface}
          oktaOrigin={oktaOrigin ?? null}
          isActive={isActive}
          onFiltersReady={setFiltersReady}
          leading={leading}
          onReadMore={activity.readMore}
          onRetry={activity.reload}
          onPivot={onPivot}
          currentPivot={
            scope.by === 'actor' || scope.by === 'user-doneby'
              ? { by: 'actor', id: scope.id }
              : undefined
          }
          ruleNames={ruleNames}
          picture={picture?.({
            state: activity.state,
            readLogQueries,
            ruleNames,
            listGroupApps: connected ? listGroupApps : undefined,
          })}
        />
      )}
    </ActivityPivotStack>
  );
};

export default EntityActivitySection;
