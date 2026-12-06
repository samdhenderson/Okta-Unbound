/**
 * @module sidepanel/activity/digest/reach
 * @description What a person's own actions reached: every person, group, app and other object
 * their changes named as a target, folded across the read.
 *
 * @remarks
 * - Only what the events name is counted, never what a group grants or who is in it.
 * - Members and the apps a group grants are today's state. The surface states them beside
 *   these facts, labelled as today's.
 *
 * @see docs/activity.md
 */
import type { EntityType } from '../../contexts/NavigationContext';
import type { ActivityItem } from '../activityItems';
import { entityLabel } from './eventFacts';

/** The lane a change is drawn on: the most specific thing it changed. */
export type ReachLane = 'people' | 'groups' | 'apps' | 'other';

/** One object the person's changes named. */
export interface Touched {
  id: string;
  /** The name the newest event gave it; `null` when no event named it (never its id). */
  name: string | null;
  /** Okta's target type: `User`, `UserGroup`, `AppInstance`, `PolicyRule`, … */
  type: string;
  /**
   * The page it opens on, where the events say what it is: a person, group or
   * app by its target type; a group rule when a `group.rule.*` event names it;
   * a policy when a `policy.*` event names it as `PolicyEntity`. `null` when
   * the events do not say (a policy rule has no page of its own).
   */
  opens: EntityType | null;
  lane: ReachLane;
  /** Changes that landed. */
  changes: number;
  /** Changes Okta did not complete. */
  failed: number;
  /** The newest change, epoch ms. */
  lastAt: number;
}

/** Everything one person's actions reached, by lane, most changed first. */
export interface Reach {
  people: Touched[];
  groups: Touched[];
  apps: Touched[];
  other: Touched[];
}

const LANE_OF_TYPE: Record<string, ReachLane> = {
  User: 'people',
  UserGroup: 'groups',
  AppInstance: 'apps',
};

const laneOfType = (type: string | null | undefined): ReachLane =>
  (type && LANE_OF_TYPE[type]) || 'other';

const OPENS_OF_LANE: Record<Exclude<ReachLane, 'other'>, EntityType> = {
  people: 'user',
  groups: 'group',
  apps: 'app',
};

/**
 * The page a target opens on, read from its type and the event naming it.
 *
 * @param type - The target's type.
 * @param eventType - The event naming it.
 */
function opensOf(type: string | null | undefined, eventType: string): EntityType | null {
  const lane = laneOfType(type);
  if (lane !== 'other') return OPENS_OF_LANE[lane];
  if (eventType.startsWith('group.rule.')) return 'rule';
  if (eventType.startsWith('policy.') && type === 'PolicyEntity') return 'policy';
  return null;
}

/**
 * The lane an item is drawn on: an app if it names one, else a group, else a
 * person other than the actor, else anything else it names.
 *
 * @param item - One of the person's actions.
 * @param actorId - The person, left out of their own reach.
 */
export function reachLane(item: ActivityItem, actorId: string): ReachLane {
  const types = new Set(
    (item.event.target ?? [])
      .filter((target) => target.id !== actorId)
      .map((target) => laneOfType(target.type)),
  );
  for (const lane of ['apps', 'groups', 'people'] as const) if (types.has(lane)) return lane;
  return 'other';
}

/**
 * Fold a person's actions into what they reached.
 *
 * @param items - Their actions, newest first.
 * @param actorId - The person; a change to themself is not reach.
 */
export function toReach(items: readonly ActivityItem[], actorId: string): Reach {
  const byId = new Map<string, Touched>();
  for (const item of items) {
    const at = Date.parse(item.published);
    for (const target of item.event.target ?? []) {
      if (!target.id || target.id === actorId) continue;
      const touched =
        byId.get(target.id) ??
        ({
          id: target.id,
          name: entityLabel(target),
          type: target.type ?? 'unknown',
          opens: opensOf(target.type, item.eventType),
          lane: laneOfType(target.type),
          changes: 0,
          failed: 0,
          lastAt: at,
        } satisfies Touched);
      if (item.outcome === 'FAILURE' || item.outcome === 'DENY') touched.failed += 1;
      else touched.changes += 1;
      byId.set(target.id, touched);
    }
  }
  const all = [...byId.values()].sort((a, b) => b.changes - a.changes || b.lastAt - a.lastAt);
  const lane = (key: ReachLane) => all.filter((touched) => touched.lane === key);
  return {
    people: lane('people'),
    groups: lane('groups'),
    apps: lane('apps'),
    other: lane('other'),
  };
}
