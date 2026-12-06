import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupRulesSection from './GroupRulesSection';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { selectionStore } from '../../../selection/selectionStore';
import type { FormattedRule } from '../../../../shared/types';

/** Obviously fake ids and names — no real org data ever ships in a story. */
const GROUP_NAMES: Record<string, string> = {
  '00gFAKEGROUP0001': 'Engineering — Platform',
  '00gFAKEGROUP0002': 'Contractors — EMEA',
};

const rule = (
  over: Partial<FormattedRule> & Pick<FormattedRule, 'id' | 'name'>,
): FormattedRule => ({
  status: 'ACTIVE',
  condition: 'department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: ['00gFAKEGROUP0001'],
  userAttributes: ['department'],
  created: '2024-01-01T00:00:00.000Z',
  lastUpdated: '2025-01-01T00:00:00.000Z',
  ...over,
});

const assigningRules: FormattedRule[] = [
  rule({ id: '0prFAKE1', name: 'Engineering intake' }),
  rule({
    id: '0prFAKE2',
    name: 'Platform contractors',
    condition: 'in Contractors — EMEA and department is Platform',
    conditionExpression: 'isMemberOfAnyGroup("00gFAKEGROUP0002") AND user.department == "Platform"',
    allGroupNamesMap: GROUP_NAMES,
  }),
];

const referencingRules: FormattedRule[] = [
  rule({
    id: '0prFAKE3',
    name: 'Contractors gate',
    status: 'INACTIVE',
    condition: 'in Engineering — Platform',
    conditionExpression: 'isMemberOfAnyGroup("00gFAKEGROUP0001")',
    allGroupNamesMap: GROUP_NAMES,
  }),
];

const meta = {
  title: 'Components/App screens/Groups/GroupRulesSection',
  component: GroupRulesSection,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The two rule relationships a group can have, listed separately: rules that **assign members into** it, and rules that merely **consult** it in a condition. Those are opposite facts, so they never share a count.\n\n' +
          'Each row is the same `RuleCard` the Rules tab renders, with a read-only **When** line carrying the condition beneath it. The section wires no write verb at all, and renders no control that would pretend otherwise.',
      },
    },
  },
  // The badges inside a condition only navigate when a host supplies a handler;
  // this mirrors Group Detail, where pressing a resolved group opens it.
  decorators: [
    (Story) => (
      <NavigationProvider handlers={{ group: fn() }}>
        <Story />
      </NavigationProvider>
    ),
  ],
  // The section reads/writes the selection basket singleton directly, so a tick left
  // over from one story would render the next one's checkbox already checked.
  beforeEach: () => {
    selectionStore.clearAll();
    return () => selectionStore.clearAll();
  },
  argTypes: {
    assigningRules: { description: 'Rules whose `assignUserToGroups` targets this group.' },
    assigningStatus: { description: 'Status of the assigning-rules load.' },
    assigningFailure: { description: 'Why the assigning-rules load failed, as a reason code.' },
    onRetryAssigning: { description: 'Reloads the assigning rules.' },
    referencingRules: {
      description: 'Rules whose condition expression names this group by id.',
    },
    referencingStatus: { description: 'Status of the referencing-rules load.' },
    referencingFailure: { description: 'Why the referencing-rules load failed, as a reason code.' },
    onRetryReferencing: { description: 'Reloads the referencing rules.' },
    onNavigateToRule: {
      description: "Opens a rule's detail rung on the Rules tab. Pressing a row is the jump.",
    },
  },
  args: {
    assigningRules,
    assigningStatus: 'done',
    assigningFailure: null,
    onRetryAssigning: fn(),
    referencingRules,
    referencingStatus: 'done',
    referencingFailure: null,
    onRetryReferencing: fn(),
    onNavigateToRule: fn(),
  },
} satisfies Meta<typeof GroupRulesSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Both relationships populated, with two rules resolving a group id to a named badge. */
export const Default: Story = {};

/** Pressing a row deep-links that rule into the Rules tab. */
export const OpeningARule: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const rows = canvas.getAllByRole('button', { name: 'Open rule in the Rules tab' });
    await userEvent.click(rows[0]);
    await expect(args.onNavigateToRule).toHaveBeenCalledWith('0prFAKE1');
  },
};

/** A single rule whose condition reads a group by id — the **When** line shows it without a press. */
export const ConditionInPlace: Story = {
  args: {
    assigningRules: [assigningRules[1]],
    referencingRules: [],
  },
};

/** Neither relationship exists — two distinct facts, and no create control. */
export const NoRules: Story = {
  args: {
    assigningRules: [],
    referencingRules: [],
  },
};

/** One axis still loading while the other has already answered. */
export const LoadingOneAxis: Story = {
  args: {
    referencingStatus: 'loading',
    referencingRules: [],
  },
};

/** One axis failed; the other keeps its rules rather than disappearing with it. */
export const OneAxisFailed: Story = {
  args: {
    referencingStatus: 'error',
    referencingFailure: { code: 'transport' },
    referencingRules: [],
  },
};

/** A 403 on the rules listing: the role cannot read it, so the alert offers no Retry. */
export const OneAxisForbidden: Story = {
  args: {
    assigningStatus: 'error',
    assigningFailure: { code: 'forbidden' },
    assigningRules: [],
  },
};

/** No navigation handler: the rows are inert by design, but still state their conditions. */
export const NoDeepLink: Story = {
  args: { onNavigateToRule: undefined },
};

/**
 * Ticking a row's checkbox — backed by the shared selection basket, the same one the
 * Rules tab's `RuleCard`s write to. Also the axe-clean proof that the checkbox does not
 * trip `nested-interactive`: it sits above the row's `StretchedButton` overlay via
 * `relative z-10`, a sibling rather than a descendant of the interactive control.
 */
export const TogglingASelection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const checkbox = canvas.getByRole('checkbox', { name: `Select ${assigningRules[0].name}` });
    await expect(checkbox).not.toBeChecked();

    await userEvent.click(checkbox);

    await expect(checkbox).toBeChecked();
  },
};
