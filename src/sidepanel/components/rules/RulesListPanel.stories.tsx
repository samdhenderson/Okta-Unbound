import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { FormattedRule } from '../../../shared/types';
import RulesListPanel from './RulesListPanel';

const sampleRules: FormattedRule[] = [
  {
    id: '00rABCDEF1234567890',
    name: 'Engineering – Auto-assign by department',
    status: 'ACTIVE',
    condition: 'user.department == "Engineering"',
    conditionExpression: 'user.department == "Engineering"',
    groupIds: ['00g1a2b3c4d5e6f7g8h9', '00g9z8y7x6w5v4u3t2s1'],
    groupNames: ['Engineering – All', 'Slack – Eng Channel'],
    userAttributes: ['department'],
    created: '2024-01-15T09:00:00.000Z',
    lastUpdated: '2026-06-01T14:30:00.000Z',
    affectsCurrentGroup: true,
  },
  {
    id: '00rZYXWVUT0987654321',
    name: 'Contractors – Auto-assign by user type',
    status: 'INACTIVE',
    condition: 'user.userType == "Contractor"',
    conditionExpression: 'user.userType == "Contractor"',
    groupIds: ['00g5f6g7h8i9j0k1l2m3'],
    groupNames: ['Contractors – All'],
    userAttributes: ['userType'],
    created: '2023-11-02T12:00:00.000Z',
    lastUpdated: '2025-03-20T10:15:00.000Z',
  },
  {
    id: '00rLMNOPQR1122334455',
    name: 'Sales – Auto-assign by division',
    status: 'ACTIVE',
    condition: 'user.division == "Sales"',
    conditionExpression: 'user.division == "Sales"',
    groupIds: ['00g6g7h8i9j0k1l2m3n4'],
    groupNames: ['Sales – All'],
    userAttributes: ['division'],
    created: '2024-05-10T08:00:00.000Z',
    lastUpdated: '2026-02-14T16:45:00.000Z',
  },
];

/** The Rules tab's list region: loading, empty, and populated states. */
const meta = {
  title: 'Components/App screens/Rules/RulesListPanel',
  component: RulesListPanel,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          "The Rules tab's list region, switching between four states: a skeleton while " +
          'loading, a "Load Rules" call-to-action when nothing is loaded, a "no match" empty ' +
          'state when the search or filter excludes every rule, and otherwise the filtered ' +
          "`RuleCard` list. Each card is a row that opens the rule's own detail rung.",
      },
    },
  },
  argTypes: {
    isLoading: { description: 'Whether a load is in flight.' },
    hasRules: {
      description:
        'Whether any rules are loaded at all (drives the "load" vs "no match" empty state).',
    },
    filteredRules: { description: 'Rules after search + filter.' },
    totalCount: { description: 'How many rules are loaded before search and filter.' },
    onLoad: { description: 'Load rules (used by the empty-state action).' },
    onOpenRule: { description: "Open a rule's detail rung." },
    selectedRuleId: {
      description: 'Rule id being opened (deep-link target), for the arrival flash.',
    },
    selectedRuleIds: {
      description: "Ids ticked in the selection basket's `rule` partition.",
    },
    onToggleSelect: { description: "Toggles a rule's id in the selection basket." },
  },
  args: {
    isLoading: false,
    hasRules: true,
    filteredRules: sampleRules,
    totalCount: sampleRules.length,
    onLoad: fn(),
    onOpenRule: fn(),
    selectedRuleId: null,
    selectedRuleIds: new Set<string>(),
    onToggleSelect: fn(),
  },
} satisfies Meta<typeof RulesListPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated list of rule cards. Pressing a card asks the host to open that rule. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const [first] = canvas.getAllByRole('button', { name: /open rule/i });
    await userEvent.click(first);
    await expect(args.onOpenRule).toHaveBeenCalledWith(
      expect.objectContaining({ id: sampleRules[0].id }),
    );
  },
};

/** Row skeletons while rules are loading. */
export const Loading: Story = {
  args: { isLoading: true },
};

/** Nothing loaded yet — the empty state's own action starts the load. */
export const NoRulesLoaded: Story = {
  args: { hasRules: false, filteredRules: [] },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Load Rules' }));
    await expect(args.onLoad).toHaveBeenCalledTimes(1);
  },
};

/** Rules are loaded, but none match the current search/filter — "no match" empty state. */
export const NoMatchingRules: Story = {
  args: { filteredRules: [] },
};

/** A deep-link target rule, flashing on arrival. */
export const WithSelectedRule: Story = {
  args: { selectedRuleId: sampleRules[0].id },
};

/**
 * Ticking a row's checkbox reports that rule's id — the row's only job; the basket
 * itself is owned by the caller (`RulesTab`'s `useRungSelection`).
 *
 * Also the axe-clean proof that the checkbox does not trip `nested-interactive`: the
 * row's own click target is a `StretchedButton` overlay, and the checkbox sits above it
 * via `relative z-10` rather than inside it, so the two never nest.
 */
export const TogglingASelection: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('checkbox', { name: `Select ${sampleRules[1].name}` }));
    await expect(args.onToggleSelect).toHaveBeenCalledWith(sampleRules[1].id);
  },
};

/** A ticked row keeps its checkbox visible unconditionally, and reads as selected. */
export const WithASelectedRule: Story = {
  args: { selectedRuleIds: new Set([sampleRules[0].id]) },
  play: async ({ canvasElement }) => {
    const checkbox = within(canvasElement).getByRole('checkbox', {
      name: `Select ${sampleRules[0].name}`,
    });
    await expect(checkbox).toBeChecked();
  },
};
