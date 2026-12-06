import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import LegendItem from './LegendItem';
import { CHART_NONE_COLOR, CHART_OTHER_COLOR, INDIGO_RAMP } from '../../theme/chartPalette';

/** One chart legend entry: a swatch, a label and a trailing figure, optionally a toggle. */
const meta = {
  title: 'Components/Design system/LegendItem',
  component: LegendItem,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'One chart legend entry: a swatch painted by the caller from the theme chart palette, a label that truncates, and an optional trailing figure such as a share.\n\n' +
          'With `onToggle` it is a toggle button that reports `aria-pressed`, for a legend whose values filter a list. `disabled` keeps a bucket that cannot be picked in place but inert. Without `onToggle` it is plain content with no role.',
      },
    },
  },
  argTypes: {
    label: { description: 'The value the entry names.' },
    swatch: { description: 'A CSS `background` value from the theme chart palette.' },
    trailing: { description: 'A figure after the label, such as a share.' },
    pressed: { description: 'Whether the value is selected; reflected as `aria-pressed`.' },
    onToggle: { description: 'Makes the entry a toggle button.' },
    disabled: { description: 'Keeps the button in place but inert.' },
    tone: { description: '`muted` italicises a bucket that is not a real value.' },
  },
  args: {
    label: 'Engineering',
    swatch: INDIGO_RAMP[0],
    trailing: '31%',
    onToggle: fn(),
  },
} satisfies Meta<typeof LegendItem>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A toggle at rest. Pressing it calls `onToggle`. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const entry = within(canvasElement).getByRole('button', { name: /^Engineering/ });
    await expect(entry).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(entry);
    await expect(args.onToggle).toHaveBeenCalledTimes(1);
  },
};

/** The entry's value is selected. */
export const Pressed: Story = {
  args: { pressed: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: /^Engineering/ }),
    ).toHaveAttribute('aria-pressed', 'true');
  },
};

/** Wired to real state: each press flips `aria-pressed`. */
export const Toggling: Story = {
  render: (args) => {
    const Harness = () => {
      const [pressed, setPressed] = useState(false);
      return <LegendItem {...args} pressed={pressed} onToggle={() => setPressed((p) => !p)} />;
    };
    return <Harness />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^Engineering/ }));
    await expect(canvas.getByRole('button', { name: /^Engineering/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};

/** A blank bucket in the muted tone. */
export const Muted: Story = {
  args: { label: '(none)', swatch: CHART_NONE_COLOR, trailing: '4%', tone: 'muted' },
};

/** A folded tail that cannot be picked: the button stays, inert and without a pressed state. */
export const Disabled: Story = {
  args: {
    label: 'Other (14 values)',
    swatch: CHART_OTHER_COLOR,
    trailing: '18%',
    tone: 'muted',
    disabled: true,
  },
  play: async ({ args, canvasElement }) => {
    const entry = within(canvasElement).getByRole('button', { name: /^Other/ });
    await expect(entry).toBeDisabled();
    await expect(entry).not.toHaveAttribute('aria-pressed');
    await userEvent.click(entry, { pointerEventsCheck: 0 });
    await expect(args.onToggle).not.toHaveBeenCalled();
  },
};

/** No `onToggle`: plain content with no button role. */
export const Static: Story = {
  args: { onToggle: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvas.getByText('Engineering')).toBeVisible();
  },
};

/** No trailing figure. */
export const WithoutTrailing: Story = {
  args: { trailing: undefined },
};
