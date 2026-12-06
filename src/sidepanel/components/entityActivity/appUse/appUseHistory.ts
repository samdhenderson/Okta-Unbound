/**
 * @module sidepanel/components/entityActivity/appUse/appUseHistory
 * @description An app's "has vs uses" as history lists, once both reads are
 * made: the people assigned and not seen opening it in the stretch the sign-ins
 * read covered, the people who opened it while not assigned today, and the
 * people refused while not assigned today. Every row is a person, opening their
 * page and tickable into the selection.
 *
 * @remarks
 * - "Not seen opening it" is stated against that stretch, never as "never used".
 *
 * @see docs/activity.md
 */
import { APP_SIGN_INS_LIMIT } from '../../../activity/activityReadPlan';
import { hasVsUses, type Assignee, type PersonUse } from '../../../activity/digest/appUse';
import { instrumentWhen as when } from '../../../activity/instrument';
import { counted, type HistoryRowFacts } from '../history';
import type { SignInsRead } from './useAppUse';

/** One App-use list. */
export interface AppUseList {
  heading: string;
  rows: HistoryRowFacts[];
  summary: string;
  /** Why it has no rows; a list that says nothing when empty is left out instead. */
  empty?: string;
}

/** An assignee whose app username Okta did not send. */
const USERNAME_UNSENT = {
  label: 'Username not sent',
  reason: 'Okta sent no app username for this assignment, only the person’s id.',
};

/**
 * The stretch the sign-ins read covered, in words: `since Thu, Nov 27,
 * 12:00 AM`, or how far back one page reached.
 *
 * @param signIns - The sign-ins read.
 */
export function signInsStretch(signIns: SignInsRead): string {
  return signIns.complete
    ? `since ${when(signIns.from)}`
    : `back to ${when(signIns.from)}, the newest ${APP_SIGN_INS_LIMIT.toLocaleString()} sign-ins`;
}

const times = (n: number) => (n === 1 ? 'once' : `${n.toLocaleString()} times`);

/** How an assignee holds the app. */
function assignedHow(scope: string | null): string {
  if (scope === 'USER') return 'Assigned to them directly';
  if (scope === 'GROUP') return 'Assigned through a group';
  return 'Assigned';
}

/** An assignee not seen opening it, as a row. */
function notSeenRow(assignee: Assignee): HistoryRowFacts {
  return {
    id: assignee.id,
    name: assignee.name,
    unnamed: USERNAME_UNSENT,
    bucket: 'not-seen',
    detail: assignedHow(assignee.scope),
  };
}

/** A person's opens and refusals, newest first: `Opened it 3 times, last …`. */
function personUseDetail(use: PersonUse): string {
  const opened =
    use.lastOpened !== null ? `Opened it ${times(use.opened)}, last ${when(use.lastOpened)}` : null;
  const refused = use.lastRefused
    ? `Refused ${times(use.refused)}, last ${when(use.lastRefused.at)}${
        use.lastRefused.reason ? `: ${use.lastRefused.reason}` : ''
      }`
    : null;
  return [opened, refused].filter(Boolean).join('; ');
}

/** A person from the sign-ins, as a row. */
const personUseRow =
  (bucket: string) =>
  (use: PersonUse): HistoryRowFacts => ({
    id: use.person.id,
    name: use.person.name,
    bucket,
    detail: personUseDetail(use),
  });

/**
 * The lists: *Assigned, not seen opening it* always (it says why when empty),
 * the other two only when they have rows.
 *
 * @param signIns - The sign-ins read.
 * @param assignees - Everyone the app is assigned to today.
 */
export function appUseLists(signIns: SignInsRead, assignees: readonly Assignee[]): AppUseList[] {
  const split = hasVsUses(signIns.uses, assignees);
  const people = (n: number) => counted(n, ['person', 'people']);
  const lists: AppUseList[] = [
    {
      heading: `Assigned, not seen opening it ${signInsStretch(signIns)}`,
      rows: split.notSeen.map(notSeenRow),
      summary: `${split.notSeen.length.toLocaleString()} of ${people(assignees.length)} assigned today.`,
      empty:
        assignees.length === 0
          ? 'No one is assigned it today.'
          : 'Everyone assigned today was seen opening it.',
    },
  ];
  if (split.openedNotAssigned.length > 0)
    lists.push({
      heading: 'Opened it, not assigned today',
      rows: split.openedNotAssigned.map(personUseRow('opened-not-assigned')),
      summary: `${people(split.openedNotAssigned.length)} seen opening it in the sign-ins read.`,
    });
  if (split.refusedNotAssigned.length > 0)
    lists.push({
      heading: 'Refused, not assigned today',
      rows: split.refusedNotAssigned.map(personUseRow('refused-not-assigned')),
      summary: `${people(split.refusedNotAssigned.length)} refused and never seen opening it in the sign-ins read.`,
    });
  return lists;
}
