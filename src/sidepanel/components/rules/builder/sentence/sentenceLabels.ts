/**
 * @module sidepanel/components/rules/builder/sentence/sentenceLabels
 * @description The sentence editor's interface words: the root line per surface, the ⋯ menus
 * and their disabled reasons, the pickers, the inline warnings, the kept-as-written reasons,
 * the folded tile and the breadcrumb.
 *
 * @remarks
 * - The lens's own status and refusal sentences live in `sentenceCopy`.
 * - Every string asserts or withholds.
 * - Tenant text (an attribute key, a typed value, a group name) is passed in and rendered by
 *   React as text. Nothing here builds markup.
 *
 * @see docs/claims.md
 */
import type { SourceId, Surface } from '../../../../../shared/rules/dialect/catalog';
import type { SentenceRefusal } from '../../../../../shared/rules/builder/sentence/editKit';
import type { GroupMode, MembershipBy } from '../../../../../shared/rules/builder/sentence/types';
import type { IslandReason } from '../../../../../shared/rules/builder/tree/types';
import type { RowSummary } from '../../../../../shared/rules/builder/sentence/summary';
import { pluralize } from '../../../../../shared/utils/plural';
import { MODE_WORDS, rowText } from './sentenceCopy';

/** How a surface's sentence opens: the root line's words and the section's eyebrow. */
export interface SurfacePresentation {
  /** The words before the root's mode select: "Users who match". */
  readonly rootPhrase: string;
  /** The eyebrow above the editor; a mapping names its target after it. */
  readonly eyebrow: string;
}

/** Each surface's presentation, keyed by `Surface`. */
export const SURFACE_PRESENTATION: Record<Surface, SurfacePresentation> = {
  groupRule: { rootPhrase: 'Users who match', eyebrow: 'Condition' },
  profileMapping: { rootPhrase: 'If the user matches', eyebrow: 'Value' },
  appSignIn: { rootPhrase: 'Sign-ins that match', eyebrow: 'Custom expression' },
  accountManagement: { rootPhrase: 'Account requests that match', eyebrow: 'Custom expression' },
};

/**
 * The eyebrow for a surface: "Condition", or "Value · appuser.username" when a
 * mapping names its target.
 *
 * @param surface - The surface.
 * @param target - The attribute a mapping writes. **Untrusted.**
 * @returns The words.
 */
export function eyebrowText(surface: Surface, target?: string): string {
  const { eyebrow } = SURFACE_PRESENTATION[surface];
  return target ? `${eyebrow} · ${target}` : eyebrow;
}

/** A group's mode select options. */
export const MODE_OPTIONS: { value: GroupMode; label: string }[] = (
  ['all', 'any', 'none'] as const
).map((mode) => ({ value: mode, label: mode }));

/** A profile mapping's two value rows. */
export const MAPPING_ROW_LABEL = { use: 'Use', otherwise: 'Otherwise use' } as const;

/** The membership kind select, after "Member of". */
export const MEMBERSHIP_KIND_LABEL: Record<MembershipBy, string> = {
  ids: 'these groups',
  name: 'the group named',
  anyName: 'any group named',
  nameStartsWith: 'a group whose name starts with',
  nameContains: 'a group whose name contains',
  nameRegex: 'a group whose name matches',
};

/** Where a source's attributes come from, for the unknown-attribute warning. */
const PROFILE_OF: Record<SourceId, string> = {
  user: 'the default user profile',
  appuser: 'this app’s user profile',
  app: 'this app',
  source: 'the profile source',
  security: 'the sign-in’s risk signals',
  device: 'the signing-in device',
  session: 'the session',
  accessRequest: 'the account management request',
};

/** Inline warnings under a condition row. */
export const ROW_WARNING = {
  unknownAttribute: (attribute: string, source: SourceId) =>
    `“${attribute}” isn’t on ${PROFILE_OF[source]}.`,
  chooseAnother: 'Choose another attribute',
  noSubject: 'Choose what to test to finish this condition.',
  choose: 'Choose',
} as const;

/**
 * Why text is kept as written, after "Kept as written": the island reasons worded for the row.
 */
export const KEPT_REASON_TEXT: Record<IslandReason, string> = {
  unparseable: 'This text does not parse, so Visual has nothing to show.',
  empty: 'There is nothing here yet.',
  'unknown-identifier': 'Names something that is not an attribute, a value or a known function.',
  'unknown-function': 'Calls a function Visual does not know.',
  'unknown-internal-property': 'Reads an internal property this kind of expression does not have.',
  'outside-sources': 'Reads from a source this kind of expression does not offer.',
  'unsupported-member': 'Reads a nested or computed attribute path, which Visual can’t show.',
  sequence: 'Is a run of expressions separated by commas or spaces, which Visual can’t show.',
  'matches-operator':
    'Uses Okta’s deprecated matches operator, which Visual can’t show and this panel does not evaluate.',
  arithmetic: 'Uses arithmetic, which Visual can’t show.',
  'other-syntax': 'Uses syntax Visual can’t show.',
  'unknown-context-attribute':
    'Reads a sign-in context attribute Okta’s Identity Engine reference does not list.',
  'receiver-type-unknown':
    'Calls contains on a value of unknown type; contains tests text one way and a list another.',
  'string-ordering':
    'Orders text with <, > or the like, which Okta compares as literal strings, not as quantities.',
  'collection-operation':
    'Uses a SpEL projection or selection over a list, which Visual can’t show.',
  'safe-navigation':
    'Uses safe navigation, which yields no value instead of failing; Visual can’t show it.',
  'not-spel': 'Is JavaScript syntax Okta expressions do not have, so Okta would reject it.',
  'membership-criteria': 'Tests group membership with criteria Visual can’t show.',
};

/** The kept row's words. */
export const KEPT_TEXT = {
  lead: 'Kept as written.',
  editInText: 'Edit in Text',
} as const;

/** Menu item words. */
export const MENU_LABEL = {
  ignoreCase: 'Ignore case',
  ignoreCaseHint: 'adds lower case',
  changeTo: (words: string) => `Change to “${words}”`,
  negate: 'Negate',
  negateHint: 'wraps in “none of”',
  groupWithNext: 'Group with next',
  ungroup: 'Ungroup',
  moveUp: 'Move up',
  moveUpHint: 'Alt ↑',
  moveDown: 'Move down',
  moveDownHint: 'Alt ↓',
  moveOut: (mode: GroupMode) => `Move out of “${MODE_WORDS[mode]}”`,
  moveOutOfGroup: 'Move out of this group',
  duplicate: 'Duplicate',
  duplicateGroup: 'Duplicate group',
  delete: 'Delete',
  deleteHint: 'Del',
  deleteGroup: 'Delete group',
  inside: (count: number) => `${count} inside`,
} as const;

/** Why a menu item is disabled, keyed by the lens's refusal codes and the editor's own. */
export const MENU_REASON: Partial<Record<SentenceRefusal, string>> & {
  readonly notText: string;
  readonly topLevel: string;
  readonly nothingBelow: string;
} = {
  'already-first': 'Already first',
  'already-last': 'Already last',
  'ungroup-none': 'Change to all or any first. Ungrouping “none of” would change what it means.',
  notText: 'Only for text comparisons',
  topLevel: 'Already at the top level',
  nothingBelow: 'Nothing below to group with',
};

/** A row's ⋯ button name. */
export const moreActionsFor = (row: RowSummary): string => `More actions for “${rowText(row)}”`;

/** The "+ Add condition" picker. */
export const ADD_TEXT = {
  button: '+ Add condition',
  title: 'Add a condition',
  search: 'Search attributes, groups or tests',
  searchLabel: 'Search attributes, groups or tests',
  attributes: 'Attributes',
  groups: 'Groups',
  groupsMeta: 'member of',
  groupName: 'Group name',
  nameWith: (words: string, query: string) => `Member of a group whose name ${words} “${query}”`,
  tests: 'Tests',
  structure: 'Structure',
  noneOf: 'Group: none of…',
  notOffered: 'Not offered here',
  timeFunctions: 'Time functions',
  timeReason: 'Visual doesn’t know their arguments yet. Write them in Text.',
  appUser: 'App user attributes (appuser.*)',
  appUserReason: 'Only in profile mappings.',
  membershipKinds: 'Member of',
  kind: (by: MembershipBy) =>
    by === 'ids'
      ? 'A group chosen from the org…'
      : `A group whose name ${NAME_KIND_WORDS[by] ?? ''}…`,
  kindPrompt: (by: MembershipBy) =>
    by === 'ids'
      ? 'Type a group’s name to search the org’s groups.'
      : `Type the text a group’s name ${NAME_KIND_WORDS[by] ?? ''}.`,
  kindSearch: (by: MembershipBy) =>
    by === 'ids' ? 'Search groups' : `Group name ${NAME_KIND_WORDS[by] ?? ''}…`,
  kindBack: '‹ All group options',
  groupPickReason: 'Connect to an Okta tab to search groups.',
  tabsLabel: 'Kinds of condition',
  nothing: (query: string) => `Nothing matches “${query}”.`,
  searching: 'Searching groups…',
  searchFailed: 'Group search did not answer. Try again, or add the group in Text.',
} as const;

/** The picker's category tabs, in order. */
export const ADD_TABS = [
  {
    key: 'attributes',
    icon: 'user-list',
    label: 'Attributes',
    tooltip: 'Conditions on a user attribute',
  },
  { key: 'groups', icon: 'users', label: 'Groups', tooltip: 'Group membership' },
  {
    key: 'tests',
    icon: 'filter',
    label: 'Tests',
    tooltip: 'Start from a test, then pick the attribute',
  },
  { key: 'structure', icon: 'list', label: 'Structure', tooltip: 'Nest conditions' },
] as const;

/** A key of {@link ADD_TABS}. */
export type AddTab = (typeof ADD_TABS)[number]['key'];

/** The "Group name" options' words, by membership kind. */
export const NAME_KIND_WORDS: Partial<Record<MembershipBy, string>> = {
  nameStartsWith: 'starts with',
  nameContains: 'contains',
  name: 'is',
};

/** The Tests section: each opens a row with its operator and no subject yet. */
export const TEST_LABEL = {
  contains: 'Text contains…',
  startsWith: 'Text starts with…',
  endsWith: 'Text ends with…',
  oneOf: 'Is one of a list…',
  includes: 'List includes…',
  isEmpty: 'List is empty',
} as const;

/** The value picker. */
export const VALUE_TEXT = {
  subjectTitle: 'Choose what to test',
  valueTitle: 'Choose a value',
  subjectSearch: 'Search attributes',
  valueSearch: 'Type text, or search attributes',
  useAsTyped: 'Use as typed',
  asText: (query: string) => `Use “${query}” as text`,
  asNumber: (query: string) => `Use the number ${query}`,
  attributes: 'Attributes',
  steps: 'Add a function step',
  listItem: 'List item…',
  combine: 'Combine',
  join: 'Join with more text',
  fallback: 'If not set, use another value',
  remove: 'Remove',
  removePart: 'Remove this part',
  removeFallback: 'Remove the fallback',
  chooseAttribute: 'Choose an attribute',
  chooseValue: 'Choose a value',
  changeAttribute: (label: string) => `Change attribute ${label}`,
  openValue: (label: string) => `More choices for ${label}`,
  addPart: '+ part',
  addValue: '+ value',
  fallbackSep: 'if not set, use',
  removeItem: (value: string) => `Remove ${value === '' ? 'empty value' : `“${value}”`}`,
  editAsText: 'Open in Text to edit',
} as const;

/** The step picker. */
export const STEP_TEXT = {
  title: (label: string, fn: string) => `Step: ${label} · ${fn}`,
  earlier: 'Apply this step earlier',
  earlierReason: 'This step already applies first.',
  remove: 'Remove this step',
} as const;

/** The membership row. */
export const MEMBERSHIP_TEXT = {
  memberOf: 'Member of',
  memberOfAny: 'Member of any of',
  kindLabel: 'Match groups by',
  addGroup: '+ Group',
  addGroupTitle: 'Add a group',
  searchGroups: 'Search groups by name',
  removeGroup: (name: string) => `Remove ${name}`,
  noName: 'No name is loaded for this group id.',
  nameLabel: 'Group name',
  noSearch: 'Group search is not available here. Add the group id in Text.',
} as const;

/** The folded tile and the focused view. */
export const FOLD_TEXT = {
  summary: (mode: GroupMode, count: number) =>
    `${MODE_WORDS[mode]} ${pluralize(count, 'condition')}`,
  more: (count: number) => `${count} more`,
  open: 'Open',
  openName: (mode: GroupMode, count: number) =>
    `Open the ${MODE_WORDS[mode]} group of ${pluralize(count, 'condition')}`,
  path: 'Group path',
  whole: 'Whole condition',
  match: 'Match',
} as const;

/** The operator select's name, and the editor's other fixed words. */
export const SENTENCE_TEXT = {
  operator: 'Operator',
  mode: 'Match',
  of: 'of:',
  value: 'Value',
  subject: 'Subject',
  comparedWith: 'Compared with',
  discardPending: 'Discard this condition',
  keyboardHelp:
    'Alt+↑ and Alt+↓ move the focused row. Delete removes it. Each row’s ⋯ menu has every other action.',
  noValueYet: 'There is no value yet. Choose one below.',
} as const;
