import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import ActivityListFooter from './ActivityListFooter';

/**
 * The foot of an Activity list: reveal what is held, then read 3 more pages at
 * its stated cost. Retargets the stories of the one-page *Show older events*
 * and the ten-page *Read the rest of the window*, which fold into the one
 * press here.
 */
const meta = {
  title: 'Components/App screens/Activity/ActivityListFooter',
  component: ActivityListFooter,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    viewport: { defaultViewport: 'sidepanelCompact' },
    docs: {
      description: {
        component:
          'While events read are still undrawn it offers only *Show N more* (no read). Once every event read is drawn, no read is running and older events remain, it offers *Read 3 more pages* — its cost in the button’s title.',
      },
    },
  },
  args: {
    reveal: 0,
    onReveal: fn(),
    older: { available: true, reading: false, failed: false, onReadMore: fn() },
  },
  argTypes: {
    reveal: {
      description: 'Events the next *Show N more* draws; 0 when every event read is drawn.',
    },
    onReveal: { description: 'Draw the next events already held.' },
    older: {
      description:
        'The read past where the last one stopped: whether older events remain, a read is running, the last one failed on a page.',
    },
    announcement: { description: 'What the last *Show N more* revealed, for the status.' },
  },
} satisfies Meta<typeof ActivityListFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The read stopped at its pages: the one press, its cost as the title only; how far back is the status line's. Retargets `OlderPages`. */
export const OlderPages: Story = {
  play: async ({ canvas }) => {
    const press = canvas.getByRole('button', { name: 'Read 3 more pages' });
    await expect(press).toHaveAttribute(
      'title',
      'Up to 3 requests and 3,000 events. Stoppable in the activity bar.',
    );
    await expect(canvas.queryByText('≤ 3 requests')).toBeNull();
    await expect(canvas.queryByText(/stops every 3 pages/)).toBeNull();
  },
};

/** Events read are still undrawn: only the local reveal, never a read. */
export const MoreHeld: Story = {
  args: { reveal: 50 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Show 50 more' })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Read 3 more pages' })).toBeNull();
  },
};

/** The last read failed: said beside the press. Retargets `StoppedAndFailed`. */
export const Failed: Story = {
  args: {
    older: { available: true, reading: false, failed: true, onReadMore: fn() },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Last read failed.')).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Read 3 more pages' })).toBeInTheDocument();
  },
};

/** Stopped from the activity bar: the status line says so; the foot only offers the press. */
export const StoppedFromTheBar: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/stopped from the activity bar/)).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Read 3 more pages' })).toBeInTheDocument();
  },
};

/** The last rows were revealed and the button is gone: the count is still announced. */
export const RevealedAll: Story = {
  args: { reveal: 0, announcement: 'Showing 60 of 60' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: /^Show \d+ more$/ })).toBeNull();
    await expect(canvas.getByRole('status')).toHaveTextContent('Showing 60 of 60');
  },
};

/** A read is running: nothing to press. */
export const Reading: Story = {
  args: {
    older: { available: true, reading: true, failed: false, onReadMore: fn() },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Read 3 more pages' })).toBeNull();
  },
};

/** No older events and nothing undrawn: the footer draws nothing. */
export const Whole: Story = {
  args: {
    older: { available: false, reading: false, failed: false, onReadMore: fn() },
  },
};
