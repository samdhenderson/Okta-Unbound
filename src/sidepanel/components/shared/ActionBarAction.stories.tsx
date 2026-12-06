import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ActionBarAction from './ActionBarAction';
import type { ActionDescriptor } from './actionBarTypes';

/** A verb as a group detail rung declares it. */
const action = (overrides: Partial<ActionDescriptor> = {}): ActionDescriptor => ({
  id: 'compare',
  label: 'Compare',
  icon: 'users',
  onClick: fn(),
  ...overrides,
});

/** One `ActionBar` verb as a button, inside the wrapper the strip measures. */
const meta = {
  title: 'Components/Design system/ActionBarAction',
  component: ActionBarAction,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'One `ActionDescriptor` rendered as a `Button` inside an `inline-flex` wrapper that ' +
          'carries `data-action-id`. A part of `ActionBar`, not exported from the barrel: the ' +
          'page row, its measurement probe, the tier behind **More** and the selection bar all ' +
          'render a verb through it, so a verb looks the same wherever it lands.\n\n' +
          'The descriptor decides the label, glyph, variant and availability. The strip decides ' +
          'the rest: `compact` drops the glyph when the row tightens, `variant` flattens a verb ' +
          'to `secondary` in the tier, and `size` is `xs` in the selection bar.',
      },
    },
  },
  argTypes: {
    action: { description: 'The verb: label, glyph, variant, handler and availability.' },
    compact: { description: 'Drop the icon. Set for every bar action at once, or not at all.' },
    measure: {
      description: '`full` / `compact` mark the two probe copies; omitted in the visible row.',
    },
    variant: {
      description: 'Overrides the descriptor’s variant; the tier passes `secondary`.',
    },
    size: { description: '`xs` in the selection bar; `sm`, the strip’s default, elsewhere.' },
    className: { description: 'Extra classes for the wrapper. Layout only.' },
  },
  args: { action: action() },
} satisfies Meta<typeof ActionBarAction>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A `secondary` verb with its glyph, as it sits in the page row. A press runs it. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Compare' }));
    await expect(args.action.onClick).toHaveBeenCalledTimes(1);
  },
};

/** The strip’s one `primary` verb. */
export const Primary: Story = {
  args: { action: action({ id: 'add', label: 'Add', icon: 'plus', variant: 'primary' }) },
};

/** The row tightened: every bar action drops its glyph and keeps its label. */
export const Compact: Story = {
  args: { compact: true },
};

/** In the tier behind **More** a `primary` verb is flattened to `secondary`. */
export const InTier: Story = {
  args: {
    action: action({ id: 'add', label: 'Add', icon: 'plus', variant: 'primary' }),
    variant: 'secondary',
  },
};

/** The selection bar’s register: the same verb at `xs`. */
export const SelectionSize: Story = {
  args: {
    action: action({ id: 'set-attribute', label: 'Set attribute', icon: 'pencil' }),
    size: 'xs',
  },
};

/** A run in flight: the spinner replaces the glyph and the press is blocked. */
export const Loading: Story = {
  args: { action: action({ id: 'export', label: 'Export members', loading: true }) },
};

/** Natively disabled: out of the tab order, with nothing to say about why. */
export const Disabled: Story = {
  args: { action: action({ disabled: true }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Compare' })).toBeDisabled();
  },
};

/** Unavailable with a reason: still focusable, the reason is its description, a press does nothing. */
export const Unavailable: Story = {
  args: {
    action: action({ unavailableReason: 'Comparing needs a second group in the basket.' }),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Compare' });
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toHaveAccessibleDescription(
      'Comparing needs a second group in the basket.',
    );
    await userEvent.click(button);
    await expect(args.action.onClick).not.toHaveBeenCalled();
  },
};
