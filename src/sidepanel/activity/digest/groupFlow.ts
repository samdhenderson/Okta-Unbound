/**
 * @module sidepanel/activity/digest/groupFlow
 * @description Who came into a group and who left, by what moved them: a rule, a person, or an
 * import, automation or Okta itself. And who went in and out more than once.
 *
 * @remarks
 * - Only membership changes that landed are counted, and only as the events read state them.
 * - A count is the events read, never the group's size.
 * - "In and out" names a pattern in the log, never its cause.
 *
 * @see docs/activity.md
 */
import type { ActivityItem } from '../activityItems';
import type { ActorClass } from '../actorAttribution';
import { entityLabel } from './eventFacts';
import { didNotLand } from '../outcome';

/** What moved a person in or out. */
export type FlowCause = 'rule' | 'person' | 'automation';

/** One person moved in or out. */
export interface FlowChange {
  at: number;
  direction: 'added' | 'removed';
  cause: FlowCause;
  /** One rule, one actor, or one actor class: what a readout names. */
  causeKey: string;
  /** The person moved; `name` is `null` when the event did not name them (never their id). */
  person: { id: string; name: string | null };
  item: ActivityItem;
}

const PERSON_CLASSES: ReadonlySet<ActorClass> = new Set(['person', 'self', 'this-extension']);

const DIRECTION: Readonly<Record<string, FlowChange['direction']>> = {
  'group.user_membership.add': 'added',
  'group.user_membership.remove': 'removed',
};

/** What moved one change, and the key a readout names it by. */
export function causeOf(item: ActivityItem): { cause: FlowCause; causeKey: string } {
  const { actorClass, evidence, actor } = item.attribution;
  if (evidence.code === 'triggered-by-group-rule') {
    return { cause: 'rule', causeKey: `rule:${evidence.ruleId}` };
  }
  if (PERSON_CLASSES.has(actorClass)) {
    return { cause: 'person', causeKey: `actor:${actor.id ?? actorClass}` };
  }
  return { cause: 'automation', causeKey: `class:${actorClass}` };
}

/**
 * The membership changes that landed in one group, newest first.
 *
 * @param items - The group's Activity read, newest first.
 * @param groupId - The group.
 */
export function groupFlow(items: readonly ActivityItem[], groupId: string): FlowChange[] {
  const flow: FlowChange[] = [];
  for (const item of items) {
    const direction = DIRECTION[item.eventType];
    if (!direction || didNotLand(item.outcomeClass)) continue;
    const targets = item.event.target ?? [];
    if (!targets.some((target) => target.id === groupId)) continue;
    const user = targets.find((target) => target.type === 'User');
    if (!user?.id) continue;
    flow.push({
      at: Date.parse(item.published),
      direction,
      ...causeOf(item),
      person: { id: user.id, name: entityLabel(user) },
      item,
    });
  }
  return flow;
}

/** The fewest moves, in and out together, that make someone "in and out". */
export const IN_AND_OUT_MIN = 3;

/** One person moved in and out of the group more than once. */
export interface InAndOut {
  person: { id: string; name: string | null };
  added: number;
  removed: number;
  /** Their newest move. */
  last: FlowChange;
  /** What moved them, most moves first. */
  causeKeys: string[];
}

/**
 * Everyone added and removed at least once, {@link IN_AND_OUT_MIN} moves or
 * more in all, most moves first.
 *
 * @param flow - The group's flow, newest first.
 */
export function inAndOut(flow: readonly FlowChange[]): InAndOut[] {
  const byPerson = new Map<string, FlowChange[]>();
  for (const change of flow) {
    byPerson.set(change.person.id, [...(byPerson.get(change.person.id) ?? []), change]);
  }
  const found: InAndOut[] = [];
  for (const moves of byPerson.values()) {
    const added = moves.filter((move) => move.direction === 'added').length;
    const removed = moves.length - added;
    if (added === 0 || removed === 0 || moves.length < IN_AND_OUT_MIN) continue;
    const causes = new Map<string, number>();
    for (const move of moves) causes.set(move.causeKey, (causes.get(move.causeKey) ?? 0) + 1);
    found.push({
      person: moves[0].person,
      added,
      removed,
      last: moves[0],
      causeKeys: [...causes.entries()].sort((a, b) => b[1] - a[1]).map(([key]) => key),
    });
  }
  return found.sort((a, b) => b.added + b.removed - (a.added + a.removed) || b.last.at - a.last.at);
}

/** Adds and removals by one cause. */
export interface CauseTally {
  cause: FlowCause;
  causeKey: string;
  /** A change it made, to name the cause by. */
  example: FlowChange;
  added: number;
  removed: number;
}

/**
 * Tally a stretch of the flow by what moved it, most moves first.
 *
 * @param flow - The flow, newest first.
 * @param from - The stretch's start, epoch ms (inclusive).
 * @param to - Its end, epoch ms (exclusive).
 */
export function tallyByCause(flow: readonly FlowChange[], from: number, to: number): CauseTally[] {
  const tallies = new Map<string, CauseTally>();
  for (const change of flow) {
    if (change.at < from || change.at >= to) continue;
    const tally = tallies.get(change.causeKey) ?? {
      cause: change.cause,
      causeKey: change.causeKey,
      example: change,
      added: 0,
      removed: 0,
    };
    tally[change.direction] += 1;
    tallies.set(change.causeKey, tally);
  }
  return [...tallies.values()].sort((a, b) => b.added + b.removed - (a.added + a.removed));
}
