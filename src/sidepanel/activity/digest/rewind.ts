/**
 * @module sidepanel/activity/digest/rewind
 * @description Access rewind: a person's groups and apps at any moment in the window, from
 * what the panel already holds today (their groups, their apps) replayed backwards through the
 * membership and assignment changes read.
 *
 * @remarks
 * - A list is stated only when today's list is loaded (groups from the Groups pane, apps from
 *   a finished Apps walk).
 * - A list is stated only when every change between the moment and now was read, so the
 *   moment is not older than the oldest event of an unfinished read.
 * - A list is stated only when the changes agree with today's list. An add for something
 *   already absent, or a remove for something already present, means the cache and the log
 *   disagree, and nothing is stated.
 * - Apps rewind only through app assignment changes read. A group change carries that group's
 *   apps today (Okta's named grants), labelled as today's.
 *
 * @see docs/activity.md
 */
import type { ActivityItem } from '../activityItems';
import { entityLabel } from './eventFacts';

/** Something with an id and a name. */
export interface Named {
  id: string;
  name: string;
}

/** What the panel holds about the person today. `null`: not loaded. */
export interface AccessNow {
  groups: Named[] | null;
  apps: Named[] | null;
  /** Group id → the apps Okta names that group as granting, today. */
  grantsByGroup: Readonly<Record<string, readonly Named[]>>;
}

/** One membership or assignment change that landed. */
export interface AccessChange {
  at: number;
  list: 'groups' | 'apps';
  change: 'added' | 'removed';
  subject: Named;
  item: ActivityItem;
}

const CHANGE_TYPES: Readonly<
  Record<string, { list: AccessChange['list']; change: AccessChange['change']; target: string }>
> = {
  'group.user_membership.add': { list: 'groups', change: 'added', target: 'UserGroup' },
  'group.user_membership.remove': { list: 'groups', change: 'removed', target: 'UserGroup' },
  'application.user_membership.add': { list: 'apps', change: 'added', target: 'AppInstance' },
  'application.user_membership.remove': { list: 'apps', change: 'removed', target: 'AppInstance' },
};

/**
 * The membership and assignment changes that landed, newest first.
 *
 * @param items - The About read, newest first.
 */
export function accessChanges(items: readonly ActivityItem[]): AccessChange[] {
  const changes: AccessChange[] = [];
  for (const item of items) {
    const type = CHANGE_TYPES[item.eventType];
    if (!type || item.outcomeClass === 'refused') continue;
    const target = item.event.target?.find((entity) => entity.type === type.target);
    const at = Date.parse(item.published);
    if (!target?.id || !Number.isFinite(at)) continue;
    changes.push({
      at,
      list: type.list,
      change: type.change,
      subject: { id: target.id, name: entityLabel(target) ?? target.id },
      item,
    });
  }
  return changes;
}

/** One group or app at a moment, against today. */
export interface RewoundEntry {
  subject: Named;
  /** Held at the moment. */
  then: boolean;
  /** Held today. */
  now: boolean;
}

/** A list at a moment, or why it is withheld. */
export type RewoundList =
  | { known: true; entries: RewoundEntry[] }
  | { known: false; reason: 'not-loaded' | 'not-read' | 'disagrees' };

/**
 * One list at a moment.
 *
 * @param today - Today's list, or `null` when not loaded.
 * @param changes - That list's changes, newest first.
 * @param at - The moment.
 */
function rewindList(
  today: Named[] | null,
  changes: readonly AccessChange[],
  at: number,
): RewoundList {
  if (!today) return { known: false, reason: 'not-loaded' };
  const names = new Map(today.map((subject) => [subject.id, subject]));
  const held = new Set(names.keys());
  for (const change of changes) {
    if (change.at <= at) break;
    if (!names.has(change.subject.id)) names.set(change.subject.id, change.subject);
    if (change.change === 'added') {
      if (!held.delete(change.subject.id)) return { known: false, reason: 'disagrees' };
    } else {
      if (held.has(change.subject.id)) return { known: false, reason: 'disagrees' };
      held.add(change.subject.id);
    }
  }
  const nowIds = new Set(today.map((subject) => subject.id));
  const entries = [...names.values()]
    .map((subject) => ({ subject, then: held.has(subject.id), now: nowIds.has(subject.id) }))
    .filter((entry) => entry.then || entry.now)
    .sort((a, b) => a.subject.name.localeCompare(b.subject.name));
  return { known: true, entries };
}

/** Groups and apps at one moment. */
export interface AccessAt {
  groups: RewoundList;
  apps: RewoundList;
}

/**
 * Groups and apps at a moment.
 *
 * @param now - What the panel holds today.
 * @param changes - Every change read, newest first.
 * @param at - The moment, epoch ms.
 * @param readFrom - The oldest moment from which every change was read (epoch
 *   ms): the window's start once the read is complete, else its oldest event.
 */
export function accessAt(
  now: AccessNow,
  changes: readonly AccessChange[],
  at: number,
  readFrom: number,
): AccessAt {
  if (at < readFrom) {
    const notRead: RewoundList = { known: false, reason: 'not-read' };
    return {
      groups: now.groups ? notRead : { known: false, reason: 'not-loaded' },
      apps: now.apps ? notRead : { known: false, reason: 'not-loaded' },
    };
  }
  return {
    groups: rewindList(
      now.groups,
      changes.filter((change) => change.list === 'groups'),
      at,
    ),
    apps: rewindList(
      now.apps,
      changes.filter((change) => change.list === 'apps'),
      at,
    ),
  };
}
