import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import PreviewTiles from './PreviewTiles';
import { NavigationProvider } from '../../../../contexts/NavigationContext';
import { fakeGroupName, outcomeScopePending, outcomeVerified } from './previewFixtures';

const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

/** Would be members, would join, would leave — per target group. */
const meta = {
  title: 'Components/App screens/Rules/PreviewTiles',
  component: PreviewTiles,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Per target group: how many people the rule would place there, how many join and ' +
          'how many leave. A withheld tile names its reason instead of a number — never a dash ' +
          'or a zero. Leavers stay withheld until Okta’s removal behaviour is verified.',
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
    targets: { description: 'One entry per target group, in the rule’s order.' },
    resolveGroupName: { description: 'Names the group ids.' },
  },
  args: { targets: outcomeVerified.targets, resolveGroupName: fakeGroupName },
} satisfies Meta<typeof PreviewTiles>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every fact verified, with one member whose departure could not be decided. */
export const FactsVerified: Story = {};

/** Status scope pending: every tile withheld with its reason. */
export const ScopePending: Story = { args: { targets: outcomeScopePending.targets } };

/** No target groups. */
export const Empty: Story = { args: { targets: [] } };
