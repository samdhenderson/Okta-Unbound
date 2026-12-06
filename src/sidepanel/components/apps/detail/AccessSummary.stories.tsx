import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import AccessSummary from './AccessSummary';
import { summaryText } from './appAccessText';
import { MODEL_WITH_FINDINGS } from './appDetail.fixtures';

/** The Access pane's summary sentence and its people line. */
const meta = {
  title: 'Components/App screens/Apps/Detail/AccessSummary',
  component: AccessSummary,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'One sentence for how the app is assigned, then the people line. The number of ' +
          'people is not shown until counted — one person can sit in several groups, so the ' +
          'group sizes do not add up to it. *Count people* walks the assigned users through ' +
          'the scheduler and states its cost before it runs.',
      },
    },
  },
  args: {
    summary: summaryText(MODEL_WITH_FINDINGS.tally, 'Acme CRM'),
    appLabel: 'Acme CRM',
    count: { kind: 'idle' },
    knownTotal: 412,
    onCount: fn(),
  },
} satisfies Meta<typeof AccessSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Uncounted, with the total known from the list: the cost is exact. */
export const Uncounted: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Reads 3 pages of assigned users.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Count people' }));
    await expect(args.onCount).toHaveBeenCalledTimes(1);
  },
};

/** Uncounted, total unknown: the cost is stated as a rate. */
export const CostAsRate: Story = { args: { knownTotal: null } };

/** No tab connected: the action is omitted, not disabled. */
export const NoTab: Story = {
  args: { onCount: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Count people' })).toBeNull();
  },
};

/** The walk is running. */
export const Counting: Story = { args: { count: { kind: 'running' } } };

/** Counted. */
export const Counted: Story = {
  args: { count: { kind: 'done', counts: { people: 412, individual: 7 } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('access-people-count')).toHaveTextContent(
      '412 people have Acme CRM.',
    );
  },
};

/** Okta refused the walk. */
export const Refused: Story = { args: { count: { kind: 'forbidden' } } };

/** The walk failed part-way: no partial total. */
export const Failed: Story = {
  args: { count: { kind: 'failed' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Count again' })).toBeVisible();
  },
};
