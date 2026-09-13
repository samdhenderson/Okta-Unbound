import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import FilterPill from './FilterPill';

/** Small toggle pill for filter panels — active (primary) or inactive (outlined). */
const meta = {
  title: 'Shared/FilterPill',
  component: FilterPill,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Small two-state toggle pill for filter panels — solid primary when active, neutral outline when inactive.\n\n' +
          'Reflects its state as `aria-pressed` and supports a disabled (dimmed, non-interactive) state. For icon-only buttons use `IconButton`; for text CTAs use `Button`.',
      },
    },
  },
  argTypes: {
    active: {
      description: 'Toggle state; when true the pill is filled and `aria-pressed` is set.',
    },
    onClick: { description: 'Called when the pill is toggled.' },
    children: { description: 'Pill label content.' },
    title: { description: 'Native tooltip text for the pill.' },
    disabled: { description: 'When true the pill is dimmed and non-interactive.' },
    inactiveClassName: {
      description: 'Optional custom classes for the inactive state (e.g. semantic colors).',
    },
  },
  args: {
    children: 'Filter label',
    onClick: fn(),
  },
} satisfies Meta<typeof FilterPill>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Inactive state — outlined. */
export const Default: Story = {
  args: { active: false },
};

/** Active state — solid primary fill. */
export const Active: Story = {
  args: { active: true },
};

/** Disabled inactive. */
export const Disabled: Story = {
  args: { active: false, disabled: true },
};

/** Disabled active. */
export const DisabledActive: Story = {
  args: { active: true, disabled: true },
};

/** With optional title tooltip. */
export const WithTitle: Story = {
  args: { active: false, title: 'Click to toggle filter' },
};

/** Focus-visible state (forced via the pseudo-states addon). */
export const Focus: Story = {
  args: { active: false },
  parameters: { pseudo: { focusVisible: true } },
};

/** Pressed state (forced via the pseudo-states addon). */
export const Pressed: Story = {
  args: { active: true },
  parameters: { pseudo: { active: true } },
};

/** Two pills side by side showing active/inactive pair. */
export const ActiveInactivePair: Story = {
  args: { active: false },
  render: (args) => (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <FilterPill {...args} active={false}>
        Inactive
      </FilterPill>
      <FilterPill {...args} active={true}>
        Active
      </FilterPill>
    </div>
  ),
};

/** Hover state (forced via the pseudo-states addon). */
export const Hover: Story = {
  args: { active: false },
  parameters: { pseudo: { hover: true } },
};

/** Wired to real state: clicking the pill flips its fill and its `aria-pressed`. */
export const Toggling: Story = {
  args: { active: false },
  render: (args) => {
    const Harness = () => {
      const [active, setActive] = useState(false);
      return (
        <FilterPill {...args} active={active} onClick={() => setActive((prev) => !prev)}>
          Active rules only
        </FilterPill>
      );
    };
    return <Harness />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pill = canvas.getByRole('button', { name: 'Active rules only' });
    await expect(pill).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(pill);
    await expect(pill).toHaveAttribute('aria-pressed', 'true');
  },
};
