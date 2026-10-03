import type { Meta, StoryObj } from '@storybook/react-vite';
import AnswerHeadline from './AnswerHeadline';

const meta = {
  title: 'Home/Ask/AnswerHeadline',
  component: AnswerHeadline,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'An answer’s headline, painted in word by word, then its sub-lines. The words are one ' +
          'paragraph of real text, so a screen reader hears the sentence whole.',
      },
    },
  },
  args: {
    headline: 'Joe Park is in 2 groups Jon Ruiz isn’t; Jon Ruiz is in none Joe Park isn’t.',
    lines: ['They share 3 groups.'],
  },
} satisfies Meta<typeof AnswerHeadline>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A headline and one line. */
export const Default: Story = {};

/** A headline alone. */
export const HeadlineOnly: Story = { args: { lines: [] } };
