/**
 * @module sidepanel/components/entityActivity/groupFlow/groupFlowHistory
 * @description The group picture's history lists, as facts: on the playhead's
 * day, one row per cause that moved people in or out (a rule, a person, or a
 * class of actor such as an import or Okta), and across the read, one row per
 * person moved in and out more than once.
 *
 * @remarks
 * - Counts are the events read, never the group's size.
 *
 * @see docs/activity.md
 */
import type { ActivityWindow } from '../../../activity/activityWindow';
import {
  IN_AND_OUT_MIN,
  tallyByCause,
  type CauseTally,
  type FlowChange,
  type InAndOut,
} from '../../../activity/digest/groupFlow';
import { instrumentWhen as when } from '../../../activity/instrument';
import { formatDateShort } from '../../../../shared/utils/dateFormat';
import { ACTOR_CLASS_LABELS } from '../activityCopy';
import { byWhom } from '../byWhom';
import { counted, type HistoryRowFacts } from '../history';
import { dayAround } from '../signIns/useSignInsPicture';
import { movedWords } from './groupFlowLanes';

/** A rule whose name the org snapshot does not hold. */
const RULE_UNNAMED = {
  label: 'Rule name not loaded',
  reason: 'The org snapshot does not hold this rule, so only its id is known.',
};

/**
 * One cause as a row: a rule or a person opens their page; a class of actor
 * (an import, automation, Okta) is named and opens nothing.
 *
 * @param tally - The cause's moves.
 * @param ruleNames - Group-rule names by id.
 */
export function causeRow(
  tally: CauseTally,
  ruleNames: ReadonlyMap<string, string>,
): HistoryRowFacts {
  const { actorClass, actor, evidence } = tally.example.item.attribution;
  const detail = movedWords(tally.added, tally.removed);
  const facts = { bucket: 'moved', detail };
  if (evidence.code === 'triggered-by-group-rule') {
    return {
      ...facts,
      id: evidence.ruleId,
      name: ruleNames.get(evidence.ruleId) ?? null,
      type: 'rule',
      unnamed: RULE_UNNAMED,
    };
  }
  if (tally.cause === 'person' && actor.id) {
    return { ...facts, id: actor.id, name: actor.name ?? null, type: 'user' };
  }
  return { ...facts, id: tally.causeKey, name: ACTOR_CLASS_LABELS[actorClass], type: null };
}

/** The day's moves list: its heading, rows, and what it states beside them. */
export interface DayMoves {
  heading: string;
  /** The day, as the list's moment: a new day starts it over. */
  key: string;
  rows: HistoryRowFacts[];
  /** One line under the heading: the moves counted, and what of the day was not read. */
  summary: string;
}

/**
 * Who was moved in or out on the playhead's day, by cause, most moves first.
 *
 * @param flow - The group's moves, newest first.
 * @param window - The window read.
 * @param at - The playhead.
 * @param readFrom - The oldest moment from which every change was read.
 * @param ruleNames - Group-rule names by id.
 */
export function dayMoves(
  flow: readonly FlowChange[],
  window: ActivityWindow,
  at: number,
  readFrom: number,
  ruleNames: ReadonlyMap<string, string>,
): DayMoves {
  const day = dayAround(window, at);
  const tallies = tallyByCause(flow, day.from, day.to + 1);
  const moves = tallies.reduce((sum, tally) => sum + tally.added + tally.removed, 0);
  const unread = day.from < readFrom ? `Changes before ${when(readFrom)} were not read.` : null;
  const counts =
    tallies.length === 0
      ? 'No one was moved in or out in what was read.'
      : `${counted(moves, ['move', 'moves'])} by ${counted(tallies.length, ['cause', 'causes'])}.`;
  return {
    heading: `Moved in or out on ${formatDateShort(day.from)}`,
    key: String(day.from),
    rows: tallies.map((tally) => causeRow(tally, ruleNames)),
    summary: unread ? `${counts} ${unread}` : counts,
  };
}

const times = (n: number) => (n === 1 ? 'once' : `${n.toLocaleString()} times`);

/**
 * One person moved in and out as a row: how often each way, and their last
 * move: when, and by whom.
 *
 * @param person - The person's moves.
 * @param ruleNames - Group-rule names by id.
 */
export function inAndOutRow(
  person: InAndOut,
  ruleNames: ReadonlyMap<string, string>,
): HistoryRowFacts {
  const { last } = person;
  const causes =
    person.causeKeys.length > 1 ? `; moved by ${person.causeKeys.length} different causes` : '';
  return {
    id: person.person.id,
    name: person.person.name,
    bucket: 'in-and-out',
    detail:
      `Added ${times(person.added)}, removed ${times(person.removed)}; ` +
      `last ${last.direction} ${when(last.at)} ${byWhom(last.item.attribution, ruleNames)}${causes}`,
  };
}

/** What the in-and-out list says when it has no rows. */
export const NO_IN_AND_OUT = `No one moved in and out ${IN_AND_OUT_MIN} or more times in all in what was read.`;
