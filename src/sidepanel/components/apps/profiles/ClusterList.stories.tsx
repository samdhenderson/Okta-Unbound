import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import ClusterList from './ClusterList';
import { WITHHELD_RESULTS } from './profiles.fixtures';

const TITLES: Record<string, string> = { role: 'Role', region: 'Region', department: 'Department' };

/** Direct assignments grouped by configuration — read, not modelled. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/ClusterList',
  component: ClusterList,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    rows: WITHHELD_RESULTS.kind === 'withheld' ? WITHHELD_RESULTS.clusters : [],
    label: 'Individual assignments, by configuration',
    attributeTitle: (name: string) => TITLES[name] ?? name,
  },
} satisfies Meta<typeof ClusterList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Largest first; a mapped value that follows its mapping says so. */
export const Clusters: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('Department = follows the mapping · Region = EMEA · Role = Standard User'),
    ).toBeVisible();
  },
};
