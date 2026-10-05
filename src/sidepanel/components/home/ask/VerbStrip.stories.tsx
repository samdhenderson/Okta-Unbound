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
          'shows its label. Run is there only while it is on offer — a complete sentence whose ' +
          'quote waits for the reader (ADR-0013) — and its title quotes what running will spend ' +
          '(ADR-0007). Only verbs with an engine are offered.',
      },
    },
  },
  args: {
    verbs: ['compare', 'access'],
    active: 'compare',
    onPick: fn(),
    runOffered: false,
    running: false,
    cost: 'Takes 2 user group-list walks and 2 app-assignment walks.',
    onRun: fn(),
  },
} satisfies Meta<typeof VerbStrip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Run is not on offer, so it is omitted rather than shown disabled. */
export const NotReady: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('radio', { name: 'Compare' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(canvas.queryByRole('button', { name: /Run/ })).toBeNull();
    await userEvent.click(canvas.getByRole('radio', { name: 'Access' }));
    await expect(args.onPick).toHaveBeenCalledWith('access');
  },
};

/** A complete sentence whose quote waits for the reader. */
export const Ready: Story = {
  args: { runOffered: true },
  play: async ({ args, canvasElement }) => {
    const run = within(canvasElement).getByRole('button', { name: /Run/ });
    await expect(run).toHaveAttribute('title', `Compare · ${args.cost}`);
    await userEvent.click(run);
    await expect(args.onRun).toHaveBeenCalledTimes(1);
  },
};

/** A run is in flight: the verbs are locked and Run is gone. */
export const Running: Story = {
  args: { running: true },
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
