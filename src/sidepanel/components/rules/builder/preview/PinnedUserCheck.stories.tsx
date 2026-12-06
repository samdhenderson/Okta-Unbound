import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import PinnedUserCheck from './PinnedUserCheck';
import { fakeGroupName, pinnedOffer, pinnedVerdict } from './previewFixtures';

/** The user open in the Okta tab, checked against the draft condition. */
const meta = {
  title: 'Components/App screens/Rules/PinnedUserCheck',
  component: PinnedUserCheck,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The preview’s pinned test user: the user open in the Okta tab. Offered with its ' +
          'cost (one request and a walk of their groups) and loaded on a press — admin ' +
          'navigation never fetches on its own. Once loaded, the mark follows every edit at ' +
          'no cost, over the clause ledger that explains it.\n\n' +
          'Omitted entirely when no user is open in the Okta tab.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="w-[360px]">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    view: { description: 'The pinned user’s state: offer, loading, failed, or verdict.' },
    onCheck: { description: 'Load the pinned user.' },
    resolveGroupName: { description: 'Names group ids in the ledger.' },
  },
  args: { view: pinnedOffer, onCheck: fn(), resolveGroupName: fakeGroupName },
} satisfies Meta<typeof PinnedUserCheck>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The draft condition matches the pinned user. */
export const Matches: Story = { args: { view: pinnedVerdict('Engineering') } };

/** The draft condition does not match the pinned user. */
export const DoesNotMatch: Story = { args: { view: pinnedVerdict('Sales') } };

/** Detected, not yet read: the check and what it spends. */
export const Offer: Story = {};

/** Reading the user and their groups. */
export const Loading: Story = { args: { view: { kind: 'loading', name: 'Ada Example0' } } };

/** The user could not be read. */
export const ErrorState: Story = {
  args: { view: { kind: 'failed', name: 'Ada Example0', reason: 'groups-failed' } },
};
