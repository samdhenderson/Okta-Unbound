/**
 * @module sidepanel/components/groups/compare/GroupComparisonView.stories
 * @description Stories for {@link GroupComparisonView}, the pushed comparison rung's
 * body: reading, failed, and answered.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupComparisonView from './GroupComparisonView';
import { comparedGroup, twoGroupResult } from './comparisonFixtures';
import type { GroupComparisonResult, OktaUser } from '../../../../shared/types';

const meta = {
  title: 'Components/App screens/Groups/Compare/GroupComparisonView',
  component: GroupComparisonView,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "The comparison rung's body: it reads each group's members once while " +
          'the tab is on screen, then shows the overlap. A failed read shows no partial ' +
          'answer, and offers Try again.',
      },
    },
  },
  args: {
    groups: [
      comparedGroup('00gFAKEeng', 'Engineering', 60),
      comparedGroup('00gFAKEprod', 'Product', 45),
    ],
    compareGroups: fn(async () => twoGroupResult),
    memberCache: new Map<string, OktaUser[]>(),
    isActive: true,
  },
} satisfies Meta<typeof GroupComparisonView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Answered. */
export const Answered: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('In every group')).toBeInTheDocument();
    await expect(args.compareGroups).toHaveBeenCalledTimes(1);
  },
};

/** Reading the members — the read never resolves here. */
export const Reading: Story = {
  args: { compareGroups: fn(() => new Promise<GroupComparisonResult>(() => {})) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/Reading the members of 2 groups/),
    ).toBeInTheDocument();
  },
};

/** A group's members could not be read: no figures, and a retry. */
export const Failed: Story = {
  args: {
    compareGroups: fn(async () => {
      throw new Error('fake failure');
    }),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("The comparison didn't finish")).toBeInTheDocument();
    await expect(canvas.queryByText('In every group')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.compareGroups).toHaveBeenCalledTimes(2);
  },
};

/** Hidden tab: the read is owed, not run. */
export const HiddenTab: Story = {
  args: { isActive: false, compareGroups: fn(async () => twoGroupResult) },
  play: async ({ args }) => {
    await expect(args.compareGroups).not.toHaveBeenCalled();
  },
};
