/**
 * @module sidepanel/components/rules/builder/sentence/sentenceCopy
 * @description Every word the sentence editor shows: operator words, step labels, group modes,
 * the status line after each intent, and the sentence for each refused one. Each is keyed by
 * the codes the sentence lens carries (`shared/rules/builder/sentence`).
 *
 * @remarks
 * - A decision never reads these strings; it reads the lens's codes.
 * - Each sentence asserts or withholds. A status line states what the edit did. A refusal says
 *   the edit was not applied and why.
 * - Attribute keys and literal values in a summary are untrusted tenant text. React escapes
 *   them, and nothing here logs them.
 *
 * @see docs/claims.md
 */
import type {
  SentenceEditResult,
  SentenceRefusal,
  StatusMessage,
} from '../../../../../shared/rules/builder/sentence/editKit';
import type {
  RowSummary,
  ValueSummary,
} from '../../../../../shared/rules/builder/sentence/summary';
import type {
  GroupMode,
  MembershipBy,
  OperatorId,
  SentenceStep,
  StepId,
} from '../../../../../shared/rules/builder/sentence/types';
import type { TreeEditRefusal } from '../../../../../shared/rules/builder/tree/editKit';
import { EXPRESSION_REFUSAL_TEXT } from '../expression/expressionCopy';

/** Operator → the words between a condition's subject and its value. */
export const OPERATOR_WORDS: Record<OperatorId, string> = {
  is: 'is',
  isNot: 'is not',
  oneOf: 'is one of',
  notOneOf: 'is not one of',
  contains: 'contains',
  notContains: 'does not contain',
  startsWith: 'starts with',
  notStartsWith: 'does not start with',
  endsWith: 'ends with',
  notEndsWith: 'does not end with',
  isSet: 'is set',
  isNotSet: 'is not set',
  gt: 'is more than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
  isTrue: 'is true',
  isFalse: 'is false',
  includes: 'includes',
  notIncludes: 'does not include',
  isEmpty: 'is empty',
  isNotEmpty: 'is not empty',
};

/** Group mode → the words that open the group. */
export const MODE_WORDS: Record<GroupMode, string> = {
  all: 'all of',
  any: 'any of',
  none: 'none of',
};

/** Step → its chip's label, without its own arguments. */
export const STEP_LABEL: Record<StepId, string> = {
  lowerCase: 'lower case',
  upperCase: 'upper case',
  removeSpaces: 'without spaces',
  partBefore: 'part before',
  partAfter: 'part after',
  length: 'length',
  size: 'number of items',
  csv: 'as comma-separated text',
  item: 'item',
  replace: 'replace',
  substring: 'part between positions',
  append: 'with text added',
  stringSwitch: 'switch on text',
  add: 'with an item added',
  remove: 'with an item removed',
  clear: 'emptied',
};

/** Ordinals for the first positions an `item` step names. */
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'] as const;

/**
 * An `item` step's label from the position as written, which counts from 0:
 * "first item" for `L[0]`, "item 7" for `L[6]`. A position that is not a
 * whole number written as one is named as the plain step.
 *
 * @param written - The position as written, or `undefined` when it is not a number.
 * @returns The label.
 */
export function itemLabel(written: number | undefined): string {
  if (written === undefined || !Number.isInteger(written) || written < 0) return STEP_LABEL.item;
  return written < ORDINALS.length ? `${ORDINALS[written]} item` : `item ${written + 1}`;
}

/**
 * A step chip's label: its own text argument quoted where the step takes one
 * ("part after “@”"), an `item`'s position counted from 1.
 *
 * @param step - The step as the lens reads it.
 * @returns The label.
 */
export function stepLabel(step: SentenceStep): string {
  const [first] = step.args;
  const literal = first?.kind === 'literal' ? first.value : undefined;
  if (step.id === 'item') return itemLabel(typeof literal === 'number' ? literal : undefined);
  if ((step.id === 'partBefore' || step.id === 'partAfter') && typeof literal === 'string') {
    return `${STEP_LABEL[step.id]} “${literal}”`;
  }
  return STEP_LABEL[step.id];
}

/** Membership kind → what the row says the user is a member of. */
const MEMBERSHIP_WORDS: Record<MembershipBy, string> = {
  ids: 'member of',
  name: 'member of the group named',
  anyName: 'member of a group named',
  nameStartsWith: 'member of a group whose name starts with',
  nameContains: 'member of a group whose name contains',
  nameRegex: 'member of a group whose name matches',
};

/**
 * A value summary in a few words: an attribute by its key, a literal quoted.
 *
 * @param value - The summary.
 * @returns The words.
 */
export function valueText(value: ValueSummary): string {
  switch (value.kind) {
    case 'attribute': {
      const name = value.attribute ?? value.internal ?? value.source;
      return value.step ? `${name} (${STEP_LABEL[value.step]})` : name;
    }
    case 'literal':
      if (value.value === null) return 'no value';
      return typeof value.value === 'string' ? `“${value.value}”` : String(value.value);
    case 'list':
      return value.count === 1 ? '1 value' : `${value.count} values`;
    case 'joined':
      return 'joined text';
    case 'fallback':
      return 'a value with a fallback';
    case 'other':
      return 'a computed value';
  }
}

/**
 * A row summary in a few words: "department is “Sales”".
 *
 * @param row - The summary.
 * @returns The words.
 */
export function rowText(row: RowSummary): string {
  switch (row.kind) {
    case 'condition': {
      const head = `${valueText(row.subject)} ${OPERATOR_WORDS[row.operator]}`;
      return row.right ? `${head} ${valueText(row.right)}` : head;
    }
    case 'membership': {
      const what = row.by === 'ids' && row.count > 1 ? `any of ${row.count} groups` : row.first;
      const words = `${row.negated ? 'not a ' : ''}${MEMBERSHIP_WORDS[row.by]}`;
      return what === undefined ? words : `${words} ${row.by === 'ids' ? what : `“${what}”`}`;
    }
    case 'group':
      return `${MODE_WORDS[row.mode]} ${row.count === 1 ? '1 row' : `${row.count} rows`}`;
    case 'function':
      return row.name;
    case 'value':
      return valueText(row.value);
    case 'kept':
      return 'text kept as written';
  }
}

/** The sentence after an edit that reset its condition's operator. */
const resetText = (reset: OperatorId | undefined): string =>
  reset
    ? ` The condition now reads “${OPERATOR_WORDS[reset]}”: its operator did not fit the new value.`
    : '';

/**
 * The status line after an intent.
 *
 * @param message - The intent's status.
 * @returns One or two sentences.
 */
export function statusText(message: StatusMessage): string {
  switch (message.code) {
    case 'unchanged':
      return 'Nothing changed.';
    case 'operator-changed':
      return `Changed “${rowText(message.row)}” to “${OPERATOR_WORDS[message.to]}”.`;
    case 'mode-changed':
      return `The group now matches ${MODE_WORDS[message.to]} its rows, not ${MODE_WORDS[message.from]} them.`;
    case 'grouped':
      return `Grouped “${rowText(message.first)}” and “${rowText(message.second)}” as ${MODE_WORDS[message.mode]}.`;
    case 'ungrouped':
      return `Moved ${message.count === 1 ? '1 row' : `${message.count} rows`} out of their ${MODE_WORDS[message.mode]} group.`;
    case 'added':
      return 'Added a row.';
    case 'duplicated':
      return `Duplicated “${rowText(message.row)}”.`;
    case 'deleted':
      return `Deleted “${rowText(message.row)}”.`;
    case 'moved':
      return `Moved “${rowText(message.row)}”.`;
    case 'moved-up':
      return `Moved “${rowText(message.row)}” up.`;
    case 'moved-down':
      return `Moved “${rowText(message.row)}” down.`;
    case 'moved-into':
      return `Moved “${rowText(message.row)}” into the ${MODE_WORDS[message.mode]} group ${message.side}.`;
    case 'moved-out':
      return `Moved “${rowText(message.row)}” out of its ${MODE_WORDS[message.mode]} group.`;
    case 'ignore-case-on':
      return `Now ignoring case when comparing ${valueText(message.subject)}.`;
    case 'ignore-case-off':
      return `Now matching case exactly when comparing ${valueText(message.subject)}.`;
    case 'step-added':
      return `Added the step “${STEP_LABEL[message.step]}”.${resetText(message.reset)}`;
    case 'step-removed':
      return `Removed the step “${STEP_LABEL[message.step]}”.${resetText(message.reset)}`;
    case 'step-moved':
      return `“${STEP_LABEL[message.step]}” now applies one step earlier.${resetText(message.reset)}`;
    case 'step-arg-set':
      return `Changed the step “${STEP_LABEL[message.step]}”.`;
    case 'value-changed':
      return `Changed the value.${resetText(message.reset)}`;
    case 'group-id-added':
      return `Added a group: the row now names ${message.count} groups.`;
    case 'group-id-removed':
      return message.count === 1
        ? 'Removed a group: the row now names 1 group.'
        : `Removed a group: the row now names ${message.count} groups.`;
    case 'membership-added':
      return message.count === 1
        ? 'Added a group membership row.'
        : `Added a membership row for any of ${message.count} groups.`;
    case 'negated':
      return message.on
        ? `“${rowText(message.row)}” is now negated: it matches users it did not match before.`
        : `Removed the negation from “${rowText(message.row)}”.`;
    case 'part-added':
      return `Added a part: the text now joins ${message.count} parts.`;
    case 'part-removed':
      return message.count === 1
        ? 'Removed a part: one part is left, and it stands alone.'
        : `Removed a part: the text now joins ${message.count} parts.`;
    case 'item-added':
      return `Added a value: the list now holds ${message.count} values.`;
    case 'item-removed':
      return message.count === 1
        ? 'Removed a value: the list now holds 1 value.'
        : `Removed a value: the list now holds ${message.count} values.`;
    case 'fallback-removed':
      return 'Removed the fallback: the first value is used as it is.';
    case 'membership-kind-changed':
      return `The row now checks for ${MEMBERSHIP_WORDS[message.by]}.`;
  }
}

/** Sentence-lens refusal code → the sentence shown where the intent was refused. */
export const SENTENCE_REFUSAL_TEXT: Record<SentenceRefusal, string> = {
  'not-a-sentence': 'Not applied: this expression is a value, and it has no rows to edit.',
  'no-such-row': 'Not applied: the expression changed before this edit landed. Make it again.',
  'no-such-group': 'Not applied: the expression changed before this edit landed. Make it again.',
  'no-such-value': 'Not applied: the expression changed before this edit landed. Make it again.',
  'not-a-condition': 'Not applied: this edit needs a condition, and this row is not one.',
  'not-a-membership': 'Not applied: this edit needs a group membership row, and this is not one.',
  'not-by-ids':
    'Not applied: this row names its groups by name or pattern, and this edit adds or removes a group by id.',
  'not-a-step': 'Not applied: this edit needs a step, and this is not one.',
  'operator-not-offered':
    'Not applied: that operator is not offered for this value here. Choose one from the list.',
  'step-not-offered': 'Not applied: that step is not offered on this kind of expression.',
  'step-does-not-fit': 'Not applied: that step does not apply to this kind of value.',
  'already-innermost': 'Not applied: this step already applies first.',
  'ungroup-none':
    'Not applied: ungrouping a none of group would drop the “none”, and change who the condition matches. Change the group to all of or any of first.',
  'already-first': 'Not applied: this row is already at the top.',
  'already-last': 'Not applied: this row is already at the bottom.',
  'last-group-id':
    'Not applied: a membership row names at least one group. Delete the row to remove the last one.',
  'not-joined': 'Not applied: this value is not joined text, so it has no parts to add or remove.',
  'not-a-fallback': 'Not applied: this value has no fallback to remove.',
  'not-a-list': 'Not applied: this value is not a list.',
  'last-list-item':
    'Not applied: a list keeps at least one value. Delete the row or change its operator instead.',
  'membership-not-offered':
    'Not applied: that kind of group membership is not offered here. Choose one from the list.',
  'dialect-not-written':
    'Not applied: the editor does not yet write this expression language’s syntax.',
};

/**
 * The sentence for any refused intent: the lens's own codes, else the tree
 * edit's or, for an unprintable edit, the printer's (`expressionCopy`).
 *
 * @param refused - The refused intent's result.
 * @returns The sentence.
 */
export function refusalText(refused: Extract<SentenceEditResult, { ok: false }>): string {
  const { reason } = refused;
  if (reason === 'unprintable') return EXPRESSION_REFUSAL_TEXT[refused.print];
  if (reason in SENTENCE_REFUSAL_TEXT) return SENTENCE_REFUSAL_TEXT[reason as SentenceRefusal];
  return EXPRESSION_REFUSAL_TEXT[reason as Exclude<TreeEditRefusal, 'unprintable'>];
}

/**
 * The line after an undo or redo, naming the edit it stepped over when one was recorded.
 *
 * @param direction - Which way the history moved.
 * @param message - The status of the edit undone or redone, if it carried one.
 * @returns "Undid: …" or "Redid: …", or the plain sentence with no message.
 */
export function undoText(direction: 'undo' | 'redo', message?: StatusMessage): string {
  const verb = direction === 'undo' ? 'Undid' : 'Redid';
  return message ? `${verb}: ${statusText(message)}` : `${verb} the last edit`;
}
