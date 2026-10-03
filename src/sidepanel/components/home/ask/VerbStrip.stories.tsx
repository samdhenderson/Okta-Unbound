import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import VerbStrip from './VerbStrip';

const meta = {
  title: 'Home/Ask/VerbStrip',
  component: VerbStrip,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The Ask verbs as a radio group, with Run at the end of the row. Only the chosen verb ' +
          'shows its label. Run’s title quotes what running will spend (ADR-0007); it is disabled ' +
          'until every required slot is filled. Only verbs with an engine are offered.',
      },
    },
  },
  args: {
    verbs: ['compare', 'access'],
    active: 'compare',
    onPick: fn(),
    ready: false,
    running: false,
    cost: 'Takes 2 user group-list walks and 2 app-assignment walks.',
    onRun: fn(),
  },
} satisfies Meta<typeof VerbStrip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The sentence is incomplete, so Run is disabled. */
export const NotReady: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('radio', { name: 'Compare' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(canvas.getByRole('button', { name: /Run/ })).toBeDisabled();
    await userEvent.click(canvas.getByRole('radio', { name: 'Access' }));
    await expect(args.onPick).toHaveBeenCalledWith('access');
  },
};

/** Every required slot is filled. */
export const Ready: Story = {
  args: { ready: true },
  play: async ({ args, canvasElement }) => {
    const run = within(canvasElement).getByRole('button', { name: /Run/ });
    await expect(run).toHaveAttribute('title', `Compare · ${args.cost}`);
    await userEvent.click(run);
    await expect(args.onRun).toHaveBeenCalledTimes(1);
  },
};

/** A run is in flight: the verbs and Run are locked. */
export const Running: Story = {
  args: { ready: true, running: true },
};

/** The verbs are one Tab stop; the arrow keys move the choice. */
export const ArrowKeys: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const compare = canvas.getByRole('radio', { name: 'Compare' });
    await expect(compare).toHaveAttribute('tabindex', '0');
    await expect(canvas.getByRole('radio', { name: 'Access' })).toHaveAttribute('tabindex', '-1');
    compare.focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(args.onPick).toHaveBeenCalledWith('access');
  },
};
