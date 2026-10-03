/**
 * @module sidepanel/ask/copy
 * @description Every sentence the Ask card shows, as a pure function of the
 * state or answer it describes.
 *
 * Copy reads evidence and never feeds it: no gate anywhere reads a string from
 * this module, so any line here can be rewritten without moving what the card
 * is allowed to claim (`docs/claims.md`). Each answer line either states a fact
 * flat or names what is withheld and why — there is no third register.
 */
import type { AskPrefill } from './then';
import { pluralize } from '../../shared/utils/plural';
import {
  NONE_VALUE,
  OTHER_VALUE,
  type AttributeSignal,
  type AttributeSummary,
} from '../components/members/memberAnalytics';
import type {
  AccessAnswer,
  AccessWithheldReason,
  AccessPath,
  BuildAnswer,
  BuildWithheldReason,
  CompareAnswer,
  ComposeAnswer,
  FindAnswer,
  Grant,
  RuleVerdict,
} from './answers';
import { GRAMMARS, type VerbId } from './grammar';
import type { AskFailure, AskProgress } from './reducer';
import {
  isAttrPredicate,
  type EntityRef,
  type SlotId,
  type SlotMap,
  type SlotValue,
} from './slots';

/** The label each verb's pill shows. */
export const VERB_LABEL: Readonly<Record<VerbId, string>> = {
  compare: 'Compare',
  access: 'Access',
  compose: 'Compose',
  build: 'Build',
  find: 'Find',
};

/** How a filled slot reads. */
export function slotText(value: SlotValue): string {
  return isAttrPredicate(value) ? `${value.attr} = ${value.value}` : value.name;
}

/**
 * A question as one line: the sentence with its filled slots, `…` where a
 * required slot is open, and an empty optional slot dropped with the word that
 * introduces it — "Compare Joe Park with …", not "… on any app".
 */
export function questionText(verb: VerbId, slots: SlotMap): string {
  const tokens = GRAMMARS[verb];
  const parts: string[] = [];
  tokens.forEach((token, i) => {
    if (token.t === 'word') {
      const next = tokens[i + 1];
      // The word before an empty optional slot only introduces that slot.
      if (next?.t === 'slot' && !next.required && slots[next.id] === undefined) return;
      parts.push(token.text);
      return;
    }
    const value = slots[token.id];
    if (value !== undefined) parts.push(slotText(value));
    else if (token.required) parts.push('…');
  });
  return parts.join(' ').replace(/ \?$/, '?');
}

/**
 * A question as its card or chip reads it. A scoped question names what its
 * picker is narrowed to — the sentence alone would read as a question about
 * nobody in particular.
 */
export function askText(prefill: AskPrefill): string {
  const { scope } = prefill;
  if (scope?.kind === 'predicate-from-user') return `Find users who share ${scope.user.name}’s…`;
  if (scope?.kind === 'groups-granting-app') {
    return `What’s inside a group that grants ${scope.app.name}?`;
  }
  return questionText(prefill.verb, prefill.slots);
}

/** The concierge's first line, by the reader's local hour. */
export function greetingText(hour: number): string {
  if (hour < 12) return 'Good morning.';
  if (hour < 18) return 'Good afternoon.';
  return 'Good evening.';
}

/**
 * The concierge's second line: where the reader is, and the question. A
 * group's member count joins it once Okta has reported it, never before.
 *
 * @param page - The entity the live tab is on, or `null` when there is none a
 * question can take.
 * @param connected - Whether an Okta tab is connected at all.
 * @param memberCount - The page group's exact member count, or `null` unread.
 */
export function pageLineText(
  page: EntityRef | null,
  connected: boolean,
  memberCount: number | null,
): string {
  if (!connected) {
    return 'Open a user, a group or an app in the Okta admin console, and the questions you can ask about it will be waiting here.';
  }
  if (!page) return 'What would you like to know?';
  const where =
    page.kind === 'group' && memberCount !== null
      ? `${page.name}, a group of ${memberCount.toLocaleString()} ${memberCount === 1 ? 'member' : 'members'}`
      : page.name;
  return `You’re on ${where}. What would you like to know?`;
}

/** What the reader still chooses, by the slot a card lands on. */
const SLOT_CHOICE: Readonly<Record<SlotId, string>> = {
  u1: 'the user',
  u2: 'the other user',
  app: 'the app',
  tgt: 'the app',
  grp: 'the group',
  pred: 'the attribute and its value',
};

/**
 * The Pin card's "how" line.
 *
 * @param cost - {@link PIN_COST}, as {@link costSentence} words it.
 */
export const pinHowText = (cost: string): string => `Keeps it on Home until you unpin it. ${cost}`;

/**
 * A recommendation card's "how" line. A card ready to run states what it will
 * spend; one that lands on an open slot states what is left to choose — a
 * cost quoted from half a question would understate the whole.
 *
 * @param prefill - The card's question.
 * @param cost - What running it would spend, as {@link costSentence} words it.
 */
export function cardHowText(prefill: AskPrefill, cost: string): string {
  const { scope, activeSlot } = prefill;
  if (scope?.kind === 'predicate-from-user') {
    return `You pick the attribute; the value is ${scope.user.name}’s own.`;
  }
  if (scope?.kind === 'groups-granting-app') {
    return `You pick one of the groups ${scope.app.name} is assigned to.`;
  }
  return activeSlot === null ? cost : `You choose ${SLOT_CHOICE[activeSlot]}.`;
}

const STEP_LABEL: Readonly<Record<AskProgress['step'], string>> = {
  assignment: 'Reading the app assignment',
  'user-groups': 'Reading group memberships',
  'user-apps': 'Reading app assignments',
  'app-groups': 'Reading the app’s assigned groups',
  members: 'Reading the group’s members',
  rules: 'Reading the org’s group rules',
  search: 'Searching users',
  schema: 'Reading the profile schema',
};

/** The running line: what is being read, and how far it has got. */
export function progressText(progress: AskProgress | null): string {
  if (!progress) return 'Starting…';
  const count =
    progress.total === null
      ? `${progress.done.toLocaleString()} read`
      : `${progress.done.toLocaleString()} of ${progress.total.toLocaleString()}`;
  return `${STEP_LABEL[progress.step]} · ${count}`;
}

/** Why a run produced no answer. */
export function failureText(reason: AskFailure): string {
  switch (reason) {
    case 'not-connected':
      return 'No Okta tab is connected, so nothing can be read.';
    case 'request-failed':
      return 'A read this answer depends on failed. Nothing is stated from a partial read.';
    case 'stopped':
      return 'Stopped before anything answerable arrived.';
    case 'attribute-not-searchable':
      return 'That attribute isn’t a text attribute in this org’s user profile, so it can’t be searched exactly.';
  }
}

/** How one user holds an app, as Okta reported it. Never "directly only" (see {@link Grant}). */
function grantText(user: EntityRef, app: EntityRef, grant: Grant): string {
  switch (grant.scope) {
    case 'USER':
      return `${user.name} has a user-level assignment to ${app.name}.`;
    case 'GROUP':
      return grant.via
        ? `${user.name} reaches ${app.name} through ${grant.via.name}.`
        : `${user.name} reaches ${app.name} through a group assignment.`;
    case 'unreported':
      return `${user.name} is assigned ${app.name}; Okta did not report how.`;
  }
}

/** "{a} has 2 {noun}s {b} doesn't" — or "none". */
const holdsOnly = (count: number, noun: string) => (count === 0 ? 'none' : pluralize(count, noun));

/** The lines a Compare answer reads as: a headline, then the sub-lines beneath it. */
export function compareText(answer: CompareAnswer): { headline: string; lines: string[] } {
  const { a, b, groups } = answer;
  const nA = groups.onlyA.length;
  const nB = groups.onlyB.length;

  const headline =
    nA === 0 && nB === 0
      ? groups.shared === 0
        ? `Neither ${a.name} nor ${b.name} is in any group.`
        : `${a.name} and ${b.name} are in the same ${pluralize(groups.shared, 'group')}.`
      : `${a.name} is in ${holdsOnly(nA, 'group')} ${b.name} isn’t; ${b.name} is in ${holdsOnly(nB, 'group')} ${a.name} isn’t.`;

  const lines: string[] = [];
  if (nA + nB > 0) lines.push(`They share ${pluralize(groups.shared, 'group')}.`);

  if (answer.completeness !== 'complete') {
    lines.push(
      answer.completeness.partial === 'walk-stopped'
        ? 'Apps aren’t compared: the run was stopped before both app lists arrived.'
        : 'Apps aren’t compared: an app list didn’t finish loading, and a short list would invent differences.',
    );
    return { headline, lines };
  }

  const { apps, focus } = answer;
  if (focus) {
    for (const [user, reach] of [
      [a, focus.a],
      [b, focus.b],
    ] as const) {
      lines.push(
        reach.reaches
          ? grantText(user, focus.app, reach.grant)
          : `${user.name} isn’t assigned ${focus.app.name}.`,
      );
    }
  }
  lines.push(
    `Apps: ${a.name} has ${holdsOnly(apps.onlyA.length, 'app')} ${b.name} doesn’t, ${b.name} has ${holdsOnly(apps.onlyB.length, 'app')} ${a.name} doesn’t, and they share ${apps.shared.toLocaleString()}.`,
  );
  return { headline, lines };
}

/** Why an Access answer is withheld, as its headline. */
const ACCESS_WITHHELD: Readonly<
  Record<AccessWithheldReason, (user: EntityRef, app: EntityRef) => string>
> = {
  'assignment-unread': (user, app) =>
    `Not answered: ${user.name}’s assignment to ${app.name} couldn’t be read.`,
  'assignment-contradicts-groups': (user, app) =>
    `Not answered: Okta reports no assignment of ${app.name} to ${user.name}, yet ${user.name} is in a group ${app.name} is assigned to.`,
  'app-groups-incomplete': (_user, app) =>
    `Not answered: ${app.name}’s assigned groups didn’t finish loading, so not every way in is known.`,
};

/** The yes answer's second ways in: each other granting group the user holds. */
function alsoViaLines(user: EntityRef, app: EntityRef, alsoVia: EntityRef[] | null): string[] {
  if (alsoVia === null) {
    return [`Whether a group also grants ${app.name} wasn’t checked: a group list didn’t load.`];
  }
  return alsoVia.map(
    (group) => `${user.name} is also a member of ${group.name}, which is assigned ${app.name}.`,
  );
}

/** An Access answer as a headline and the lines beneath it. */
export function accessText(answer: AccessAnswer): { headline: string; lines: string[] } {
  const { user, app, outcome } = answer;
  switch (outcome.kind) {
    case 'yes':
      return {
        headline: `Yes. ${grantText(user, app, outcome.grant)}`,
        lines: alsoViaLines(user, app, outcome.alsoVia),
      };
    case 'withheld':
      return { headline: ACCESS_WITHHELD[outcome.reason](user, app), lines: [] };
    case 'no': {
      const headline = `No. ${user.name} isn’t assigned ${app.name}.`;
      if (outcome.paths.length === 0) {
        return {
          headline,
          lines: [
            `${app.name} is assigned to no groups; only a user-level assignment would grant it.`,
          ],
        };
      }
      return {
        headline,
        lines: [
          `${app.name} is assigned to ${pluralize(outcome.paths.length, 'group')}. Groups with a rule ${user.name} fails come first, fewest failing clauses first.`,
          `${pluralize(outcome.rulesChecked, 'rule')} checked.`,
        ],
      };
    }
  }
}

/** How one way in gets its members, when that is the whole story. */
export function feedText(path: AccessPath): string | null {
  switch (path.feed) {
    case 'app-managed':
      return 'Members come from the group’s source app, not from a rule.';
    case 'rules-unavailable':
      return 'The org’s rules couldn’t be read, so how this group gets members isn’t stated.';
    case 'rules':
      return path.rules.length === 0 ? 'No rule adds members to this group.' : null;
  }
}

/** What one rule says about the user, beside the rule's name. */
export function verdictText(user: EntityRef, verdict: RuleVerdict): string {
  switch (verdict.kind) {
    case 'fails':
      return verdict.clauses.length === 1
        ? `${user.name} fails one clause:`
        : `${user.name} fails ${verdict.clauses.length} clauses:`;
    case 'unevaluable':
      return 'Uses a function this panel doesn’t evaluate, so it isn’t assessed.';
    case 'matches':
      return `Matches ${user.name}, but they aren’t in the group yet.`;
    case 'inactive-would-match':
      return `Would match ${user.name}, but the rule isn’t active.`;
    case 'excluded':
      return `Excludes ${user.name}.`;
  }
}

/** A Compose answer as a headline and the lines beneath it. */
export function composeText(answer: ComposeAnswer): { headline: string; lines: string[] } {
  const { group } = answer;
  if (answer.completeness !== 'complete') {
    return {
      headline:
        answer.completeness.partial === 'walk-stopped'
          ? `Not answered: the run stopped before ${group.name}’s member list finished.`
          : `Not answered: ${group.name}’s member list didn’t finish loading, so no attribute is described.`,
      lines: [],
    };
  }
  const { memberCount, signals, quiet, ruleCoupling } = answer;
  if (memberCount === 0) {
    return {
      headline: `${group.name} has no members, so there’s nothing inside to describe.`,
      lines: [],
    };
  }
  const members = pluralize(memberCount, 'member');
  const lines: string[] = [];
  if (ruleCoupling === 'unavailable') {
    lines.push(
      'The org’s rules couldn’t be read, so whether a rule reads an attribute isn’t checked.',
    );
  }
  if (signals.length === 0 && quiet.length === 0) {
    return {
      headline: `No profile attribute is shared across ${group.name}’s ${members}.`,
      lines,
    };
  }
  const headline =
    signals.length === 0
      ? `Nothing stands out across ${group.name}’s ${members}.`
      : `${pluralize(signals.length, 'attribute')} in ${group.name} ${signals.length === 1 ? 'stands' : 'stand'} out, read from all ${members}.`;
  lines.push('Pick an attribute to see how its values split.');
  return { headline, lines };
}

/** How many values a summary names, apart from blanks and the folded tail. */
const namedValueCount = (summary: AttributeSummary) =>
  summary.rows.filter((row) => row.value !== NONE_VALUE && row.value !== OTHER_VALUE).length;

/** Why an attribute stands out, as one sentence derived from the signal's evidence. */
export function signalText(signal: AttributeSignal, summary: AttributeSummary): string {
  switch (signal.kind) {
    case 'drift':
      return `${signal.driftValues.length} values differ only in case or spacing: ${signal.driftValues.join(', ')}.`;
    case 'tail':
      return `${signal.tailCount.toLocaleString()} of ${signal.total.toLocaleString()} members hold a value outside the ${namedValueCount(summary)} most common.`;
    case 'rule':
      return signal.ruleCount === 1
        ? 'A rule feeding this group reads it.'
        : `${signal.ruleCount} rules feeding this group read it.`;
  }
}

/** A Find answer as a headline and the lines beneath it. */
export function findText(answer: FindAnswer): { headline: string; lines: string[] } {
  const pair = `${answer.predicate.attr} = ${answer.predicate.value}`;
  if (answer.completeness !== 'complete') {
    return {
      headline:
        answer.completeness.partial === 'walk-stopped'
          ? `Not counted: the search for ${pair} was stopped before every page arrived.`
          : `Not counted: a page of the search for ${pair} didn’t load, so no total is stated.`,
      lines:
        answer.read > 0
          ? [`The ${pluralize(answer.read, 'matching user')} read before then are listed.`]
          : [],
    };
  }
  const { total, variants } = answer;
  const headline =
    total === 0
      ? `No user has ${pair}.`
      : `${pluralize(total, 'user')} ${total === 1 ? 'has' : 'have'} ${pair}.`;
  const lines = ['Every user status was searched, deactivated users included.'];
  if (variants > 0) {
    lines.push(
      `${pluralize(variants, 'more user')} ${variants === 1 ? 'holds' : 'hold'} the value in another case or spacing, and ${variants === 1 ? 'isn’t' : 'aren’t'} counted.`,
    );
  }
  return { headline, lines };
}

/** A Build answer as a headline and the lines beneath it. */
export function buildText(answer: BuildAnswer): { headline: string; lines: string[] } {
  const { group, outcome } = answer;
  const pair = `${answer.predicate.attr} = ${answer.predicate.value}`;
  if (outcome.kind === 'withheld') {
    const stopped =
      answer.completeness !== 'complete' && answer.completeness.partial === 'walk-stopped';
    const headlines: Record<BuildWithheldReason, string> = {
      'unquotable-value':
        'Not drafted: the value holds both a single and a double quote, and Okta documents no way to write both inside one rule string.',
      'evaluator-disagrees':
        'Not drafted: this panel’s rule evaluator didn’t read the draft as matching every user the search found.',
      'search-incomplete': stopped
        ? `Not counted: the search for ${pair} was stopped before every page arrived.`
        : `Not counted: the search for ${pair} didn’t finish.`,
      'roster-incomplete': `Not counted: ${group.name}’s member list didn’t finish loading, so who would join isn’t known.`,
    };
    return { headline: headlines[outcome.reason], lines: [] };
  }

  const { matchCount, joinCount, overlaps } = outcome;
  const headline =
    matchCount === 0
      ? `No user has ${pair}, so a rule for it would add no one to ${group.name} today.`
      : joinCount === 0
        ? `A rule for ${pair} would match ${pluralize(matchCount, 'user')}, all already in ${group.name}.`
        : `A rule for ${pair} would match ${pluralize(matchCount, 'user')}; ${pluralize(joinCount, 'user')} would join ${group.name}.`;
  const lines = [
    'Deactivated users aren’t counted: Okta’s group rules skip them.',
    'Okta creates a rule inactive, so it adds no one until it is activated.',
  ];
  if (overlaps === null) {
    lines.push(
      'The org’s rules couldn’t be read, so whether a rule already does this isn’t checked.',
    );
  } else if (overlaps.length > 0) {
    lines.push(
      overlaps.length === 1
        ? `A rule feeding ${group.name} already uses this exact condition.`
        : `${overlaps.length} rules feeding ${group.name} already use this exact condition.`,
    );
  }
  return { headline, lines };
}
