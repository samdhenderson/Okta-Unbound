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
    onSelectAll: {
      description:
        'Replaces the policy selection with every currently filtered policy. A request, not a resolved outcome.',
    },
    onDeselectAll: {
      description: "Empties the policy partition, leaving other kinds' picks alone.",
    },
  },
  args: {
    isLoading: false,
    policies: samplePolicies,
    hasPolicies: true,
    onLoad: fn(),
    loadRules: fn(async () => sampleRules),
    selectedIds: new Set<string>(),
    onToggleSelect: fn(),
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

/** Nothing came back — the empty state naming the admin-role caveat. */
export const NoPolicies: Story = {
  args: { policies: [], hasPolicies: false },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Reload Policies' }));
    await expect(args.onLoad).toHaveBeenCalled();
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
