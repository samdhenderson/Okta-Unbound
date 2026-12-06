/**
 * @module sidepanel/activity/digest/around
 * @description A person's groups and apps **around** a selected moment: for each, whether it
 * was held just before the moment, just after it, and today, and what the moment and the
 * changes read either side of it did to it. What an About picture's history lists are built
 * from. It is pure.
 *
 * @remarks
 * - The evidence rules are those of {@link module:sidepanel/activity/digest/rewind}: today's
 *   list is replayed backwards through the changes read, and withheld when today's list has
 *   not loaded, when the moment is older than the read reaches, or when the changes disagree
 *   with today's list.
 * - A moment is a stretch of time, and every fact about it is read off that one stretch, on
 *   every list: held before it, held after it, and changed inside it. A change counts as made
 *   *here* because of when it happened, never because of which lane or which pixel cluster the
 *   reader pressed.
 * - It also holds the **removal run**, the rule About's *Latest group removals* uses to select
 *   a leaver's offboarding however the plot clusters it.
 *
 * @see docs/activity.md
 */
import type { AccessChange, AccessNow, Named } from './rewind';

/** One group or app around a selected moment, against today. */
export interface AroundEntry {
  subject: Named;
  /** Held just before the moment's first change. */
  before: boolean;
  /** Held just after its last. */
  after: boolean;
  /** Held today. */
  today: boolean;
  /**
   * The change the moment made to it, net: set only when it was held before
   * and not after, or after and not before. It is then the newest change
   * inside the moment, which is the one that left it so.
   */
  here: AccessChange | null;
  /** Every change to it inside the moment, newest first; several when it changed and back. */
  inside: AccessChange[];
  /** The newest change read before the moment, if one was. */
  earlier: AccessChange | null;
  /** The oldest change read after the moment, if one was. */
  later: AccessChange | null;
}

/** A list around a moment, or why it is withheld. */
export type AroundList =
  | { known: true; entries: AroundEntry[] }
  | { known: false; reason: 'not-in-category' | 'not-loaded' | 'not-read' | 'disagrees' };

/**
 * Which lists' changes the read holds: a category read leaves the others out,
 * and a list rewound without its changes would state a moment it never saw.
 */
export interface AccessListsRead {
  groups: boolean;
  apps: boolean;
}

/** Both lists' changes were read. */
export const BOTH_LISTS_READ: AccessListsRead = { groups: true, apps: true };

/** A selected moment: a stretch of time, both ends inclusive. */
export interface AccessMoment {
  /** Its first change, epoch ms. */
  from: number;
  /** Its last change, epoch ms. */
  to: number;
}

/**
 * A bare instant in free time: nothing in it, so before and after agree.
 *
 * @param at - The playhead.
 */
export function instantAt(at: number): AccessMoment {
  return { from: at + 1, to: at };
}

/**
 * One list around a moment.
 *
 * @param today - Today's list, or `null` when not loaded.
 * @param changes - That list's changes, newest first.
 * @param moment - The moment.
 */
function aroundList(
  today: Named[] | null,
  changes: readonly AccessChange[],
  moment: AccessMoment,
): AroundList {
  if (!today) return { known: false, reason: 'not-loaded' };
  const names = new Map(today.map((subject) => [subject.id, subject]));
  const held = new Set(names.keys());
  // Undo one change, newest first; `false` when it contradicts what is held.
  const undo = (change: AccessChange): boolean => {
    if (!names.has(change.subject.id)) names.set(change.subject.id, change.subject);
    if (change.change === 'added') return held.delete(change.subject.id);
    if (held.has(change.subject.id)) return false;
    held.add(change.subject.id);
    return true;
  };
  for (const change of changes) {
    if (change.at <= moment.to) break;
    if (!undo(change)) return { known: false, reason: 'disagrees' };
  }
  const after = new Set(held);
  for (const change of changes) {
    if (change.at > moment.to) continue;
    if (change.at < moment.from) break;
    if (!undo(change)) return { known: false, reason: 'disagrees' };
  }
  const todayIds = new Set(today.map((subject) => subject.id));
  const entries = [...names.values()]
    .map((subject): AroundEntry => {
      const own = changes.filter((change) => change.subject.id === subject.id);
      // One predicate for every fact: the moment's stretch of time.
      const inside = own.filter((change) => change.at >= moment.from && change.at <= moment.to);
      const before = held.has(subject.id);
      const afterwards = after.has(subject.id);
      return {
        subject,
        before,
        after: afterwards,
        today: todayIds.has(subject.id),
        here: before !== afterwards ? (inside[0] ?? null) : null,
        inside,
        earlier: own.find((change) => change.at < moment.from) ?? null,
        later: [...own].reverse().find((change) => change.at > moment.to) ?? null,
      };
    })
    .filter((entry) => entry.before || entry.after || entry.today || entry.inside.length > 0)
    .sort((a, b) => a.subject.name.localeCompare(b.subject.name));
  return { known: true, entries };
}

/** Groups and apps around one moment. */
export interface AccessAround {
  groups: AroundList;
  apps: AroundList;
}

/**
 * Groups and apps around a moment.
 *
 * @param now - What the panel holds today.
 * @param changes - Every change read, newest first.
 * @param moment - The selected stop's stretch and events, or {@link instantAt}.
 * @param readFrom - The oldest moment from which every change was read.
 * @param read - Which lists' changes the read holds; a list whose changes a
 *   category left out is withheld as `not-in-category`.
 */
export function accessAround(
  now: AccessNow,
  changes: readonly AccessChange[],
  moment: AccessMoment,
  readFrom: number,
  read: AccessListsRead = BOTH_LISTS_READ,
): AccessAround {
  const around = aroundBoth(now, changes, moment, readFrom);
  const left: AroundList = { known: false, reason: 'not-in-category' };
  return { groups: read.groups ? around.groups : left, apps: read.apps ? around.apps : left };
}

/** Groups and apps around a moment, from changes of both lists. */
function aroundBoth(
  now: AccessNow,
  changes: readonly AccessChange[],
  moment: AccessMoment,
  readFrom: number,
): AccessAround {
  // "Just before" the moment must itself have been read.
  if (Math.min(moment.from - 1, moment.to) < readFrom) {
    const notRead: AroundList = { known: false, reason: 'not-read' };
    return {
      groups: now.groups ? notRead : { known: false, reason: 'not-loaded' },
      apps: now.apps ? notRead : { known: false, reason: 'not-loaded' },
    };
  }
  return {
    groups: aroundList(
      now.groups,
      changes.filter((change) => change.list === 'groups'),
      moment,
    ),
    apps: aroundList(
      now.apps,
      changes.filter((change) => change.list === 'apps'),
      moment,
    ),
  };
}

/** The longest quiet between two removals of one run, ms. */
export const REMOVAL_RUN_GAP_MS = 60 * 60_000;

/**
 * The newest run of group removals: the newest group removal read, and every
 * group removal before it with no quiet longer than {@link REMOVAL_RUN_GAP_MS}
 * between one removal and the next. An admin calls this the offboarding when a
 * workflow removes a leaver's groups one by one before deactivating them.
 *
 * A group added in the middle (a rule putting one back) does not end the run,
 * and is not part of it: the run holds removals only. Newest first; empty when
 * no group removal was read.
 *
 * @param changes - Every change read, newest first.
 */
export function latestRemovalRun(changes: readonly AccessChange[]): AccessChange[] {
  const removals = changes.filter(
    (change) => change.list === 'groups' && change.change === 'removed',
  );
  if (removals.length === 0) return [];
  const run = [removals[0]];
  for (const change of removals.slice(1)) {
    if (run[run.length - 1].at - change.at > REMOVAL_RUN_GAP_MS) break;
    run.push(change);
  }
  return run;
}

/**
 * Whether the read stops inside a run: its oldest removal is within
 * {@link REMOVAL_RUN_GAP_MS} of the oldest moment read, so a removal just before
 * that would belong to the run and was not read.
 *
 * @param run - {@link latestRemovalRun}'s answer.
 * @param readFrom - The oldest moment from which every change was read.
 */
export function runReachesReadStart(run: readonly AccessChange[], readFrom: number): boolean {
  return run.length > 0 && run[run.length - 1].at - readFrom <= REMOVAL_RUN_GAP_MS;
}
