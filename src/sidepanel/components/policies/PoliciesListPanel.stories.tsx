import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PoliciesListPanel from './PoliciesListPanel';
import { resetEntityCache } from '../../cache/entityCache';
import type { OktaPolicyListItem, OktaPolicyRule } from '../../../shared/schemas/okta';

/** Obviously-fake app authentication policies. */
const samplePolicies = [
  {
    id: 'rstFAKE000000000001',
    name: 'Any two factors',
    status: 'ACTIVE',
    type: 'ACCESS_POLICY',
    priority: 1,
    description: 'Requires two factors for high-risk applications',
  },
  {
    id: 'rstFAKE000000000002',
    name: 'Contractor sign-on',
    status: 'INACTIVE',
    type: 'ACCESS_POLICY',
    priority: 2,
    description: 'Device-bound access for external contractors',
  },
  {
    id: 'rstFAKE000000000003',
    name: 'Default Policy',
    status: 'ACTIVE',
    type: 'ACCESS_POLICY',
    priority: 3,
    system: true,
  },
] as OktaPolicyListItem[];

const sampleRules = [
  {
    id: '0prFAKE000000000001',
    name: 'Catch-all Rule',
    status: 'ACTIVE',
    priority: 1,
    system: true,
  },
] as OktaPolicyRule[];

/** The Auth Policies tab's list region: loading, empty, and populated states. */
const meta = {
  title: 'Policies/PoliciesListPanel',
  component: PoliciesListPanel,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "The Auth Policies tab's list region: a scrollable list of policy cards, and the " +
          'right empty state for the situation. "Nothing loaded" also carries the admin-role ' +
          'caveat, because a `403` on the policies endpoint is indistinguishable from an org ' +
          'with no policies.',
      },
    },
  },
  argTypes: {
    isLoading: { description: 'Whether a policy load is in flight.' },
    policies: { description: 'Policies after the search filter — what actually renders.' },
    hasPolicies: { description: 'Whether any policies are loaded (picks the empty state).' },
    onLoad: { description: "Load the policy list (the empty state's action)." },
    loadRules: { description: "Fetches a policy's rules for the expanded card." },
    selectedIds: {
      description: "Every basket id of kind 'policy', including ones ticked elsewhere.",
    },
    onToggleSelect: { description: "Tick or untick one card's policy." },
    allFilteredSelected: {
      description:
        'Whether every searched policy is already picked — passed as a fact, never derived from the two counts.',
    },
    onSelectAll: { description: 'Replaces the policy selection with every searched policy.' },
    onDeselectAll: { description: 'Empties the policy partition.' },
  },
  args: {
    isLoading: false,
    policies: samplePolicies,
    hasPolicies: true,
    readState: 'listed',
    onLoad: fn(),
    loadRules: fn(async () => sampleRules),
    // The unfiltered listing size — the `of` in `Showing 3 of 3`.
    totalCount: 3,
    selectedIds: new Set<string>(),
    onToggleSelect: fn(),
    allFilteredSelected: false,
    onSelectAll: fn(),
    onDeselectAll: fn(),
  },
  beforeEach: () => {
    resetEntityCache();
  },
} satisfies Meta<typeof PoliciesListPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three policies. */
export const Default: Story = {};

/** Expanding a card fetches that policy's rules through `loadRules` and lists them. */
export const ExpandingACard: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Show rules for Any two factors' }));
    await expect(await canvas.findByText('Catch-all Rule')).toBeInTheDocument();
    await expect(args.loadRules).toHaveBeenCalledWith('rstFAKE000000000001');
  },
};

/** The load is in flight. */
export const Loading: Story = {
  args: { isLoading: true, policies: [], hasPolicies: false },
};

/**
 * Okta answered and the org genuinely has none. The line says so outright: this
 * is an answer, not an absence.
 */
export const NoPolicies: Story = {
  args: { policies: [], hasPolicies: false, readState: 'listed' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Okta reports this org has no app authentication policies.'),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Reload policies' }));
    await expect(args.onLoad).toHaveBeenCalled();
  },
};

/**
 * Okta refused the read (403). Its own fact, named — where this used to print
 * "no policies found — or your admin role can't read policies" and leave the
 * reader to pick (D-D).
 */
export const ReadForbidden: Story = {
  args: { policies: [], hasPolicies: false, readState: 'forbidden' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Policies are not readable by this admin role'),
    ).toBeInTheDocument();
    // No disjunction survives anywhere in the state.
    await expect(canvas.queryByText(/ — or /)).not.toBeInTheDocument();
    // A role can be widened, so re-checking stays available.
    await userEvent.click(canvas.getByRole('button', { name: 'Check again' }));
    await expect(args.onLoad).toHaveBeenCalled();
  },
};

/** Nothing has been read yet, so nothing is claimed about the org. */
export const NotLoaded: Story = {
  args: { policies: [], hasPolicies: false, readState: 'unread' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Nothing has been read from Okta yet.')).toBeInTheDocument();
  },
};

/** Policies are loaded but the search matches none of them. */
export const NoSearchMatches: Story = {
  args: { policies: [], hasPolicies: true },
};

/** One policy already ticked — the card shows it, and the control line reports the count. */
export const WithSelection: Story = {
  args: { selectedIds: new Set([samplePolicies[0].id]) },
};

/**
 * Every searched policy ticked. *Select all* is disabled rather than omitted —
 * it is furniture, not a verb — and its description names the boundary it is
 * standing on.
 */
export const AllSearchedPoliciesSelected: Story = {
  args: {
    selectedIds: new Set(samplePolicies.map((policy) => policy.id)),
    allFilteredSelected: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const selectAll = canvas.getByRole('button', { name: 'Select all' });

    await expect(selectAll).toHaveAttribute('aria-disabled', 'true');
    await expect(selectAll).toHaveAccessibleDescription(
      'All 3 policies matching the current search are already selected',
    );
    await expect(canvas.getByRole('button', { name: 'Deselect all' })).toBeEnabled();
  },
};

/**
 * A basket the same size as the search result, holding different policies: the
 * search shows two cards, and of the two picks one was made on another screen.
 * The sizes agree and the sets do not, so *Select all* stays live — the boundary
 * stands on `allFilteredSelected`, asked of the searched list, never on
 * arithmetic over two counts that describe different sets.
 */
export const SameSizeDifferentPolicies: Story = {
  args: {
    policies: [samplePolicies[0], samplePolicies[2]],
    selectedIds: new Set([samplePolicies[1].id, samplePolicies[2].id]),
    allFilteredSelected: false,
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId('policies-count-line')).toHaveTextContent(
      'Showing 2 of 3 · 2 selected',
    );

    const selectAll = canvas.getByRole('button', { name: 'Select all' });
    await expect(selectAll).toBeEnabled();
    await expect(selectAll).toHaveAccessibleDescription(
      'Replace the policy selection with the 2 policies matching the current search',
    );

    await userEvent.click(selectAll);
    await expect(args.onSelectAll).toHaveBeenCalledTimes(1);

    await userEvent.click(canvas.getByRole('button', { name: 'Deselect all' }));
    await expect(args.onDeselectAll).toHaveBeenCalledTimes(1);
  },
};
