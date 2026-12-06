import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PreviewChangedList from './PreviewChangedList';
import { NavigationProvider } from '../../../../contexts/NavigationContext';
import { FAKE_EXPRESSION, fakeGroupName, outcomeVerified } from './previewFixtures';

const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

/** The first people who would join or leave, each with the ledger behind it. */
const meta = {
  title: 'Components/App screens/Rules/PreviewChangedList',
  component: PreviewChangedList,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The changed-people sample. The heading states the total only when it is known; ' +
          'otherwise it says how many are listed and why no total is stated. Each row opens ' +
          'the clause ledger for the draft condition — the evidence for the change.',
      },
    },
  },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={navigationHandlers}>
        <div className="w-[360px]">
          <Story />
        </div>
      </NavigationProvider>
    ),
  ],
  argTypes: {
    changed: { description: 'The first changes and their total, when known.' },
    sampleUsers: { description: 'The users the sample names, by id.' },
    expression: { description: 'The draft condition the changes were decided against.' },
  },
  args: {
    changed: outcomeVerified.changed,
    sampleUsers: outcomeVerified.sampleUsers,
    expression: FAKE_EXPRESSION,
    resolveGroupName: fakeGroupName,
  },
} satisfies Meta<typeof PreviewChangedList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Twenty of forty-five changes; the first row's "why" opened. */
export const FirstOfKnownTotal: Story = {
  play: async ({ canvasElement }) => {
    const why = within(canvasElement).getAllByRole('button', { name: /^Why / })[0];
    if (!why) throw new Error('no Why control');
    await userEvent.click(why);
    await expect(why).toHaveAttribute('aria-expanded', 'true');
  },
};

/** The total is withheld: how many are listed, and why no total is stated. */
export const TotalWithheld: Story = {
  args: {
    changed: {
      sample: outcomeVerified.changed.sample,
      total: { state: 'withheld', reason: 'losses-undetermined' },
    },
  },
};

/** Nothing to list, and the reason. */
export const Empty: Story = {
  args: {
    changed: { sample: [], total: { state: 'withheld', reason: 'status-scope-unverified' } },
    sampleUsers: new Map(),
  },
};
