import type { Meta, StoryObj } from '@storybook/react-vite';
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
  title: 'Policies/PolicyRulesList',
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
    error: { description: 'Message from a failed rules fetch, or null.' },
  },
  args: {
    rules: sampleRules,
    isLoading: false,
    error: null,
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

/** The rules fetch failed — an inline `danger` alert, not a crash. */
export const ErrorState: Story = {
  args: { rules: null, error: 'Policy rules unavailable' },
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
