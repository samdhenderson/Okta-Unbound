import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent } from 'storybook/test';
import ComparedAttributes from './ComparedAttributes';
import { PROFILES_ANALYSIS, PROFILES_ATTRIBUTES } from './profiles.fixtures';

/** *What gets compared*, folded: compared, mapped, and left out with reasons. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/ComparedAttributes',
  component: ComparedAttributes,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: { attributes: PROFILES_ATTRIBUTES },
} satisfies Meta<typeof ComparedAttributes>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before a scan: a mapped attribute's split is the scan's to read. */
export const BeforeScan: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('3 attributes compared, 3 left out.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: /What gets compared/ }));
    await expect(
      canvas.getByText(/The scan reads whether each value follows the mapping\./),
    ).toBeVisible();
    await expect(
      canvas.getAllByText('Personal to each user, so no group can hold it.'),
    ).toHaveLength(2);
  },
};

/** After a scan: the mapped attribute's follows / differs split, as read. */
export const AfterScan: Story = {
  args: { mappingSplit: PROFILES_ANALYSIS.mappingSplit, defaultOpen: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Mapped: 9 follow the mapping, 0 differ from it.')).toBeVisible();
  },
};
