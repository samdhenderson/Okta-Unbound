/**
 * @module sidepanel/activity/digest/sessionJoin
 * @description Groups the events that belong to one sign-in. Events that share a root
 * session, a session or a request id are joined, and so is anything joined to them.
 *
 * @remarks
 * - Pure. Joining is transitive (union-find), so a session whose external id changed
 *   mid-way still reads as one.
 * - A failed sign-in carries no session ids, so it joins only through its request.
 * - An event with no key at all is a group of its own.
 *
 * @see docs/activity.md
 */
import type { SystemLogEvent } from '../../../shared/schemas/okta';
import { joinKeys } from './eventFacts';

/** A union-find over indexes. */
function makeSets(size: number) {
  const parent = Array.from({ length: size }, (_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    while (parent[index] !== root) {
      const next = parent[index];
      parent[index] = root;
      index = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[Math.max(rootA, rootB)] = Math.min(rootA, rootB);
  };
  return { find, union };
}

/**
 * Join events into sign-ins.
 *
 * @param events - Events, newest first.
 * @returns Groups, each newest first, ordered by their newest event.
 */
export function joinSessions(events: readonly SystemLogEvent[]): SystemLogEvent[][] {
  const sets = makeSets(events.length);
  const firstWith = new Map<string, number>();
  events.forEach((event, index) => {
    const keys = joinKeys(event);
    for (const [kind, value] of Object.entries(keys)) {
      if (!value) continue;
      const key = `${kind}:${value}`;
      const seen = firstWith.get(key);
      if (seen === undefined) firstWith.set(key, index);
      else sets.union(seen, index);
    }
  });
  const groups = new Map<number, SystemLogEvent[]>();
  events.forEach((event, index) => {
    const root = sets.find(index);
    const group = groups.get(root);
    if (group) group.push(event);
    else groups.set(root, [event]);
  });
  // Roots are the lowest index in each group, and events arrive newest first,
  // so map order is already newest-first by each group's newest event.
  return [...groups.values()];
}
