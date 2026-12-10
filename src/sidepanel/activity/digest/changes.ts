/**
 * @module sidepanel/activity/digest/changes
 * @description Changes folded by what the events share, over everything read, not by whether
 * they sit next to each other in the list. It is pure and display-only.
 *
 * @remarks
 * - Folds are tried in this order and the first match wins.
 * - **Request**: two or more events with one `transaction.id`, which is one Okta request. This
 *   is exact. A `JOB` transaction is an import or background job.
 * - **Rule**: two or more events of one type driven by one group rule
 *   (`triggeredByGroupRuleId`) on one local day.
 * - **Sync**: two or more profile updates by Okta itself (no rule, no person) on one local
 *   day: profile refreshes at sign-in or from a directory.
 * - **Repeat**: three or more events of one type by one attributed actor with one outcome and
 *   reason, on one local day ("Profile push failed ×6").
 * - A fold's count is the events read, never an estimate of a job's size, and a fold never
 *   claims one event caused another, only that they shared a request, a rule or a day.
 *
 * @see docs/activity.md
 */
import {
  actorKey,
  localDayKey,
  type ActivityEntry,
  type ActivityItem,
  type StoryBasis,
} from '../activityItems';
import { orderAttention, type Attention } from './attention';

/** The fewest events a repeat folds; fewer read as rows. */
export const REPEAT_MIN = 3;

/** A rule, request or sync fold needs at least this many. */
const PAIR = 2;

/** The rule id behind an item, when a group rule drove it. */
function ruleOf(item: ActivityItem): string | null {
  const { evidence } = item.attribution;
  return evidence.code === 'triggered-by-group-rule' ? evidence.ruleId : null;
}

/** A fold rule: which items it considers, the key they share, and the fewest it folds. */
interface FoldRule {
  basis: (items: readonly ActivityItem[]) => StoryBasis;
  keyOf: (item: ActivityItem) => string | null;
  min: number;
}

const RULES: readonly FoldRule[] = [
  {
    basis: (items) => (items[0].event.transaction?.type === 'JOB' ? 'import' : 'request'),
    keyOf: (item) => item.transactionId,
    min: PAIR,
  },
  {
    basis: () => 'rule',
    keyOf: (item) => {
      const rule = ruleOf(item);
      return rule ? `${item.eventType}|${rule}|${localDayKey(item.published)}` : null;
    },
    min: PAIR,
  },
  {
    basis: () => 'sync',
    keyOf: (item) =>
      item.eventType === 'user.account.update_profile' &&
      item.attribution.actorClass === 'okta-system'
        ? localDayKey(item.published)
        : null,
    min: PAIR,
  },
  {
    basis: () => 'repeat',
    keyOf: (item) =>
      [
        item.eventType,
        actorKey(item),
        item.outcomeClass === 'refused' ? 'refused' : (item.outcome ?? ''),
        item.outcomeReason ?? '',
        localDayKey(item.published),
      ].join('|'),
    min: REPEAT_MIN,
  },
];

/**
 * Fold items into entries, newest first.
 *
 * @param items - Items, newest first.
 */
export function toChangeEntries(items: readonly ActivityItem[]): ActivityEntry[] {
  const position = new Map(items.map((item, index) => [item.id, index]));
  const taken = new Set<string>();
  const entries: ActivityEntry[] = [];
  for (const rule of RULES) {
    const groups = new Map<string, ActivityItem[]>();
    for (const item of items) {
      if (taken.has(item.id)) continue;
      const key = rule.keyOf(item);
      if (key === null) continue;
      const group = groups.get(key);
      if (group) group.push(item);
      else groups.set(key, [item]);
    }
    for (const group of groups.values()) {
      if (group.length < rule.min) continue;
      for (const item of group) taken.add(item.id);
      entries.push({ type: 'story', id: group[0].id, basis: rule.basis(group), items: group });
    }
  }
  for (const item of items) if (!taken.has(item.id)) entries.push({ type: 'event', item });
  const head = (entry: ActivityEntry) =>
    position.get(entry.type === 'event' ? entry.item.id : entry.items[0].id) ?? 0;
  return entries.sort((a, b) => head(a) - head(b));
}

/**
 * The first `rows` entries of a fold that was made over everything read. Reveal counts entries,
 * so a fold's members never depend on how far the reader has scrolled.
 *
 * @param entries - Entries from {@link toChangeEntries} over every filtered item.
 * @param rows - How many entries to draw.
 */
export function revealEntries(entries: readonly ActivityEntry[], rows: number): ActivityEntry[] {
  return entries.slice(0, rows);
}

/** Event types that change who can do what, or how they prove who they are. */
const FACTOR_RESETS = new Set(['user.mfa.factor.reset_all', 'user.mfa.factor.deactivate']);

/**
 * Why one change is worth a look.
 *
 * @param item - The change.
 */
export function changeAttention(item: ActivityItem): Attention[] {
  const reasons: Attention[] = [];
  if (item.eventType === 'user.account.privilege.grant') reasons.push('role-granted');
  if (FACTOR_RESETS.has(item.eventType)) reasons.push('factors-reset');
  if (item.eventType === 'user.account.lock') reasons.push('locked');
  if (item.outcomeClass === 'refused') reasons.push('change-failed');
  return reasons;
}

/**
 * Why an entry is worth a look: every reason its events carry.
 *
 * @param entry - An event or a fold.
 */
export function entryAttention(entry: ActivityEntry): Attention[] {
  const items = entry.type === 'event' ? [entry.item] : entry.items;
  return orderAttention(items.flatMap(changeAttention));
}
