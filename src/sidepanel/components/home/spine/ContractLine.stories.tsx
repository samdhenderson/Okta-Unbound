import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import ContractLine from './ContractLine';

/** The one sentence under Spine. */
const meta = {
  title: 'Components/App screens/Home/Spine/ContractLine',
  component: ContractLine,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The one sentence under Spine, stating what every task row does. It is the ' +
          'tablist’s description. While the rows are plain text it promises nothing they cannot do.',
      },
    },
  },
  args: { id: 'contract', state: 'live' },
} satisfies Meta<typeof ContractLine>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An Okta tab is open: rows lead to pages, and nothing changes before a confirm there. */
export const Connected: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Nothing changes in Okta/)).toBeInTheDocument();
  },
};

/** An Okta tab the panel cannot use (signed out, or not answering): no promise, no reason. */
export const Unreachable: Story = {
  args: { state: 'unreachable' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/once the panel can reach your Okta session/),
    ).toBeInTheDocument();
  },
};

/** No Okta tab. */
export const NoOktaTab: Story = {
  args: { state: 'no-tab' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/once an Okta admin page is open in this window/),
    ).toBeInTheDocument();
  },
};
