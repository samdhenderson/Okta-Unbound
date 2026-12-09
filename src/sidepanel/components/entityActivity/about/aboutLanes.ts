/**
 * @module sidepanel/components/entityActivity/about/aboutLanes
 * @description The About picture's lanes: group changes, app changes, and the
 * account's own changes (password, factors, status, lockouts), each mark named
 * in words with who made it.
 */
import type { ActivityItem } from '../../../activity/activityItems';
import { sentenceText } from '../../../activity/activitySentences';
import type { AccessChange } from '../../../activity/digest/rewind';
import type { InstrumentLane, InstrumentMark } from '../../../activity/instrument';
import { byWhom } from '../byWhom';

/** Account changes drawn as a refusal or a loss, not a plain change. */
const SHARP = new Set([
  'user.account.lock',
  'user.mfa.factor.reset_all',
  'user.mfa.factor.deactivate',
  'user.lifecycle.suspend',
  'user.lifecycle.deactivate',
]);

/** One item, in words, with who made it. */
export function changeLabel(item: ActivityItem, ruleNames: ReadonlyMap<string, string>): string {
  return `${sentenceText(item.sentence)} · ${byWhom(item.attribution, ruleNames)}`;
}

/**
 * The lanes.
 *
 * @param items - The About read, newest first.
 * @param changes - Its membership and assignment changes.
 * @param ruleNames - Group-rule names by id.
 */
export function aboutLanes(
  items: readonly ActivityItem[],
  changes: readonly AccessChange[],
  ruleNames: ReadonlyMap<string, string>,
): InstrumentLane[] {
  const mark = (change: AccessChange): InstrumentMark => ({
    kind: 'change',
    key: change.item.id,
    itemIds: [change.item.id],
    at: change.at,
    tone: change.change === 'added' ? 'accent' : 'warning',
    label: changeLabel(change.item, ruleNames),
  });
  const accessIds = new Set(changes.map((change) => change.item.id));
  const account: InstrumentMark[] = items
    .filter((item) => !accessIds.has(item.id) && !item.eventType.includes('_membership.'))
    .map((item) => {
      const at = Date.parse(item.published);
      const label = changeLabel(item, ruleNames);
      const sharp = SHARP.has(item.eventType) || item.outcomeClass === 'refused';
      const named = { key: item.id, itemIds: [item.id], at, label };
      return sharp
        ? { ...named, kind: 'tick', tone: 'danger' }
        : { ...named, kind: 'change', tone: 'neutral' };
    });
  // A membership change that did not land is a tick on its own lane.
  const failed = (prefix: string): InstrumentMark[] =>
    items
      .filter((item) => item.eventType.startsWith(prefix) && item.outcomeClass === 'refused')
      .map((item) => ({
        kind: 'tick',
        key: item.id,
        itemIds: [item.id],
        at: Date.parse(item.published),
        tone: 'danger',
        label: `${changeLabel(item, ruleNames)} · did not succeed`,
      }));
  return [
    {
      key: 'groups',
      label: 'Groups',
      marks: [
        ...changes.filter((c) => c.list === 'groups').map(mark),
        ...failed('group.user_membership.'),
      ],
    },
    {
      key: 'apps',
      label: 'Apps',
      marks: [
        ...changes.filter((c) => c.list === 'apps').map(mark),
        ...failed('application.user_membership.'),
      ],
    },
    { key: 'account', label: 'Password, factors and status', marks: account },
  ];
}
