import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import ActivityEntryRow from './ActivityEntryRow';
import { toChangeEntries } from '../../activity/digest/changes';
import { GROUP_ITEMS, USER_ITEMS } from './entityActivity.fixtures';

const userEntries = toChangeEntries(USER_ITEMS);
const groupEntries = toChangeEntries(GROUP_ITEMS);

/** One row of an Activity list: an event, or a story folding several. */
const meta = {
  title: 'Components/App screens/Activity/ActivityEntryRow',
  component: ActivityEntryRow,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  decorators: [(Story) => <ul className="space-y-2">{Story()}</ul>],
  args: {
    entry: userEntries[1],
    viewpoint: 'user',
    isExpanded: false,
    onToggle: fn(),
    onPivot: fn(),
  },
} satisfies Meta<typeof ActivityEntryRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An event by Okta Workflows, closed. */
export const Event: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Show details of/ }));
    await expect(args.onToggle).toHaveBeenCalledTimes(1);
  },
};

/** The same event opened: facts, evidence and pivots. */
export const EventOpen: Story = { args: { isExpanded: true } };

/** One request that added three groups, opened. */
export const RequestStory: Story = { args: { entry: userEntries[2], isExpanded: true } };

/** A rule's burst on the group's page, opened to its first five. */
export const BurstStory: Story = {
  args: { entry: groupEntries[0], viewpoint: 'group', isExpanded: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Show 9 more' })).toBeVisible();
  },
};

/** A failed sign-in: the outcome and Okta's reason, before anything else. */
export const Failure: Story = {
  args: {
    entry: userEntries.find((entry) => entry.type === 'event' && entry.item.outcome === 'FAILURE')!,
  },
};
