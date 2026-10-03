import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RecommendationCard from './RecommendationCard';

const meta = {
  title: 'Home/Concierge/RecommendationCard',
  component: RecommendationCard,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'One concierge card: the question, and beneath it what running it spends or what the ' +
          'reader still chooses. The whole row is the button.',
      },
    },
  },
  args: {
    text: 'What’s inside Engineering?',
    how: 'Seven pages of members, 200 to a page.',
    icon: 'chart',
    onChoose: fn(),
  },
} satisfies Meta<typeof RecommendationCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The row is one button, named by the question and described by its cost. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: args.text });
    await expect(button).toHaveAccessibleDescription(args.how);
    await userEvent.click(button);
    await expect(args.onChoose).toHaveBeenCalled();
  },
};

/** A long question wraps rather than truncating. */
export const LongText: Story = {
  args: {
    text: 'What’s inside a group that grants Salesforce — Sales Cloud (Production, EMEA)?',
    how: 'You choose a group.',
  },
};
