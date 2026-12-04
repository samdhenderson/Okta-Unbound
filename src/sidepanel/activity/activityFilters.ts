/**
 * @module sidepanel/activity/activityFilters
 * @description The filters an Activity pane applies to the events it has read:
 * kind, actor group, failures only, and a brushed time window.
 *
 * Pure, and client-side only — none of these re-queries. A filter narrows what
 * was read; it never claims anything about what was not.
 */
import type { ActivityItem } from './activityItems';
import type { ActivityKind } from './activitySentences';
import { actorGroupOf, type ActorGroup } from './actorAttribution';

/** The filters in force. `null` means no filter on that axis. */
export interface ActivityFilterState {
  kind: ActivityKind | null;
  actor: ActorGroup | null;
  failedOnly: boolean;
  /**
   * A brushed window, epoch millis, inclusive. `day` marks one local day set
   * from the picture (*Only this day in the list*), so its chip names the day.
   */
  brush: { from: number; to: number; day?: boolean } | null;
}

/**
 * The brush for the local day holding a moment.
 *
 * @param at - Any moment in the day, epoch ms.
 */
export function dayBrush(at: number): NonNullable<ActivityFilterState['brush']> {
  const start = new Date(at);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { from: start.getTime(), to: end.getTime() - 1, day: true };
}

/** No filter at all. */
export const NO_FILTERS: ActivityFilterState = {
  kind: null,
  actor: null,
  failedOnly: false,
  brush: null,
};

/**
 * How many filters are in force — the filter toggle's count.
 *
 * @param filters - The filters.
 */
export function activeFilterCount(filters: ActivityFilterState): number {
  return (
    (filters.kind ? 1 : 0) +
    (filters.actor ? 1 : 0) +
    (filters.failedOnly ? 1 : 0) +
    (filters.brush ? 1 : 0)
  );
}

/**
 * The items every filter keeps.
 *
 * @param items - Items, newest first.
 * @param filters - The filters.
 */
export function applyFilters(
  items: readonly ActivityItem[],
  filters: ActivityFilterState,
): ActivityItem[] {
  return items.filter((item) => {
    if (filters.kind && item.kind !== filters.kind) return false;
    if (filters.actor && actorGroupOf(item.attribution.actorClass) !== filters.actor) return false;
    if (filters.failedOnly && item.outcome !== 'FAILURE') return false;
    if (filters.brush) {
      const at = Date.parse(item.published);
      if (!(at >= filters.brush.from && at <= filters.brush.to)) return false;
    }
    return true;
  });
}

/** Each actor group's pill label. */
export const ACTOR_GROUP_LABELS: Record<ActorGroup, string> = {
  people: 'People',
  automation: 'Automation',
  okta: 'Okta & rules',
};
