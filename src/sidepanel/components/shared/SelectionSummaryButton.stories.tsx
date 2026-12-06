import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ComponentType } from 'react';
import { expect, fn, within } from 'storybook/test';
import SelectionSummaryButton from './SelectionSummaryButton';

/**
 * The chrome control that reports what is in the selection basket and opens
 * the surface that manages it. Lives in the panel top's selection slot,
 * immediately left of Refresh.
 */
const meta = {
  title: 'Components/Design system/SelectionSummaryButton',
  component: SelectionSummaryButton,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Reports the size of the current selection with one glyph and one total, and opens the ' +
          'surface that manages it.\n\n' +
          '**Nothing to act on is nothing shown.** At a total of zero this renders `null` — never a ' +
          'disabled control, never a `(0)` — because the basket is in-memory and so is never merely ' +
          '"not yet read" (`docs/claims.md`).\n\n' +
          '**The breakdown is a convenience, never load-bearing.** The accessible name states the ' +
          'whole breakdown as a sentence — `"3 users, 1 group and 1 rule selected"` — at rest. Hovering ' +
          'or focusing the control spreads a white strip leftward out of it, in which one icon and ' +
          'count per kind pops in on a stagger; leaving gathers the strip back into the control. The ' +
          'strip is out of flow, so it can cover the subject beside it without moving the Refresh ' +
          'control on its other side or changing the row height. Under reduced motion it simply ' +
          'appears.\n\n' +
          '**Touch.** With no hover to disclose it, the first tap shows the strip and the second opens ' +
          'the selection.',
      },
    },
  },
  argTypes: {
    counts: {
      description:
        'One entry per **non-empty** kind. A kind with nothing selected is absent from this object — never present holding `0`.',
    },
    total: {
      description: 'How many entities are ticked across every kind. Zero renders nothing.',
    },
    onOpen: { description: 'Open the surface that manages the selection.' },
  },
  args: {
    onOpen: fn(),
  },
} satisfies Meta<typeof SelectionSummaryButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A total of zero is nothing to act on, so the control renders nothing at all. */
export const NothingSelected: Story = {
  args: { counts: {}, total: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button')).not.toBeInTheDocument();
  },
};

/** One kind selected — the plainest sentence the breakdown produces. */
export const OneKind: Story = {
  args: { counts: { user: 3 }, total: 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: '3 users selected' })).toBeInTheDocument();
  },
};

/** Two kinds join with a bare "and" — no Oxford comma. */
export const TwoKinds: Story = {
  args: { counts: { user: 3, group: 1 }, total: 4 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: '3 users and 1 group selected' }),
    ).toBeInTheDocument();
  },
};

/** Every kind at once, in the stable declared order — user, group, app, rule, policy. */
export const AllKinds: Story = {
  args: {
    counts: { user: 3, group: 1, app: 2, rule: 1, policy: 1 },
    total: 8,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', {
        name: '3 users, 1 group, 2 apps, 1 rule and 1 policy selected',
      }),
    ).toBeInTheDocument();
  },
};

/** A large count is localised with thousands separators, both at rest and in the sentence. */
export const LargeCount: Story = {
  args: { counts: { user: 1204 }, total: 1204 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: '1,204 users selected' });
    await expect(button).toBeInTheDocument();
    // The rest-state number and the (aria-hidden) breakdown both read "1,204" —
    // scope to the button so the assertion doesn't collide with the decoration.
    await expect(within(button).getByText('1,204')).toBeInTheDocument();
  },
};

/**
 * The panel's narrowest supported width (360px). The control's rest state is
 * one glyph and one number regardless of how many kinds the breakdown holds,
 * so it never grows the row even at the compact density.
 */
export const NarrowPanel: Story = {
  args: {
    counts: { user: 3, group: 1, app: 2, rule: 1, policy: 1 },
    total: 8,
  },
  decorators: [
    (Story) => (
      <div className="flex w-[360px] justify-end border border-neutral-200 p-2">
        <Story />
      </div>
    ),
  ],
};

/**
 * The leftward room the strip spreads into, standing in for the subject name
 * it covers in the panel top. Right-aligned so the control sits where it does in
 * the band's trailing group.
 */
const trailingGroup = (Story: ComponentType) => (
  <div className="flex w-[360px] justify-end p-2">
    <Story />
  </div>
);

/**
 * Focused, so the strip is open: one icon and count per kind, hanging off the
 * control's left edge. Focus is the disclosure a play function can drive for
 * real — a scripted hover dispatches events but never sets `:hover`. With motion
 * off (the Storybook default, and the reduced-motion path) it simply appears.
 */
export const Expanded: Story = {
  args: {
    counts: { user: 3, group: 1, app: 2, rule: 1, policy: 1 },
    total: 8,
  },
  decorators: [trailingGroup],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', {
      name: '3 users, 1 group, 2 apps, 1 rule and 1 policy selected',
    });
    button.focus();
    await expect(button).toHaveFocus();
  },
};

/**
 * The same disclosure with motion on: the strip spreads leftward out of the
 * control and the chips pop in nearest-first. Blur and re-focus the control (or
 * hover it) to watch the gather and the spread again.
 */
export const Spread: Story = {
  args: {
    counts: { user: 3, group: 1, rule: 1 },
    total: 5,
  },
  parameters: { motion: 'on' },
  decorators: [trailingGroup],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: '3 users, 1 group and 1 rule selected' });
    button.focus();
    await expect(button).toHaveFocus();
  },
};
