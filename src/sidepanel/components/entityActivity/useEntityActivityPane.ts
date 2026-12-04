/**
 * @module sidepanel/components/entityActivity/useEntityActivityPane
 * @description Everything an entity rung needs for its Activity pane: the
 * range and category it reads, the read itself, and this session's recorded
 * request ids for Unbound attribution.
 *
 * A thin composition over {@link module:sidepanel/components/entityActivity/useEntityActivity},
 * so App, User and Group rungs wire their panes identically.
 */
import { useMemo, useState, useSyncExternalStore } from 'react';
import type { ActivityScope } from '../../activity/activityScope';
import type { ActivityRangePreset } from '../../activity/activityWindow';
import type { ActivityKind, ActivityViewpoint } from '../../activity/activitySentences';
import {
  getRecordedRequestIds,
  subscribeRecordedRequestIds,
} from '../../activity/recordedRequestIds';
import {
  useEntityActivity,
  type ReadActivity,
  type UseEntityActivityResult,
} from './useEntityActivity';

/** Options for {@link useEntityActivityPane}. */
export interface UseEntityActivityPaneOptions {
  scope: ActivityScope | null;
  viewpoint: ActivityViewpoint;
  readActivity: ReadActivity;
  /** The tab is visible, the pane is open, and a tab is connected. */
  ready: boolean;
  /** The range a fresh pane reads. Defaults to the whole 90 days. */
  initialPreset?: ActivityRangePreset;
  /** The Okta origin, for what this org's System Log filter accepts. */
  origin?: string | null;
}

/** What {@link useEntityActivityPane} exposes. */
export interface UseEntityActivityPaneResult extends UseEntityActivityResult {
  preset: ActivityRangePreset;
  setPreset: (preset: ActivityRangePreset) => void;
  /** The kind read; `null` for every kind. */
  category: ActivityKind | null;
  /** Choose a kind to read (a new read), or `null` for every kind. */
  setCategory: (category: ActivityKind | null) => void;
}

/**
 * Hold one entity's Activity pane.
 *
 * @param options - See {@link UseEntityActivityPaneOptions}.
 */
export function useEntityActivityPane({
  scope,
  viewpoint,
  readActivity,
  ready,
  initialPreset = '90d',
  origin = null,
}: UseEntityActivityPaneOptions): UseEntityActivityPaneResult {
  const [preset, setPreset] = useState<ActivityRangePreset>(initialPreset);
  const [category, setCategory] = useState<ActivityKind | null>(null);
  const range = useMemo(() => ({ kind: 'preset' as const, preset }), [preset]);
  const recordedRequestIds = useSyncExternalStore(
    subscribeRecordedRequestIds,
    getRecordedRequestIds,
  );
  const activity = useEntityActivity({
    scope,
    range,
    category,
    viewpoint,
    readActivity,
    ready,
    recordedRequestIds,
    origin,
  });
  return { ...activity, preset, setPreset, category, setCategory };
}
