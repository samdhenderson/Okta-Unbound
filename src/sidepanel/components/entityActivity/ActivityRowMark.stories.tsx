import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import ActivityRowMark from './ActivityRowMark';

/** The 16px mark column of an Activity row. */
const meta = {
  title: 'Components/App screens/Activity/ActivityRowMark',
  component: ActivityRowMark,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The mark column carries rank without paint alone: the alert glyph for a refusal, a bar down the row edge for a notable event, the kind glyph otherwise.\n\nThe bar is absolutely positioned inside a `relative` row. The row says rank in words, so the mark is decorative.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="relative flex h-10 w-24 items-start bg-white py-2 pl-4" data-testid="host">
        {Story()}
      </div>
    ),
  ],
  args: { rank: 'standard', kind: 'membership' },
} satisfies Meta<typeof ActivityRowMark>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Kind glyph in neutral. */
export const Standard: Story = {};

/** The alert glyph in `danger`. */
export const Refused: Story = { args: { rank: 'refused', kind: 'signin' } };

/** A 3px bar on the row's left edge. */
export const Notable: Story = {
  args: { rank: 'notable', kind: 'factors' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByTestId('host').querySelector('span[aria-hidden="true"]'),
    ).not.toBeNull();
  },
};

/** A quieter glyph for a routine row. */
export const Routine: Story = { args: { rank: 'routine', kind: 'other', compact: true } };
