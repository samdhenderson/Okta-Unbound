import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn } from 'storybook/test';
import ProportionRow from './ProportionRow';

/** The label and figures a caller draws over the bar. */
const content = (label: string, count: number, pct: number) => (
  <>
    <span className="truncate text-xs text-neutral-800">{label}</span>
    <span className="flex-shrink-0 text-xs font-medium text-neutral-600 tabular-nums">
      {count.toLocaleString()}
      <span className="ml-1 text-neutral-600">{pct}%</span>
    </span>
  </>
);

/** A full-width row whose background is a bar filled to a percentage. */
const meta = {
  title: 'Components/Design system/ProportionRow',
  component: ProportionRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'One value of a distribution: a full-width row whose background is a bar filled to ' +
          '`pct`, with the caller supplying the label and figures drawn over it.\n\n' +
          'With `onClick` the row is a button. Without it the button is `disabled`, so a ' +
          'read-only surface shows the same bar with nothing to press. `pressed` makes the row ' +
          'a toggle and reports `aria-pressed`; a row that navigates omits it and names its ' +
          'destination through `ariaLabel`. `active` paints the selected state.',
      },
    },
  },
  argTypes: {
    pct: { description: 'Share of the whole, 0 to 100. The fill is never narrower than 1.5%.' },
    children: {
      control: false,
      description: 'Foreground content, laid out as a row with its ends pushed apart.',
    },
    active: { description: 'Paints the row as selected: a ring, a wash and a stronger fill.' },
    onClick: { description: 'Omit for a row that does nothing; it then renders `disabled`.' },
    pressed: {
      description: 'The toggle state reported as `aria-pressed`. Omit for a row that is no toggle.',
    },
    ariaLabel: { description: 'Replaces the accessible name the content would give.' },
  },
  args: {
    pct: 42,
    children: content('Engineering', 420, 42),
    onClick: fn(),
  },
  decorators: [
    (Story) => (
      <div className="w-[320px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ProportionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A clickable row that is not a toggle: it reports its click and carries no pressed state. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const row = canvas.getByRole('button', { name: /Engineering/ });
    await expect(row).not.toHaveAttribute('aria-pressed');
    await userEvent.click(row);
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

/** A toggle that is on: the selected paint, and `aria-pressed` saying so. */
export const Active: Story = {
  args: { active: true, pressed: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: /Engineering/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};

/** No `onClick`: the same bar, rendered `disabled`. */
export const Disabled: Story = {
  args: { onClick: undefined },
  play: async ({ canvas }) => {
    const row = canvas.getByRole('button', { name: /Engineering/ });
    await expect(row).toBeDisabled();
    await expect(row).not.toHaveAttribute('aria-pressed');
  },
};

/** A row that leaves the surface: no pressed state, and a name that states the destination. */
export const Navigating: Story = {
  args: { ariaLabel: 'Filter Members by Engineering, 420 members. Opens the Members tab.' },
  play: async ({ canvas }) => {
    const row = canvas.getByRole('button', {
      name: 'Filter Members by Engineering, 420 members. Opens the Members tab.',
    });
    await expect(row).not.toHaveAttribute('aria-pressed');
  },
};

/** A share under the 1.5% floor still draws a sliver of fill. */
export const SmallShare: Story = {
  args: { pct: 0.2, children: content('Legal', 2, 0) },
};

const ToggleList = () => {
  const [selected, setSelected] = useState<string | null>(null);
  const rows = [
    { label: 'Engineering', count: 420, pct: 42 },
    { label: 'Sales', count: 210, pct: 21 },
    { label: 'Marketing', count: 150, pct: 15 },
  ];
  return (
    <div className="space-y-1.5">
      {rows.map((row) => (
        <ProportionRow
          key={row.label}
          pct={row.pct}
          active={selected === row.label}
          pressed={selected === row.label}
          onClick={() => setSelected(selected === row.label ? null : row.label)}
        >
          {content(row.label, row.count, row.pct)}
        </ProportionRow>
      ))}
    </div>
  );
};

/** Pressing a row turns it on, and pressing it again turns it off. */
export const TogglesOnPress: Story = {
  render: () => <ToggleList />,
  play: async ({ canvas, userEvent }) => {
    const sales = canvas.getByRole('button', { name: /Sales/ });
    await expect(sales).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(sales);
    await expect(sales).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('button', { name: /Engineering/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await userEvent.click(sales);
    await expect(sales).toHaveAttribute('aria-pressed', 'false');
  },
};
