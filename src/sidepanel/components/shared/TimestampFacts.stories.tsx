import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import TimestampFacts from './TimestampFacts';

/** An entity's Okta timestamps, in the rung body rather than the header. */
const meta = {
  title: 'Components/Design system/TimestampFacts',
  component: TimestampFacts,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Where a rung states its entity’s timestamps, since the page header states none. Each is a label over its date; with `recency`, how long ago follows. A timestamp Okta did not report is left out, and with none the component renders nothing. Cells wrap rather than truncate.',
      },
    },
  },
  argTypes: {
    facts: { description: 'The timestamps, in order. `date` is the ISO string Okta reported.' },
  },
} satisfies Meta<typeof TimestampFacts>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A rule's created and updated dates, the update with how long ago. */
export const Default: Story = {
  args: {
    facts: [
      { label: 'Created', date: '2024-01-01T00:00:00.000Z' },
      { label: 'Updated', date: '2025-06-01T00:00:00.000Z', recency: true },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Created')).toBeInTheDocument();
    // The dot is its own element, so the fact is read whole.
    await expect(
      canvas.getByText((_, el) => el?.tagName === 'DD' && /· .+ ago$/.test(el.textContent ?? '')),
    ).toBeInTheDocument();
  },
};

/** A date Okta did not report is left out, not stated as a stand-in. */
export const OneMissing: Story = {
  args: {
    facts: [
      { label: 'Created', date: null },
      { label: 'Updated', date: '2025-06-01T00:00:00.000Z', recency: true },
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText('Created')).not.toBeInTheDocument();
  },
};

/** At the narrowest panel the cells stack. */
export const Narrow: Story = {
  args: Default.args,
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
