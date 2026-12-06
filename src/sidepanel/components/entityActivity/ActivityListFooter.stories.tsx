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
          'While events read are still undrawn it offers only *Show N more* (no read). Once every event read is drawn, no read is running and older events remain, it offers *Read 3 more pages* — its cost stated — with why the last read stopped short.',
      },
    },
  },
  args: {
    reveal: 0,
    onReveal: fn(),
    older: { available: true, reading: false, failed: false, onReadMore: fn() },
    stopped: 'cap',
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
    stopped: {
      description:
        'Why the last read stopped short: `cap`, `cancelled` or `failed`; `null` when it did not.',
    },
  },
} satisfies Meta<typeof ActivityListFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The read stopped at its pages: the one press, its cost and why. Retargets `OlderPages`. */
export const OlderPages: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Read 3 more pages' })).toBeInTheDocument();
    await expect(canvas.getByText('A read stops every 3 pages.')).toBeInTheDocument();
    await expect(canvas.getByText(/can be stopped from the activity bar\.$/)).toBeInTheDocument();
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

/** The last read failed on a page: said beside the press. Retargets `StoppedAndFailed`. */
export const Failed: Story = {
  args: {
    stopped: 'failed',
    older: { available: true, reading: false, failed: true, onReadMore: fn() },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^The last read failed on a page\./)).toBeInTheDocument();
  },
};

/** Stopped from the activity bar: said, and the press offered. */
export const StoppedFromTheBar: Story = {
  args: { stopped: 'cancelled' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('The read was stopped from the activity bar.'),
    ).toBeInTheDocument();
  },
};

/** A read is running: nothing to press. */
export const Reading: Story = {
  args: {
    stopped: null,
    older: { available: true, reading: true, failed: false, onReadMore: fn() },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Read 3 more pages' })).toBeNull();
  },
};

/** No older events and nothing undrawn: the footer draws nothing. */
export const Whole: Story = {
  args: {
    stopped: null,
    older: { available: false, reading: false, failed: false, onReadMore: fn() },
  },
};
