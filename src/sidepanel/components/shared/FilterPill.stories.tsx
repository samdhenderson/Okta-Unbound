import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import FilterPill from './FilterPill';

/** Small toggle pill for filter panels — active (primary) or inactive (outlined). */
const meta = {
  title: 'Components/Design system/FilterPill',
  component: FilterPill,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Small two-state toggle pill for filter panels — solid primary when active, neutral outline when inactive.\n\n' +
          'Reflects its state as `aria-pressed`. Two ways to stand a pill down: `disabled` (native — dimmed, click-proof, skipped by Tab) for a pill whose own label says why, and `unavailableReason` (`aria-disabled` — dimmed, activation suppressed, **still focusable**) for a pill that has to state a reason a keyboard user can reach. For icon-only buttons use `IconButton`; for text CTAs use `Button`.',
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
    disabled: {
      description:
        'When true the pill is dimmed and natively disabled — click-proof and skipped by Tab. Only for a pill that explains itself.',
    },
    unavailableReason: {
      description:
        'Why the pill cannot be used. Present stands the pill down as `aria-disabled` — focusable, with this sentence as its accessible description.',
    },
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

/**
 * Stood down with a reason. Unlike `disabled`, the pill keeps its place in the tab
 * order, so a keyboard user lands on it and hears why it cannot be used.
 */
export const Unavailable: Story = {
  args: {
    active: false,
    children: 'Used by rules',
    unavailableReason:
      'The group rules have not been read, so which attributes they use is unknown.',
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const pill = canvas.getByRole('button', { name: 'Used by rules' });

    // Reachable by Tab — the whole point of `aria-disabled` over `disabled`.
    await userEvent.tab();
    await expect(pill).toHaveFocus();

    // And it says why, to assistive tech, not just to a hovering pointer.
    await expect(pill).toHaveAttribute('aria-disabled', 'true');
    await expect(pill).toHaveAccessibleDescription(
      'The group rules have not been read, so which attributes they use is unknown.',
    );

    // Focusable, but not operable: the click is suppressed.
    await userEvent.click(pill);
    await expect(args.onClick).not.toHaveBeenCalled();
  },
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
