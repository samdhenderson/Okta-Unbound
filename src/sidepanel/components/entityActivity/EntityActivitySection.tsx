/**
 * @module sidepanel/components/entityActivity/EntityActivitySection
 * @description One entity's Activity tab, wired: its System Log read, the pivot stack
 * investigations open over it, and rule names from the org snapshot. The User, Group and
 * App rungs mount this with their own scope and copy. Everything below it is shared.
 *
 * @remarks
 * - Reads go through `useOktaApi`, which is the scheduler path.
 * - Events stay in this component's memory and are discarded when it unmounts.
 *
 * @see docs/activity.md
 */
import React from 'react';
import EntityActivityPane from './EntityActivityPane';
import ActivityPivotStack from './ActivityPivotStack';
import { useEntityActivityPane } from './useEntityActivityPane';
import type { EntityActivityState, ReadLogQueries } from './useEntityActivity';
import { useSnapshotRuleNames } from './ruleNames';
import { useOktaApi } from '../../hooks/useOktaApi';
import type { ActivityScope } from '../../activity/activityScope';
import type { ActivityViewpoint } from '../../activity/activitySentences';
import type { ActivityRangePreset } from '../../activity/activityWindow';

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
  emptyTitle: (since: string) => string;
  scopeNote?: string;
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
  emptyTitle,
  scopeNote,
  leading,
  initialPreset,
  hideActor = false,
  picture,
}) => {
  const { readActivity, readLogQueries, listGroupApps } = useOktaApi({
    targetTabId: targetTabId ?? null,
  });
  const connected = targetTabId != null;
  const activity = useEntityActivityPane({
    scope,
    viewpoint,
    readActivity,
    ready: isActive && connected,
    initialPreset,
    origin: oktaOrigin ?? null,
  });
  const ruleNames = useSnapshotRuleNames(oktaOrigin ?? null);

  return (
    <ActivityPivotStack
      rootLabel={subjectLabel}
      readActivity={readActivity}
      connected={connected}
      isActive={isActive}
      ruleNames={ruleNames}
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
          category={activity.category}
          onCategoryChange={activity.setCategory}
          emptyTitle={emptyTitle}
          scopeNote={scopeNote}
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
