import type { Meta, StoryObj } from '@storybook/react-vite';
import PreviewStepDown from './PreviewStepDown';
import {
  outcomeScopeCancelled,
  outcomeScoped,
  outcomeScopePending,
  outcomeUnevaluable,
  outcomeVerified,
} from './previewFixtures';

/** From matches to would-be members, every row stated or withheld with its reason. */
const meta = {
  title: 'Components/App screens/Rules/PreviewStepDown',
  component: PreviewStepDown,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The preview’s step-down: matches, minus not in status scope, minus excluded, ' +
          'equals would be members. A row without an answer names why in place of the number. ' +
          'The user-type row is information, never subtracted. The opening line states what ' +
          'was checked, and for a partial read exactly how far it got.',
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
  argTypes: { outcome: { description: 'The finished preview.' } },
  args: { outcome: outcomeScopePending },
} satisfies Meta<typeof PreviewStepDown>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Status scope pending: matches stated, the rest withheld. */
export const ScopePending: Story = {};

/** Every fact verified: the full arithmetic. */
export const FactsVerified: Story = { args: { outcome: outcomeVerified } };

/** Users the evaluator could not decide, by reason. */
export const WithUnevaluable: Story = { args: { outcome: outcomeUnevaluable } };

/** Within a group: "Of the 1,240 members of Sales – EMEA, 312 match." */
export const GroupScoped: Story = { args: { outcome: outcomeScoped } };

/** A group walk that was cancelled: what was read, and no total. */
export const GroupScopeCancelled: Story = { args: { outcome: outcomeScopeCancelled } };
