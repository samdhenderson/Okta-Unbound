/**
 * @module sidepanel/components/rules/builder/sentence/addOptions
 * @description The "+ Add condition" picker's sections: attributes, groups
 * from the org's search, group name tests while typing, the Tests that start a
 * row with no subject yet, Structure, and what is not offered here with why.
 *
 * What is offered follows the lens's availability (`sentence/availability`):
 * a test whose function is pending verification (`String.endsWith`), or a
 * membership kind whose is (`isMemberOfAnyGroupName`), is not listed.
 */
import type { PopoverSection } from '../../../shared';
import { SURFACES } from '../../../../../shared/rules/dialect/catalog';
import {
  offeredMemberships,
  operatorOffered,
  type OfferContext,
} from '../../../../../shared/rules/builder/sentence/availability';
import type { MembershipBy, OperatorId } from '../../../../../shared/rules/builder/sentence/types';
import type { GroupHit } from '../../RuleTargetPicker';
import { choiceMatches, choicePath, type AttributeChoice } from './attributeChoices';
import { ADD_TEXT, NAME_KIND_WORDS, TEST_LABEL } from './sentenceLabels';

/** The org's group search, as the picker sees it. */
export type GroupSearchState =
  | { readonly status: 'idle' }
  | { readonly status: 'searching' }
  | { readonly status: 'failed' }
  | { readonly status: 'done'; readonly hits: readonly GroupHit[] };

/** What the add picker's options do. */
export interface AddHandlers {
  /** Add a condition on an attribute. */
  onAttribute: (choice: AttributeChoice) => void;
  /** Add a membership row for a group. */
  onGroup: (hit: GroupHit) => void;
  /** Add a membership row by a name test. */
  onGroupName: (by: MembershipBy, name: string) => void;
  /** Start a row with a test and no subject yet. */
  onTest: (operator: OperatorId) => void;
  /** Start a `none of` group around a row with no subject yet. */
  onNoneOf: () => void;
}

/** What the add picker's sections are built from. */
export interface AddInput {
  /** The search as typed. **Untrusted.** */
  readonly query: string;
  readonly choices: readonly AttributeChoice[];
  readonly offer: OfferContext;
  /** The group search's answer for the query; absent when there is no search. */
  readonly groups?: GroupSearchState;
  readonly handlers: AddHandlers;
}

/** The Tests, in the handoff's order. */
const TESTS: readonly (keyof typeof TEST_LABEL)[] = [
  'contains',
  'startsWith',
  'endsWith',
  'oneOf',
  'includes',
  'isEmpty',
];

/** The name tests offered while typing, in order. */
const NAME_KINDS: readonly MembershipBy[] = ['nameStartsWith', 'nameContains', 'name'];

/** The groups section's options: the search's hits, once it has answered. */
function groupOptions(groups: GroupSearchState | undefined, onGroup: AddHandlers['onGroup']) {
  if (groups?.status !== 'done') return [];
  return groups.hits.map((hit) => ({
    id: `group-${hit.id}`,
    label: hit.name,
    meta: ADD_TEXT.groupsMeta,
    onSelect: () => onGroup(hit),
  }));
}

/**
 * Where the group search stands, for the picker's footer: searching, or that
 * it failed. `null` while idle or answered.
 *
 * @param groups - The search's state.
 * @returns The words, or `null`.
 */
export function groupSearchText(groups: GroupSearchState | undefined): string | null {
  if (groups?.status === 'searching') return ADD_TEXT.searching;
  if (groups?.status === 'failed') return ADD_TEXT.searchFailed;
  return null;
}

/**
 * The add picker's sections.
 *
 * @param input - See {@link AddInput}.
 * @returns The sections, in the handoff's order.
 */
export function addSections({
  query,
  choices,
  offer,
  groups,
  handlers,
}: AddInput): PopoverSection[] {
  const typed = query.trim();
  const q = typed.toLowerCase();
  const match = (...texts: string[]) => !q || texts.some((text) => text.toLowerCase().includes(q));
  const memberships = offeredMemberships(offer);
  const sources: readonly string[] = SURFACES[offer.surface].sources;

  return [
    {
      id: 'attributes',
      title: ADD_TEXT.attributes,
      options: choices
        .filter((choice) => choiceMatches(choice, q))
        .map((choice) => ({
          id: `attr-${choicePath(choice)}`,
          label: choice.title ?? choice.name,
          meta: choicePath(choice),
          metaMono: true,
          onSelect: () => handlers.onAttribute(choice),
        })),
    },
    {
      id: 'groups',
      title: ADD_TEXT.groups,
      options: memberships.includes('ids') ? groupOptions(groups, handlers.onGroup) : [],
    },
    {
      id: 'group-name',
      title: ADD_TEXT.groupName,
      options: typed
        ? NAME_KINDS.filter((by) => memberships.includes(by)).map((by) => ({
            id: `name-${by}`,
            label: ADD_TEXT.nameWith(NAME_KIND_WORDS[by] ?? '', typed),
            onSelect: () => handlers.onGroupName(by, typed),
          }))
        : [],
    },
    {
      id: 'tests',
      title: ADD_TEXT.tests,
      options: TESTS.filter((op) => operatorOffered(op, offer) && match(TEST_LABEL[op])).map(
        (op) => ({ id: `test-${op}`, label: TEST_LABEL[op], onSelect: () => handlers.onTest(op) }),
      ),
    },
    {
      id: 'structure',
      title: ADD_TEXT.structure,
      options: match(ADD_TEXT.noneOf, 'group')
        ? [{ id: 'none-of', label: ADD_TEXT.noneOf, onSelect: handlers.onNoneOf }]
        : [],
    },
    {
      id: 'not-offered',
      title: ADD_TEXT.notOffered,
      options: [
        { id: 'time', label: ADD_TEXT.timeFunctions, reason: ADD_TEXT.timeReason, shown: true },
        {
          id: 'appuser',
          label: ADD_TEXT.appUser,
          reason: ADD_TEXT.appUserReason,
          shown: !sources.includes('appuser'),
        },
      ]
        .filter((option) => option.shown && match(option.label))
        .map(({ id, label, reason }) => ({
          id,
          label,
          disabledReason: reason,
          onSelect: () => undefined,
        })),
    },
  ];
}
