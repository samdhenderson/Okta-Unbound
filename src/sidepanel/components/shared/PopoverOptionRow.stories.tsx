import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PopoverOptionRow, { type PopoverOption } from './PopoverOptionRow';

/** An option as the rule builder's value popover declares it. Fake schema only. */
const option = (overrides: Partial<PopoverOption> = {}): PopoverOption => ({
  id: 'email',
  label: 'Primary email',
  meta: 'user.email',
  metaMono: true,
  onSelect: fn(),
  ...overrides,
});

/** One `role="option"` row of a `Popover`'s listbox. */
const meta = {
  title: 'Components/Design system/PopoverOptionRow',
  component: PopoverOptionRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'One option row of a `Popover`. A part of `Popover`, not exported from the barrel; the ' +
          'stories render it inside a `role="listbox"`, the parent the role needs.\n\n' +
          'The row is never focusable: focus stays on the popover’s search field or listbox, ' +
          'and `active` is the keyboard highlight the owner points at with ' +
          '`aria-activedescendant`. The label and the meta on the right edge together name the ' +
          'row. `checked` marks the current choice with a ✓ and `aria-selected`. An option with ' +
          'a `disabledReason` stays visible, shows the reason under its label, and cannot run.',
      },
    },
  },
  argTypes: {
    option: {
      description: 'The option: `label`, `meta`, `metaMono`, `checked`, `disabledReason`.',
    },
    domId: { description: 'DOM id of the row, the target of `aria-activedescendant`.' },
    active: { description: 'Whether the keyboard highlight is on this row.' },
    onActivate: { description: 'Point the highlight here (pointer hover).' },
    onChoose: { description: 'Run the option (pointer click).' },
  },
  args: {
    option: option(),
    domId: 'popover-option-row-default',
    active: false,
    onActivate: fn(),
    onChoose: fn(),
  },
  decorators: [
    (Story, { args }) => (
      <div className="w-90 max-w-full rounded-md border border-neutral-200 bg-white p-2">
        <div
          role="listbox"
          aria-label="Choose a value"
          tabIndex={0}
          aria-activedescendant={args.active ? args.domId : undefined}
          className="flex flex-col gap-px rounded-sm"
        >
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof PopoverOptionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A label with its attribute path in the mono face. A hover asks for the highlight; a press runs it. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole('option', { name: 'Primary email user.email' });
    await expect(row).toHaveAttribute('aria-selected', 'false');
    await userEvent.hover(row);
    await expect(args.onActivate).toHaveBeenCalled();
    await userEvent.click(row);
    await expect(args.onChoose).toHaveBeenCalledTimes(1);
  },
};

/** The keyboard highlight is on this row. */
export const Active: Story = {
  args: { active: true, domId: 'popover-option-row-active' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole('option', { name: 'Primary email user.email' });
    await expect(canvas.getByRole('listbox')).toHaveAttribute('aria-activedescendant', row.id);
  },
};

/** The current choice of a choose-one set: a ✓ and `aria-selected`. */
export const Checked: Story = {
  args: {
    option: option({ id: 'dept', label: 'Department', meta: 'user.department', checked: true }),
    domId: 'popover-option-row-checked',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('option', { name: 'Department user.department', selected: true }),
    ).toBeInTheDocument();
  },
};

/** No meta: the label alone names the row. */
export const WithoutMeta: Story = {
  args: {
    option: { id: 'group', label: 'A group of conditions', onSelect: fn() },
    domId: 'popover-option-row-plain',
  },
};

/** Unavailable: the reason sits under the label, and a press does not run it. */
export const Disabled: Story = {
  args: {
    option: option({
      id: 'roles',
      label: 'Roles',
      meta: 'appuser.roles',
      disabledReason: 'App user attributes belong to mappings, not rules.',
    }),
    domId: 'popover-option-row-disabled',
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole('option', { name: 'Roles appuser.roles' });
    await expect(row).toHaveAttribute('aria-disabled', 'true');
    await expect(row).toHaveAccessibleDescription(
      'App user attributes belong to mappings, not rules.',
    );
    await userEvent.click(row);
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
};
