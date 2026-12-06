/**
 * @module guide/chapters/selection/fixtures
 * @description The Selection chapter's data: the cohort, the baskets built from it, the verb
 * fixtures that copy the real definitions, the profile confirm and the saved collections.
 * @see docs/guide.md
 */
import type { VerbRun } from '../../../sidepanel/components/selection/run/useVerbRun';
import { typeNounForms } from '../../../sidepanel/components/shared';
import type { BasketVerb } from '../../../sidepanel/selection/verbs/types';
import type {
  SelectionBasket,
  SelectionKind,
  SelectionRef,
} from '../../../sidepanel/selection/selectionStore';
import { demoUsers } from '../../../sidepanel/demo/users';
import { GROUP } from '../../../sidepanel/demo/memberships';
import { fakeId } from '../../../sidepanel/demo/org';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import { pluralNoun } from '../../../shared/utils/plural';

/** The cohort every scene follows: four active people in Marketing. */
const marketing = demoUsers
  .filter((user) => user.profile.department === 'Marketing' && user.status === 'ACTIVE')
  .slice(0, 4);

/** The group they will be added to, from the demo org's own catalogue. */
const salesAll: Omit<SelectionRef, 'pickedAt'> = {
  kind: 'group',
  id: fakeId('00g', GROUP.sales),
  name: 'Sales - All',
};

/** Build a basket from bare refs, stamping the pick time the store would stamp. */
const basketOf = (refs: Omit<SelectionRef, 'pickedAt'>[]): SelectionBasket => ({
  picked: refs.map((ref, index) => ({ ...ref, pickedAt: 1_700_000_000_000 + index })),
});

/** Count the refs per kind, the way the store's `counts` does. An empty kind is absent. */
export const countsOf = (basket: SelectionBasket): Partial<Record<SelectionKind, number>> => {
  const counts: Partial<Record<SelectionKind, number>> = {};
  for (const ref of basket.picked) counts[ref.kind] = (counts[ref.kind] ?? 0) + 1;
  return counts;
};

export const usersAndGroup = basketOf([
  ...marketing.map<Omit<SelectionRef, 'pickedAt'>>((user) => ({
    kind: 'user',
    id: user.id,
    name: userDisplayName(user),
  })),
  salesAll,
]);
export const usersAndGroupCounts = countsOf(usersAndGroup);

/** The basket with the group unticked: only people. */
export const usersOnly = basketOf(usersAndGroup.picked.filter((ref) => ref.kind === 'user'));
export const usersOnlyCounts = countsOf(usersOnly);

export const partition = (basket: SelectionBasket, kind: SelectionKind) =>
  basket.picked.filter((ref) => ref.kind === kind).length;

/** A verb fixture: the real definition's words and price, without the work. */
const verb = (
  overrides: Partial<BasketVerb> & Pick<BasketVerb, 'id' | 'label' | 'title' | 'needs'>,
): BasketVerb => ({
  path: 'write',
  cost: () => ({ requests: 1, writes: 1 }),
  run: async () => ({ status: 'done', summary: 'Done.' }),
  ...overrides,
});

const perPair = (basket: SelectionBasket) => {
  const n = partition(basket, 'user') * partition(basket, 'group');
  return { requests: n, writes: n };
};

/** `definitions/membership.ts`. */
const addToGroups = verb({
  id: 'add-users-to-groups',
  label: 'Add to groups',
  title: 'Add these users to these groups',
  needs: ['user', 'group'],
  cost: perPair,
});

/** `definitions/membership.ts`. */
const removeFromGroups = verb({
  id: 'remove-users-from-groups',
  label: 'Remove from groups',
  title: 'Remove these users from these groups',
  needs: ['user', 'group'],
  cost: perPair,
});

/** `definitions/profile.ts`. */
export const setProfileAttribute = verb({
  id: 'bulk-update-user-profile',
  label: 'Set a profile attribute',
  title: 'Set one profile attribute on these users',
  write: { effect: 'changes', records: 'BULK_UPDATE_USER_PROFILE' },
  needs: ['user'],
  cost: (basket) => ({ requests: partition(basket, 'user'), writes: partition(basket, 'user') }),
});

/** `definitions/cleanup.ts`. */
const removeInactiveMembers = verb({
  id: 'remove-inactive-members',
  label: 'Remove inactive members',
  title: 'Remove deactivated, suspended and locked-out members from these groups',
  needs: ['group'],
  cost: (basket) => ({
    requests: 0,
    walks: [{ count: partition(basket, 'group'), kind: 'membership' }],
    writes: 0,
  }),
});

/** `definitions/rules.ts`. */
export const turnRulesOff = verb({
  id: 'deactivate-rules',
  label: 'Turn rules off',
  title: 'Turn these group rules off',
  needs: ['rule'],
});

/** `definitions/reports.ts`. */
export const groupOverlap = verb({
  id: 'group-overlap',
  label: 'Members these groups share',
  title: 'Report which members these groups share',
  path: 'read',
  needs: ['group'],
  isAvailable: (basket) => partition(basket, 'group') >= 2,
  unavailableReason: 'Needs at least two groups: an overlap of one group is not a question.',
  cost: (basket) => ({ requests: partition(basket, 'group'), writes: 0 }),
});

export const actions = [addToGroups, removeFromGroups, setProfileAttribute, removeInactiveMembers];

export const noop = () => {};

/**
 * The profile verb at its confirm, holding what the preflight measured: every
 * line is a count, and the last one names the rule the write would move people
 * out of.
 */
export const profileConfirm = (close: () => void): VerbRun => ({
  verb: setProfileAttribute,
  stage: 'confirm',
  preflight: {
    cost: { requests: 3, writes: 3 },
    items: 3,
    lines: [
      '3 of 4 users will have Department set to Advertising',
      'Overwrites Marketing (3)',
      '1 user already holds that value, and costs no write',
      '3 users would stop matching Marketing by department, so Okta drops them from Marketing - All',
    ],
  },
  progress: '',
  steps: [],
  outcome: null,
  error: null,
  failedAt: null,
  minimised: false,
  fields: [],
  values: {},
  setValue: noop,
  isComposed: true,
  isRefreshing: false,
  submitFields: noop,
  start: noop,
  confirm: close,
  retry: noop,
  minimise: noop,
  reopen: noop,
  close,
});

/** A saved cohort, as the Collections pane lists it. */
interface SavedCollection {
  id: string;
  name: string;
  counts: Partial<Record<SelectionKind, number>>;
  savedAt: number;
}

export const collections: SavedCollection[] = [
  {
    id: 'colFAKE0001',
    name: 'Marketing to Advertising',
    counts: usersAndGroupCounts,
    savedAt: Date.UTC(2026, 8, 14, 9, 30),
  },
  {
    id: 'colFAKE0002',
    name: 'Contractor access review',
    counts: { user: 12, group: 2, policy: 1 },
    savedAt: Date.UTC(2026, 8, 2, 16, 5),
  },
];

const KIND_ORDER: readonly SelectionKind[] = ['user', 'group', 'app', 'rule', 'policy'];

/** `6 users · 1 group`, in the pane's kind order, with no zero stated. */
export const summarise = (counts: Partial<Record<SelectionKind, number>>): string =>
  KIND_ORDER.filter((kind) => (counts[kind] ?? 0) > 0)
    .map((kind) => `${counts[kind]} ${pluralNoun(counts[kind] ?? 0, typeNounForms[kind])}`)
    .join(' · ');

/**
 * Add several collections' counts together, kind by kind, the way the basket
 * ends up after loading each of them (`CollectionsPane`'s `runLoad` merges
 * through `addMany`). A kind nobody holds stays absent rather than becoming 0.
 */
export const mergeCounts = (
  entries: readonly Partial<Record<SelectionKind, number>>[],
): Partial<Record<SelectionKind, number>> => {
  const merged: Partial<Record<SelectionKind, number>> = {};
  for (const counts of entries)
    for (const kind of KIND_ORDER) {
      const n = counts[kind] ?? 0;
      if (n > 0) merged[kind] = (merged[kind] ?? 0) + n;
    }
  return merged;
};

/** An empty basket, for the pose before anything is ticked. */
export const nothing = basketOf([]);

/** Is `ref` the entity `target` names? A ref is its kind and id. */
export const sameRef = (ref: SelectionRef, target: { kind: SelectionKind; id: string }) =>
  ref.kind === target.kind && ref.id === target.id;
