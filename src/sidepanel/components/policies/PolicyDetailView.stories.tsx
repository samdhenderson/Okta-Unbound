/**
 * @module sidepanel/components/policies/PolicyDetailView.stories
 * @description Stories for {@link PolicyDetailView}, the policy rung's body: its rules
 * read once the rung is on screen, its About dates, a failed read, and a hidden tab that reads
 * nothing.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import PolicyDetailView from './PolicyDetailView';
import { resetEntityCache } from '../../cache/entityCache';
import { OktaRequestError } from '../../../shared/scheduler/requestResult';
import type { OktaPolicyListItem, OktaPolicyRule } from '../../../shared/schemas/okta';

const policy = {
  id: 'rstFAKE000000000001',
  name: 'Any two factors',
  status: 'ACTIVE',
  type: 'ACCESS_POLICY',
  priority: 1,
  system: false,
} as OktaPolicyListItem;

const rules = [
  { id: '0prFAKE000000000001', name: 'Trusted device, no prompt', status: 'ACTIVE', priority: 1 },
  {
    id: '0prFAKE000000000002',
    name: 'Catch-all Rule',
    status: 'ACTIVE',
    priority: 2,
    system: true,
  },
] as OktaPolicyRule[];

const meta = {
  title: 'Components/App screens/Policies/PolicyDetailView',
  component: PolicyDetailView,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "The policy rung's body. The tab's header states the policy, so the body " +
          'holds its description and dates in About, then its rules, read once while the tab ' +
          'is on screen and cached per policy. ' +
          'Read-only: the strip holds no verb.',
      },
    },
  },
  args: { policy, loadRules: fn(async () => rules), isActive: true },
  beforeEach: () => {
    resetEntityCache();
  },
} satisfies Meta<typeof PolicyDetailView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The rules, in evaluation order. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Catch-all Rule')).toBeInTheDocument();
    await expect(args.loadRules).toHaveBeenCalledWith(policy.id);
    // No verb on a read-only rung: no strip is drawn.
    await expect(canvas.queryByRole('toolbar')).not.toBeInTheDocument();
  },
};

/** The rules read failed: an inline danger message, nothing else claimed. */
export const RulesLoadFailure: Story = {
  args: {
    loadRules: fn(async () => {
      throw new OktaRequestError(503, 'Policy rules unavailable');
    }),
  },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/rules did not load/)).toBeInTheDocument();
  },
};

/**
 * The description and Okta's dates in About: the header states neither, so they live
 * here, the update with how long ago.
 */
export const About: Story = {
  args: {
    policy: {
      ...policy,
      description: 'Requires two factors for high-risk applications',
      created: '2025-03-04T00:00:00.000Z',
      lastUpdated: '2026-01-10T00:00:00.000Z',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Requires two factors for high-risk applications')).toBeVisible();
    await expect(canvas.getByText('Created')).toBeVisible();
    // The dot is its own element, so the fact is read whole.
    await expect(
      canvas.getByText((_, el) => el?.tagName === 'DD' && /· .+ ago$/.test(el.textContent ?? '')),
    ).toBeVisible();
  },
};

/** The tab is hidden: the read is owed, not made. */
export const HiddenTab: Story = {
  args: { isActive: false },
  play: async ({ args }) => {
    await expect(args.loadRules).not.toHaveBeenCalled();
  },
};
