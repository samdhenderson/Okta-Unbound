/**
 * @module sidepanel/components/groups/compare/GroupComparisonResults.stories
 * @description Stories for {@link GroupComparisonResults}: a finished comparison of
 * two groups, of three (with the pairwise matrix), and a result with no pair counts.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupComparisonResults from './GroupComparisonResults';
import { threeGroupResult, twoGroupResult } from './comparisonFixtures';

const meta = {
  title: 'Components/App screens/Groups/Compare/GroupComparisonResults',
  component: GroupComparisonResults,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'A finished group comparison: people in any group and in every group, each ' +
          "group's members only in it and shared, and for three or more groups the members " +
          'each pair shares. The answer is computed, so it downloads in place as Download CSV.',
      },
    },
  },
  args: { result: twoGroupResult, onDownload: fn() },
} satisfies Meta<typeof GroupComparisonResults>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two groups: totals and the per-group cards, no matrix. */
export const TwoGroups: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('75')).toBeInTheDocument();
    await expect(canvas.queryByRole('table')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Download CSV' }));
    await expect(args.onDownload).toHaveBeenCalled();
  },
};

/** Three groups: the pairwise matrix states each pair's count, zero included. */
export const ThreeGroups: Story = {
  args: { result: threeGroupResult },
  play: async ({ canvasElement }) => {
    const table = within(within(canvasElement).getByRole('table'));
    await expect(table.getAllByText('Same group')).toHaveLength(3);
    await expect(table.getAllByText('15')).toHaveLength(2);
  },
};

/** A result with no pair counts withholds the matrix rather than zeroing it. */
export const NoPairCounts: Story = {
  args: { result: { ...threeGroupResult, pairwiseOverlap: undefined } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('table')).not.toBeInTheDocument();
  },
};
