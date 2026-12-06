import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import AuthPoliciesTab from './AuthPoliciesTab';
import { useOktaApi, makeUseOktaApiValue } from '../../../.storybook/mocks/useOktaApi.mock';
import { resetEntityCache } from '../cache/entityCache';
import type { OktaPolicyListItem, OktaPolicyRule } from '../../shared/schemas/okta';

/** A small, obviously-fake set of app authentication policies. */
const samplePolicies = [
  {
    id: 'rstFAKE000000000001',
    name: 'Any two factors',
    status: 'ACTIVE',
    type: 'ACCESS_POLICY',
    priority: 1,
    description: 'Requires two factors for high-risk applications',
    system: false,
    created: '2026-01-15T09:00:00.000Z',
    lastUpdated: '2026-06-02T11:30:00.000Z',
  },
  {
    id: 'rstFAKE000000000002',
    name: 'Contractor sign-on',
    status: 'INACTIVE',
    type: 'ACCESS_POLICY',
    priority: 2,
    description: 'Device-bound access for external contractors',
    system: false,
    created: '2026-02-01T09:00:00.000Z',
  },
  {
    id: 'rstFAKE000000000003',
    name: 'Default Policy',
    status: 'ACTIVE',
    type: 'ACCESS_POLICY',
    priority: 3,
    description: 'Catch-all policy applied to apps with no explicit policy',
    system: true,
  },
] as OktaPolicyListItem[];

/** Rules returned for whichever policy the reader expands. */
const sampleRules = [
  {
    id: '0prFAKE000000000001',
    name: 'Trusted device, no prompt',
    status: 'ACTIVE',
    priority: 1,
  },
  { id: '0prFAKE000000000002', name: 'Off-network step-up', status: 'ACTIVE', priority: 2 },
  {
    id: '0prFAKE000000000003',
    name: 'Catch-all Rule',
    status: 'ACTIVE',
    priority: 3,
    system: true,
  },
] as OktaPolicyRule[];

/**
 * Auth Policies tab shell: a READ-ONLY browser for the org's app authentication
 * (sign-on) policies, loaded on arrival and filtered client-side.
 */
const meta = {
  title: 'Components/App screens/Policies/AuthPoliciesTab',
  component: AuthPoliciesTab,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    // heading-order disabled: this story renders the tab as a page fragment out of
    // its heading context (no surrounding app shell), so axe flags the isolated headings.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          "Auth Policies tab shell: browse and search the org's app authentication policies, with each card's rules fetched lazily on expand.\n\n" +
          "Read-only by construction. Because Okta's policy endpoints are commonly forbidden for non-super-admins, a `403` is indistinguishable from an empty org, so the empty state names both.",
      },
    },
  },
  argTypes: {
    targetTabId: {
      description: 'Chrome tab id of the connected Okta tab; the load is skipped when absent.',
    },
    isActive: {
      description: 'Whether this is the selected top-level tab; the load defers until it is.',
    },
    selectedPolicyId: {
      description: 'A policy to arrive at, applied once as a filter then cleared.',
    },
  },
  args: {
    targetTabId: 1,
  },
  beforeEach: () => {
    // The policy list and each policy's rules live in the module-level entity
    // cache, which outlives a single story — clear it so each variant fetches.
    resetEntityCache();
    useOktaApi.mockReturnValue(
      makeUseOktaApiValue({
        listPolicies: fn(async () => ({ outcome: 'listed', policies: samplePolicies })),
        getPolicyRules: fn(async () => sampleRules),
      }),
    );
  },
} satisfies Meta<typeof AuthPoliciesTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three policies loaded — the populated list with its search box. */
export const Default: Story = {};

/** The policy load is still in flight — full-panel spinner. */
export const Loading: Story = {
  beforeEach: () => {
    resetEntityCache();
    useOktaApi.mockReturnValue(
      makeUseOktaApiValue({
        listPolicies: fn(() => new Promise<never>(() => {})),
      }),
    );
  },
};

/** Okta answered and the org has no app authentication policies. */
export const Empty: Story = {
  beforeEach: () => {
    resetEntityCache();
    useOktaApi.mockReturnValue(
      makeUseOktaApiValue({
        listPolicies: fn(async () => ({ outcome: 'listed', policies: [] })),
      }),
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Okta reports this org has no app authentication policies.'),
    ).toBeInTheDocument();
  },
};

/**
 * Okta refused the read for this admin role. Its own state, its own sentence —
 * this is what used to be folded into the empty state as "or your admin role
 * can't read policies" (D-D).
 */
export const ReadForbidden: Story = {
  beforeEach: () => {
    resetEntityCache();
    useOktaApi.mockReturnValue(
      makeUseOktaApiValue({ listPolicies: fn(async () => ({ outcome: 'forbidden' })) }),
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Policies are not readable by this admin role'),
    ).toBeInTheDocument();
    // A refusal is a standing fact, not a banner to dismiss.
    await expect(canvas.queryByRole('button', { name: /dismiss/i })).not.toBeInTheDocument();
  },
};

/** The policy load failed — dismissible `danger` banner above the empty list. */
export const ErrorState: Story = {
  beforeEach: () => {
    resetEntityCache();
    useOktaApi.mockReturnValue(
      makeUseOktaApiValue({
        listPolicies: fn(async () => ({
          outcome: 'failed' as const,
          message: 'Failed to fetch auth policies',
          failure: { code: 'server' as const, status: 503 },
        })),
      }),
    );
  },
};

/** A policy row opened: its rung, with the rules read once it is on screen. */
export const OpenedRung: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first] = await canvas.findAllByRole('button', { name: 'Open policy' });
    await userEvent.click(first);
    await waitFor(() => expect(canvas.getByText('Trusted device, no prompt')).toBeInTheDocument());
    await expect(canvas.getByTestId('policy-detail-view')).toBeInTheDocument();
  },
};

/** A policy whose rules fail to load — the rung's inline `danger` state. */
export const RulesLoadFailure: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first] = await canvas.findAllByRole('button', { name: 'Open policy' });
    await userEvent.click(first);
    await waitFor(() => expect(canvas.getByText(/rules did not load/)).toBeInTheDocument());
  },
  beforeEach: () => {
    resetEntityCache();
    useOktaApi.mockReturnValue(
      makeUseOktaApiValue({
        listPolicies: fn(async () => ({ outcome: 'listed', policies: samplePolicies })),
        getPolicyRules: fn(async () => {
          throw new Error('Policy rules unavailable');
        }),
      }),
    );
  },
};

/** Type into the search box: the list narrows to the matching policy. */
export const SearchFiltersList: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByRole('searchbox', { name: 'Search auth policies' });
    await userEvent.type(search, 'contractor');
    await waitFor(() => expect(canvas.getByText('Contractor sign-on')).toBeInTheDocument());
    await expect(canvas.queryByText('Any two factors')).not.toBeInTheDocument();
  },
};

/** No Okta tab connected — nothing is fetched; the header offers "Load Policies". */
export const Disconnected: Story = {
  args: { targetTabId: undefined },
};
