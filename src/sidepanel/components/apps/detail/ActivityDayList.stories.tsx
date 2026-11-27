import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import ActivityDayList from './ActivityDayList';
import { groupByDay } from './appActivity';
import { ACTIVITY_ITEMS } from './appDetail.fixtures';

/** An app's System Log events, one block per day. */
const meta = {
  title: 'Apps/Detail/ActivityDayList',
  component: ActivityDayList,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          'Newest first, grouped by local day. Each event is one sentence — who did what to ' +
          'whom — with its time. An event whose outcome was not a success says so in words.',
      },
    },
  },
  args: { days: groupByDay(ACTIVITY_ITEMS) },
} satisfies Meta<typeof ActivityDayList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three days of changes, one of them failed. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Ada Admin assigned the app to Pat Person')).toBeVisible();
    await expect(canvas.getByText('Outcome: Failure')).toBeVisible();
  },
};
