import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PolicyRulesList from './PolicyRulesList';
import type { OktaPolicyRule } from '../../../shared/schemas/okta';

/** Obviously-fake rules spanning the priority / status / system axes. */
const sampleRules = [
  { id: '0prFAKE000000000001', name: 'Trusted device, no prompt', status: 'ACTIVE', priority: 1 },
  { id: '0prFAKE000000000002', name: 'Off-network step-up', status: 'INACTIVE', priority: 2 },
  {
    id: '0prFAKE000000000003',
    name: 'Catch-all Rule',
    status: 'ACTIVE',
    priority: 3,
    system: true,
  },
] as OktaPolicyRule[];

/** The read-only rules list rendered inside an expanded auth-policy card. */
const meta = {
  title: 'Components/App screens/Policies/PolicyRulesList',
  component: PolicyRulesList,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "A read-only list of one auth policy's rules: evaluation priority, name, status and " +
          'whether the rule is Okta-managed. Of a rule’s `unknown` `conditions`, only the custom ' +
          'expression is read, and shown as sentences with a draft to copy. The loading, error ' +
          'and empty states belong to this list.',
      },
    },
  },
  argTypes: {
    rules: { description: "The policy's validated rules; null until the first load resolves." },
    isLoading: { description: 'Whether the rules fetch is in flight with nothing yet to show.' },
    failure: { description: 'Why the rules fetch failed, as a reason code, or null.' },
    onRetry: { description: 'Re-reads the rules; offered as Retry for a retryable failure.' },
  },
  args: {
    rules: sampleRules,
    isLoading: false,
    failure: null,
    onRetry: fn(),
  },
} satisfies Meta<typeof PolicyRulesList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three rules, including an Okta-managed catch-all. */
export const Default: Story = {};

/** The rules fetch is in flight. */
export const Loading: Story = {
  args: { rules: null, isLoading: true },
};

/** The rules fetch failed on the transport — the reason, and Retry wired to the query's refetch. */
export const ErrorState: Story = {
  args: { rules: null, failure: { code: 'transport' } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

/** A 403 on the rules read: stated as the role's limit, with no Retry — never as "no rules". */
export const Forbidden: Story = {
  args: { rules: null, failure: { code: 'forbidden' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('This policy has no rules.')).toBeNull();
    await expect(canvas.queryByRole('button', { name: 'Retry' })).toBeNull();
  },
};

/** A policy with no rules at all. */
export const Empty: Story = {
  args: { rules: [] },
};

/** A rule missing its optional name and priority falls back to its id and an em dash. */
export const SparseRule: Story = {
  args: {
    rules: [{ id: '0prFAKE000000000009' }] as OktaPolicyRule[],
  },
};

/** A rule with a custom expression shows it as sentences beneath its row. */
export const WithCustomExpression: Story = {
  args: {
    rules: [
      {
        id: '0prFAKE000000000004',
        name: 'Step up on risk',
        status: 'ACTIVE',
        priority: 1,
        conditions: { elCondition: { condition: "security.risk.level != 'LOW'" } },
      },
      ...sampleRules.slice(2),
    ] as OktaPolicyRule[],
  },
};
