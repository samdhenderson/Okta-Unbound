/**
 * @module sidepanel/components/rules/builder/expression/expressionCopy
 * @description Every word the expression editor shows, keyed by the codes the tree, the
 * catalog and the edits carry.
 *
 * @remarks
 * - Covers function and parameter labels, operator readings, the reason each island is kept
 *   as written, and the sentence for each refused edit.
 * - A decision never reads this copy; it reads the codes.
 * - Each sentence asserts or withholds: an island says why the editor keeps the text as
 *   written, a refusal says the edit was not applied and why. None guesses what the admin
 *   meant.
 * - Nothing here is specific to group rules. A surface decides what is offered, and this
 *   module only names it.
 *
 * @see docs/claims.md
 */
import type { ComparisonOperator } from '../../../../../shared/rules/clauseShape';
import type {
  CatalogName,
  CatalogValueType,
  FunctionCategory,
  ParamLabel,
  SourceId,
} from '../../../../../shared/rules/dialect/catalog';
import type { TreeEditRefusal } from '../../../../../shared/rules/builder/tree/editKit';
import type { TreePrintRefusal } from '../../../../../shared/rules/builder/tree/print';
import type { GroupKind, IslandReason } from '../../../../../shared/rules/builder/tree/types';

/**
 * Every code an expression edit can be refused with: the edit engine's own, and the
 * printer's (an `unprintable` edit carries one).
 */
export type ExpressionRefusalCode = Exclude<TreeEditRefusal, 'unprintable'> | TreePrintRefusal;

/** Refusal code → the sentence shown under the block the edit was refused on. */
export const EXPRESSION_REFUSAL_TEXT: Record<ExpressionRefusalCode, string> = {
  unparseable: 'Not applied: the expression does not parse, so it has no blocks to edit.',
  'no-such-node': 'Not applied: the expression changed before this edit landed. Make it again.',
  'not-a-group': 'Not applied: this edit needs an All or Any group, and this is not one.',
  'not-a-call': 'Not applied: this edit needs a function call, and this is not one.',
  'not-a-concat': 'Not applied: this edit needs joined text, and this is not it.',
  'index-out-of-range': 'Not applied: that position is outside this block.',
  'nothing-to-join':
    'Not applied: All and Any join two or more conditions, and this group has one.',
  'not-negatable': 'Not applied: the whole expression has no single block to negate.',
  'not-siblings': 'Not applied: only blocks side by side in one group can be grouped.',
  'too-few-to-wrap': 'Not applied: a group needs at least two blocks, and there is no next block.',
  'no-parent-group': 'Not applied: this block has no enclosing group to move into.',
  'not-a-sibling-group': 'Not applied: the block beside this one is not a group.',
  'not-removable':
    'Not applied: this slot cannot be empty. Replace its value instead of deleting it.',
  'cannot-move': 'Not applied: there is no block on that side to swap with.',
  'unknown-function': 'Not applied: the editor does not know that function.',
  'unpinned-function':
    'Not applied: that function’s arguments are not known, so it is not offered.',
  'refused-on-surface': 'Not applied: this kind of expression does not allow that function.',
  'no-group-ids': 'Not applied: a membership check needs at least one group.',
  'not-case-foldable':
    'Not applied: ignore case applies to text compared with or tested against a text value, and this is not one.',
  'not-joinable':
    'Not applied: this is a value inside a block, and only a condition can be joined with and or or.',
  'into-itself': 'Not applied: a group cannot be moved inside itself.',
  'would-not-parse': 'Not applied: the edit would leave text that does not parse.',
  'non-finite': 'Not applied: the value must be a finite number.',
  'negative-zero': 'Not applied: -0 reads back as 0. Use 0.',
  'group-too-small': 'Not applied: a group needs at least two blocks.',
  'concat-too-small': 'Not applied: joined text needs at least two parts.',
  'bad-callee': 'Not applied: that function name has no spelling an expression can use.',
  'source-not-offered': 'Not applied: this kind of expression cannot read from that source.',
  'unknown-internal-property':
    'Not applied: this kind of expression does not declare that property.',
  'text-unparseable': 'Not applied: the text kept as written does not parse.',
  'no-dialect-spelling': 'Not applied: this kind of expression has no way to write that.',
  'no-round-trip': 'Not applied: the result would not read back exactly as written.',
};

/** Island reason → the sentence under "Kept as written". */
export const ISLAND_REASON_TEXT: Record<IslandReason, string> = {
  unparseable: 'This expression does not parse, so the editor has no blocks to show.',
  empty: 'There is no expression yet.',
  'unknown-identifier':
    'This names something that is not an attribute, a value or a function the editor knows.',
  'unknown-function': 'This calls a function the editor does not know.',
  'unknown-internal-property':
    'This reads an internal property this kind of expression does not declare.',
  'outside-sources': 'This reads from a source this kind of expression does not offer.',
  'unsupported-member':
    'This reads a nested or computed attribute path, which the editor does not model as a block.',
  sequence:
    'This is a run of expressions separated by commas or spaces, which the editor does not model.',
  'matches-operator':
    'This uses Okta’s deprecated matches operator, which the editor does not model and this panel does not evaluate.',
  arithmetic: 'This uses arithmetic, which the editor does not model as a block.',
  'other-syntax': 'The editor does not model this syntax as a block.',
  'unknown-context-attribute':
    'This reads a sign-in context attribute Okta’s Identity Engine reference does not list.',
  'receiver-type-unknown':
    'This calls contains on a value of unknown type, and contains tests text one way and a list another.',
  'string-ordering':
    'This orders text with <, > or the like, which Okta compares as literal strings, so no quantity is stated.',
  'collection-operation':
    'This uses a SpEL projection or selection over a list, which the editor does not model as a block.',
  'safe-navigation':
    'This uses safe navigation, which yields no value instead of failing; the editor does not model it as a block.',
  'not-spel':
    'This is JavaScript syntax that Okta expressions do not have, so Okta would reject it.',
  'membership-criteria':
    'This tests group membership with criteria the editor does not model as a block.',
};

/** Catalog entry → its plain-English name, shown over the Okta name. */
export const FUNCTION_LABEL: Record<CatalogName, string> = {
  'String.toLowerCase': 'Lower case',
  'String.toUpperCase': 'Upper case',
  'String.removeSpaces': 'Remove spaces',
  'String.substringAfter': 'Part after',
  'String.substringBefore': 'Part before',
  'String.len': 'Length',
  'String.stringContains': 'Contains',
  'String.startsWith': 'Starts with',
  'String.endsWith': 'Ends with',
  'Arrays.contains': 'List contains',
  'Arrays.isEmpty': 'List is empty',
  isMemberOfGroup: 'Member of group',
  isMemberOfAnyGroup: 'Member of any group',
  isMemberOfGroupName: 'Member of the group named',
  isMemberOfAnyGroupName: 'Member of any group named',
  isMemberOfGroupNameStartsWith: 'Member of a group whose name starts with',
  isMemberOfGroupNameContains: 'Member of a group whose name contains',
  isMemberOfGroupNameRegex: 'Member of a group whose name matches',
  'String.stringSwitch': 'Switch on text',
  'String.substring': 'Substring',
  'String.replace': 'Replace',
  'String.append': 'Append',
  'String.join': 'Join with a separator',
  'Arrays.size': 'List size',
  'Arrays.toCsvString': 'List as text',
  'Arrays.get': 'List item',
  'Time.*': 'Time functions',
  'Convert.*': 'Conversion functions',
  Instant: 'Instant',
  DateTime: 'DateTime',
  'String.replaceFirst': 'Replace first',
  'Arrays.add': 'Add to list',
  'Arrays.remove': 'Remove from list',
  'Arrays.clear': 'Empty list',
  'Groups.*': 'Group-claim functions',
  'Arrays.flatten': 'Flatten list',
  'Version.greaterThan': 'Version is later than',
  'Version.lessThan': 'Version is earlier than',
  'Within.days': 'Is within days of now',
  'Within.hours': 'Is within hours of now',
  'Within.minutes': 'Is within minutes of now',
  'Within.seconds': 'Is within seconds of now',
  isMemberOfCriteria: 'Member of a group matching criteria',
  getGroupsCriteria: 'Groups matching criteria',
};

/** Parameter label code → the label over its argument slot. */
export const PARAM_LABEL: Record<ParamLabel, string> = {
  text: 'Text',
  search: 'Search for',
  prefix: 'Prefix',
  suffix: 'Suffix',
  separator: 'Separator',
  target: 'Find',
  replacement: 'Replace with',
  start: 'Start',
  end: 'End',
  input: 'Input',
  default: 'Otherwise',
  key: 'When',
  value: 'Then',
  list: 'List',
  item: 'Item',
  position: 'Position, counting from 0',
  groupId: 'Group',
  groupName: 'Group name',
  namePrefix: 'Name starts with',
  nameFragment: 'Name contains',
  version: 'Version',
  time: 'Date and time',
  amount: 'How many',
  namePattern: 'Name pattern',
};

/** Function category → its heading in the function picker. */
export const CATEGORY_LABEL: Record<FunctionCategory, string> = {
  text: 'Text',
  lists: 'Lists',
  membership: 'Group membership',
  status: 'Status',
  conversion: 'Conversion',
  time: 'Time',
};

/** Comparison operator → its reading in the operator select. */
export const OPERATOR_LABEL: Record<ComparisonOperator, string> = {
  eq: 'is',
  ne: 'is not',
  lt: 'is less than',
  lte: 'is at most',
  gt: 'is greater than',
  gte: 'is at least',
};

/**
 * A presence check the operator select offers beside the comparisons: `set`
 * writes `!= null`, `unset` writes `== null`. An absent attribute is `null`, and
 * `==`/`!=` are null-safe, so both read exactly as labelled.
 */
export type PresenceCheck = 'set' | 'unset';

/** Presence check → its reading in the operator select. */
export const PRESENCE_LABEL: Record<PresenceCheck, string> = {
  set: 'is set',
  unset: 'is not set',
};

/**
 * How a new condition is built: an attribute compared with a value, a test
 * function, or a membership check by group.
 */
export type ConditionKind = 'compare' | 'test' | 'membership';

/** Condition kind → its label in the new-condition panel. */
export const CONDITION_KIND_LABEL: Record<ConditionKind, string> = {
  compare: 'Compare an attribute',
  test: 'Test with a function',
  membership: 'Group membership',
};

/** Connective → the switch's two labels. */
export const CONNECTIVE_LABEL: Record<GroupKind, string> = { all: 'All', any: 'Any' };

/** Connective → the chip printed between two of a group's blocks. */
export const CONNECTIVE_JOIN: Record<GroupKind, string> = { all: 'AND', any: 'OR' };

/** Connective → the visible label of a group's add button (**+ And**, **+ Or**). */
export const JOIN_BUTTON_LABEL: Record<GroupKind, string> = { all: 'And', any: 'Or' };

/** Connective → the add button's accessible name. */
export const JOIN_BUTTON_NAME: Record<GroupKind, string> = {
  all: 'And: add a condition',
  any: 'Or: add a condition',
};

/** Connective → the accessible name of the panel a join opens. */
export const JOIN_PANEL_NAME: Record<GroupKind, string> = {
  all: 'New condition joined by and',
  any: 'New condition joined by or',
};

/**
 * Connective → the label of the block action that groups a block with the one
 * after it under that connective.
 */
export const WRAP_NEXT_LABEL: Record<GroupKind, string> = {
  all: 'And with the next block',
  any: 'Or with the next block',
};

/** Connective → how a group names itself to a screen reader. */
export const GROUP_NAME: Record<GroupKind, string> = {
  all: 'All of these conditions',
  any: 'Any of these conditions',
};

/** Source → its tab label in the attribute picker. */
export const SOURCE_LABEL: Record<SourceId, string> = {
  user: 'User',
  appuser: 'App user',
  app: 'App',
  source: 'Source',
  security: 'Sign-in risk',
  device: 'Device',
  session: 'Session',
  accessRequest: 'Account request',
};

/** A typed value's kind, for a slot that takes any scalar. */
export type ValueKind = 'string' | 'number' | 'boolean';

/** Value kind → its label in the value entry. */
export const VALUE_KIND_LABEL: Record<ValueKind, string> = {
  string: 'Text',
  number: 'Number',
  boolean: 'True or false',
};

/** What a value slot can be switched to. `join` is text joined with `+`. */
export type SlotKind = 'attribute' | 'value' | 'function' | 'list' | 'join';

/** Slot kind → its label in a slot's kind choice. `value` is named by the slot's type instead. */
export const SLOT_KIND_LABEL: Record<Exclude<SlotKind, 'value'>, string> = {
  attribute: 'Attribute',
  function: 'Function',
  list: 'List',
  join: 'Join text',
};

/**
 * The type a slot takes → what its typed-value kind is called: **Text** in a text
 * slot, **Number** in a number slot, and **Value** where the slot takes any scalar.
 */
export const VALUE_SLOT_LABEL: Record<CatalogValueType, string> = {
  string: 'Text',
  number: 'Number',
  boolean: 'True or false',
  array: 'Value',
  any: 'Value',
};

/**
 * A slot kind's label in a slot that takes `expected`.
 *
 * @param expected - The type the slot takes.
 * @returns The pill's label.
 */
export function slotKindLabel(kind: SlotKind, expected: CatalogValueType): string {
  return kind === 'value' ? VALUE_SLOT_LABEL[expected] : SLOT_KIND_LABEL[kind];
}

/**
 * What a comparison with a boolean says about a user with no value for the
 * attribute: an absent attribute is `null`, and `==`/`!=` are
 * null-safe. `!` over `null` throws in SpEL and Okta reports nothing, so the
 * user is not matched.
 */
export type UnsetNoteCode = 'matches-unset' | 'misses-unset' | 'errors-unset';

/** Unset-attribute note → the line under the block. */
export const UNSET_NOTE: Record<UnsetNoteCode, string> = {
  'matches-unset': 'Also matches users where this is not set.',
  'misses-unset': 'Does not match users where this is not set.',
  'errors-unset':
    'Okta can’t evaluate this for users where this is not set, so it does not match them.',
};

/** Move direction → the word a part's move control ends in (**Move Part 2 earlier**). */
export const MOVE_PART_WORD: Record<'up' | 'down', string> = { up: 'earlier', down: 'later' };

/** Fixed sentences: empty states, notes and explanations. */
export const EXPRESSION_TEXT = {
  noConditions: 'No conditions yet. Add one to start.',
  keptAsWritten: 'Kept as written',
  collapsedGroup: 'This group sits deeper than the editor indents. Open it to edit it here.',
  noAttributes:
    'The profile schema has not loaded, so no attributes are listed. Type a name to use it.',
  noAttributeMatch: 'No attribute matches this search.',
  noFunctionMatch: 'No function matches this search.',
  noFunctionsForSlot: 'No function returns a value this slot takes.',
  notOfferedPrefix: 'Not offered: ',
  noGroupSearch: 'Group search is not connected, so groups cannot be added here.',
  keyboardHelp:
    'Focus a block, then press Alt with the up or down arrow to move it, or Delete to remove it.',
  internalProperty: 'Internal property',
  concatNote:
    'Puts the parts end to end, with nothing between them. Add a part holding a space to separate two names.',
} as const;

/** A structural block action (`blockActions`) → its button label. */
export const BLOCK_ACTION_LABEL = {
  'move-up': 'Move up',
  'move-down': 'Move down',
  'into-above': 'Move into the group above',
  'into-below': 'Move into the group below',
  'move-out': 'Move out of this group',
  'join-all': 'And with…',
  'join-any': 'Or with…',
  unwrap: 'Unwrap this group',
} as const;

/**
 * The join actions' accessible names: distinct from **And with the next block**
 * beside them, which groups two existing blocks rather than adding one.
 */
export const JOIN_ACTION_NAME = {
  'join-all': 'And with a new condition',
  'join-any': 'Or with a new condition',
} as const;

/** The negate action's label, by whether the block is negated now. */
export const NEGATE_LABEL = { add: 'Add NOT', remove: 'Remove NOT' } as const;

/** Block kind → the word its accessible name starts with. */
export const BLOCK_KIND_NAME = {
  group: 'Group',
  compare: 'Condition',
  membership: 'Group membership',
  test: 'Test',
  value: 'Value',
  island: 'Kept as written',
  conditional: 'If, then, otherwise',
  index: 'List item',
  elvis: 'Use, otherwise use',
  concat: 'Join text',
  not: 'NOT',
} as const;

/** Labels on controls and slots. */
export const EXPRESSION_LABEL = {
  addCondition: 'Condition',
  addConditionName: 'Add condition',
  newCondition: 'New condition',
  match: 'Match',
  ofThese: 'of these',
  not: 'NOT',
  moreActions: 'More actions for',
  deleteBlock: 'Delete',
  changeFunction: 'Change function',
  editAsText: 'Edit as text',
  openGroup: 'Open group',
  wholeExpression: 'Whole expression',
  level: 'Level',
  groupPath: 'Group path',
  cancel: 'Cancel',
  apply: 'Use value',
  addItem: 'Add item',
  addPart: 'Add part',
  removePart: 'Remove',
  movePart: 'Move',
  part: 'Part',
  partsList: 'Parts',
  concatTitle: 'Join text',
  removeItem: 'Remove item',
  addArgument: 'Add',
  removeArgument: 'Remove',
  addGroupToMembership: 'Add a group',
  removeGroup: 'Remove group',
  groupsList: 'Groups',
  argumentsList: 'Arguments',
  itemsList: 'Items',
  searchAttributes: 'Search attributes',
  searchFunctions: 'Search functions',
  source: 'Source',
  operator: 'Comparison',
  ignoreCase: 'Ignore case',
  conditionKind: 'Kind of condition',
  testFor: 'Pick the test the new condition runs',
  testSubjectFor: 'Pick the attribute the test reads',
  valueType: 'Value type',
  startList: 'Start an empty list',
  useTyped: 'Use',
  slotKind: 'Slot holds',
  pickAttribute: 'Pick an attribute for',
  pickFunction: 'Pick a function for',
  typeValue: 'Type a value for',
  ifLabel: 'If',
  thenLabel: 'Then',
  otherwiseLabel: 'Otherwise',
  indexList: 'From the list',
  indexPosition: 'Item at position, counting from 0',
  elvisValue: 'Use',
  elvisFallback: 'Otherwise, when that is empty or has no value, use',
  operand: 'Value',
  rightOperand: 'Compared with',
  conditionFor: 'Pick the attribute the new condition reads',
  membershipFor: 'Pick a group',
  pickedGroups: 'Picked groups',
  addPickedGroups: 'Add',
  addPickedGroupsName: 'Add the picked groups',
} as const;

/**
 * The text a block's accessible name quotes, cut to a readable length. Counted in
 * code points so no character is split.
 */
export const BLOCK_NAME_MAX_CHARS = 120;
