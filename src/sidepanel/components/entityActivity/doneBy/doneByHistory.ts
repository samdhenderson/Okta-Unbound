/**
 * @module sidepanel/components/entityActivity/doneBy/doneByHistory
 * @description The Done-by picture's history lists, as facts: the people,
 * groups, apps, and rules, policies and settings a person's actions named, one
 * row each, with how many of those actions landed, how many Okta did not
 * complete, and the latest.
 *
 * @remarks
 * - Rows the selected stop names lead each list, under a pill that is always offered.
 * - People, groups and apps tick into the selection; rules, policies and settings do not.
 *
 * @see docs/activity.md
 */
import type { EntityType } from '../../../contexts/NavigationContext';
import type { ActivityItem } from '../../../activity/activityItems';
import type { Reach, ReachLane, Touched } from '../../../activity/digest/reach';
import { instrumentWhen as when } from '../../../activity/instrument';
import { counted, type HistoryPill, type HistoryRowFacts } from '../history';

/** One Done-by list. */
export interface DoneByList {
  lane: ReachLane;
  heading: string;
  /** What its rows open and tick as; the rules list's rows each say what they open. */
  type: EntityType;
  noun: readonly [string, string];
  /** People, groups and apps tick into the selection; rules, policies and settings do not. */
  selectable: boolean;
  rows: HistoryRowFacts[];
  summary: string;
}

/** The lists, in the picture's lane order. */
const LISTS: ReadonlyArray<Omit<DoneByList, 'rows' | 'summary'>> = [
  { lane: 'people', heading: 'People', type: 'user', noun: ['person', 'people'], selectable: true },
  { lane: 'groups', heading: 'Groups', type: 'group', noun: ['group', 'groups'], selectable: true },
  { lane: 'apps', heading: 'Apps', type: 'app', noun: ['app', 'apps'], selectable: true },
  {
    lane: 'other',
    heading: 'Rules, policies and settings',
    // Each row carries its own `type`; this only names the list's kind.
    type: 'rule',
    noun: ['rule, policy or setting', 'rules, policies and settings'],
    selectable: false,
  },
];

/** The pills every Done-by list offers. */
export const DONE_BY_PILLS: readonly HistoryPill[] = [
  { bucket: 'here', words: 'Named here', always: true },
  { bucket: 'elsewhere', words: 'Elsewhere in the read' },
];

/**
 * Every object the actions inside a stop name, by id.
 *
 * @param items - The person's actions.
 * @param itemIds - The stop's actions.
 */
export function namedIn(
  items: readonly ActivityItem[],
  itemIds: readonly string[],
): ReadonlySet<string> {
  const inside = new Set(itemIds);
  return new Set(
    items
      .filter((item) => inside.has(item.id))
      .flatMap((item) => (item.event.target ?? []).flatMap((target) => target.id ?? [])),
  );
}

/**
 * One object's actions in a line: `3 changes, 1 did not complete, latest Thu,
 * Dec 3, 09:02 AM`.
 *
 * @param touched - The object.
 */
export function doneByDetail(touched: Touched): string {
  const parts = [
    touched.changes > 0 && counted(touched.changes, ['change', 'changes']),
    touched.failed > 0 && `${touched.failed.toLocaleString()} did not complete`,
  ].filter(Boolean);
  return `${parts.join(', ')}, latest ${when(touched.lastAt)}`;
}

/** One object as a row. */
function doneByRow(touched: Touched, here: ReadonlySet<string>, lane: ReachLane): HistoryRowFacts {
  return {
    id: touched.id,
    name: touched.name,
    // People, groups and apps open as their list's kind; the rest say what they open.
    ...(lane === 'other' ? { type: touched.opens } : {}),
    bucket: here.has(touched.id) ? 'here' : 'elsewhere',
    detail: doneByDetail(touched),
  };
}

/**
 * The lists that have rows: those the stop names first, then the rest, each
 * group most changed first.
 *
 * @param reach - What the actions named.
 * @param here - What the selected stop's actions name; empty in free time.
 */
export function doneByLists(reach: Reach, here: ReadonlySet<string>): DoneByList[] {
  return LISTS.flatMap((list) => {
    const touched = reach[list.lane];
    if (touched.length === 0) return [];
    const rows = touched.map((one) => doneByRow(one, here, list.lane));
    const named = rows.filter((row) => row.bucket === 'here');
    const summary =
      `${counted(rows.length, list.noun)} named in what was read` +
      (named.length > 0 ? `, ${named.length.toLocaleString()} here` : '');
    return [{ ...list, rows: [...named, ...rows.filter((row) => row.bucket !== 'here')], summary }];
  });
}
