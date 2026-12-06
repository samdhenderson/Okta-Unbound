/**
 * @module sidepanel/components/rules/builder/sentence/addOptions
 * @description Builds the sections of the "+ Add condition" picker: attributes, groups from the
 * org's search, group name tests while typing, the Tests that start a row with no subject yet,
 * Structure, and what is not offered here with why.
 *
 * @remarks
 * - What is offered follows the lens's availability (`sentence/availability`). A test whose
 *   function is pending verification (`String.endsWith`), or a membership kind whose is
 *   (`isMemberOfAnyGroupName`), is not listed.
 * - A typed query reads every category tab at once. Browsing reads only the tab showing.
 * - Once a membership kind is chosen, the picker lists only that kind's group or name section.
 *
 * @see docs/rule-builder.md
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
import { ADD_TEXT, NAME_KIND_WORDS, TEST_LABEL, type AddTab } from './sentenceLabels';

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
  /** Choose a kind of membership; the picker then collects its group or name. */
  onMode: (by: MembershipBy) => void;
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
  /** The category tab showing; with a typed query every tab's matches show at once. */
  readonly tab: AddTab;
  /** The membership kind being filled in, or `null`. */
  readonly mode: MembershipBy | null;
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

/** The membership kinds the Groups tab lists, in order. */
const KIND_ORDER: readonly MembershipBy[] = ['ids', 'nameStartsWith', 'nameContains', 'name'];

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
  tab,
  mode,
  handlers,
}: AddInput): PopoverSection[] {
  const typed = query.trim();
  const q = typed.toLowerCase();
  const match = (...texts: string[]) => !q || texts.some((text) => text.toLowerCase().includes(q));
  const memberships = offeredMemberships(offer);
  const sources: readonly string[] = SURFACES[offer.surface].sources;

  const tabbed: readonly (PopoverSection & { readonly tab: AddTab })[] = [
    {
      tab: 'attributes',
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
      tab: 'groups',
      id: 'membership-kinds',
      title: ADD_TEXT.membershipKinds,
      options: KIND_ORDER.filter((by) => memberships.includes(by) && !typed).map((by) => ({
        id: `kind-${by}`,
        label: ADD_TEXT.kind(by),
        // The org's groups need the connected tab's search; the name tests do not.
        disabledReason: by === 'ids' && !groups ? ADD_TEXT.groupPickReason : undefined,
        onSelect: () => handlers.onMode(by),
      })),
    },
    {
      tab: 'groups',
      id: 'groups',
      title: ADD_TEXT.groups,
      options: memberships.includes('ids') ? groupOptions(groups, handlers.onGroup) : [],
    },
    {
      tab: 'groups',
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
      tab: 'tests',
      id: 'tests',
      title: ADD_TEXT.tests,
      options: TESTS.filter((op) => operatorOffered(op, offer) && match(TEST_LABEL[op])).map(
        (op) => ({ id: `test-${op}`, label: TEST_LABEL[op], onSelect: () => handlers.onTest(op) }),
      ),
    },
    {
      tab: 'structure',
      id: 'structure',
      title: ADD_TEXT.structure,
      options: match(ADD_TEXT.noneOf, 'group')
        ? [{ id: 'none-of', label: ADD_TEXT.noneOf, onSelect: handlers.onNoneOf }]
        : [],
    },
    ...(
      [
        {
          tab: 'tests',
          id: 'time',
          label: ADD_TEXT.timeFunctions,
          reason: ADD_TEXT.timeReason,
          shown: true,
        },
        {
          tab: 'attributes',
          id: 'appuser',
          label: ADD_TEXT.appUser,
          reason: ADD_TEXT.appUserReason,
          shown: !sources.includes('appuser'),
        },
      ] as const
    ).map(({ tab: at, id, label, reason, shown }) => ({
      tab: at,
      id: `not-offered-${id}`,
      title: ADD_TEXT.notOffered,
      options:
        shown && match(label)
          ? [{ id, label, disabledReason: reason, onSelect: () => undefined }]
          : [],
    })),
  ];

  // A chosen membership kind collects its group or name alone.
  if (mode === 'ids') return tabbed.filter((section) => section.id === 'groups');
  if (mode) {
    return [
      {
        id: 'group-name',
        title: ADD_TEXT.groupName,
        options: typed
          ? [
              {
                id: `name-${mode}`,
                label: ADD_TEXT.nameWith(NAME_KIND_WORDS[mode] ?? '', typed),
                onSelect: () => handlers.onGroupName(mode, typed),
              },
            ]
          : [],
      },
    ];
  }

  // A typed query reads every tab at once; browsing reads the one showing.
  return tabbed.filter((section) => typed || section.tab === tab);
}
