import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RuleMovePicker from './RuleMovePicker';
import type { FormattedRule } from '../../../shared/types';

const CON = '00gFAKE00000000CON01';
const VPN = '00gFAKE00000000VPN01';

const rule = (id: string, name: string, over: Partial<FormattedRule> = {}): FormattedRule => ({
  id,
  name,
  status: 'ACTIVE',
  condition: 'user.employeeType == "CONTRACTOR"',
  conditionExpression: 'user.employeeType == "CONTRACTOR"',
  groupIds: [VPN],
  groupNames: ['VPN'],
  userAttributes: ['employeeType'],
  created: '2023-03-02T09:00:00.000Z',
  lastUpdated: '2026-05-11T10:00:00.000Z',
  ...over,
});

const candidates = [
  rule('00rFAKE0000000000003', 'EMEA contractors'),
  rule('00rFAKE0000000000004', 'AMER contractors', { status: 'INACTIVE' }),
  rule('00rFAKE0000000000005', 'Everyone → VPN', {
    groupIds: [VPN, '00gFAKE00000000ALL01'],
    condition: 'user.status == "ACTIVE"',
    conditionExpression: 'user.status == "ACTIVE"',
  }),
];

/**
 * The first step of **Move to another rule…**: choose the destination from the rules
 * this view already loaded. Nothing here sends a request.
 */
const meta = {
  title: 'Components/App screens/Rules/RuleMovePicker',
  component: RuleMovePicker,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A `Modal` over the loaded rules, filtered in memory by name or condition. Each ' +
          'candidate is a `ListRow` radio with its status, group count and condition; the ' +
          'rule the group moves off is never offered, and the rest left out are counted by ' +
          'reason. **Review move** is withheld until a destination is chosen.',
      },
    },
  },
  args: {
    group: { id: CON, name: 'Contractors' },
    sourceName: 'Engineering by department',
    destinations: { candidates, excluded: { 'has-group': 0, broken: 0, full: 0 } },
    onClose: fn(),
    onReview: fn(),
  },
  argTypes: {
    group: { description: 'The group being moved. `null` closes the picker.' },
    sourceName: { description: 'The name of the rule the group moves off.' },
    destinations: {
      description: 'The loaded rules the group can move to, and the count left out per reason.',
    },
    onClose: { description: 'Close without moving anything.' },
    onReview: { description: 'Open the move’s confirm for the chosen destination.' },
  },
} satisfies Meta<typeof RuleMovePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three destinations, none chosen: there is no **Review move** yet. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(body.getByRole('dialog', { name: 'Move Contractors' })).toBeVisible();
    await expect(body.getAllByRole('radio')).toHaveLength(3);
    await expect(body.queryByRole('button', { name: 'Review move' })).not.toBeInTheDocument();
  },
};

/** Choosing a destination checks its row and offers **Review move** for it. */
export const Chosen: Story = {
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const emea = body.getByRole('radio', { name: 'Move to EMEA contractors' });
    await userEvent.click(emea);
    await expect(emea).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(body.getByRole('button', { name: 'Review move' }));
    await expect(args.onReview).toHaveBeenCalledWith(candidates[0]);
  },
};

/** The filter narrows the list in memory, and says so when nothing matches. */
export const Filtered: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const filter = body.getByRole('searchbox', { name: 'Filter rules by name or condition' });
    await userEvent.type(filter, 'amer');
    await expect(body.getAllByRole('radio')).toHaveLength(1);
    await userEvent.clear(filter);
    await userEvent.type(filter, 'finance');
    await expect(body.getByText('No loaded rule matches “finance”.')).toBeInTheDocument();
  },
};

/** Some loaded rules left out, each reason counted. */
export const SomeNotOffered: Story = {
  args: {
    destinations: { candidates, excluded: { 'has-group': 2, broken: 1, full: 0 } },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement.ownerDocument.body).getByText(
        'Not offered: 2 already add to Contractors and 1 is Broken.',
      ),
    ).toBeInTheDocument();
  },
};

/** No loaded rule can take the group: the reason, and nothing to choose. */
export const NowhereToMove: Story = {
  args: {
    destinations: { candidates: [], excluded: { 'has-group': 1, broken: 0, full: 1 } },
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      body.getByText('No other loaded rule can take Contractors, so there is nowhere to move it.'),
    ).toBeInTheDocument();
    await expect(body.queryByRole('radio')).not.toBeInTheDocument();
  },
};

/** The 480px default panel. */
export const Panel480: Story = {
  parameters: { viewport: { value: 'sidepanelDefault' } },
};
