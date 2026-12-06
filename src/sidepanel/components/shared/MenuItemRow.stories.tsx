import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import MenuItemRow, { type MenuItem } from './MenuItemRow';

/** A menu item as the rule builder's ⋯ menu declares it. */
const item = (overrides: Partial<MenuItem> = {}): MenuItem => ({
  id: 'down',
  label: 'Move down',
  onSelect: fn(),
  ...overrides,
});

/** One row of a `Menu`: label, hint, and a disabled item's reason. */
const meta = {
  title: 'Components/Design system/MenuItemRow',
  component: MenuItemRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'One row of a `Menu`. A part of `Menu`, not exported from the barrel; the stories ' +
          'render it inside a `role="menu"` container, the parent the role needs.\n\n' +
          'The row is a `menuitem`, or a `menuitemcheckbox` when the item carries `checked`. A ' +
          'hint sits on the right edge and is the row’s description. `tone: "danger"` marks a ' +
          'destructive verb. An item with a `disabledReason` stays visible and focusable, shows ' +
          'the reason under its label in place of the hint, and cannot run.',
      },
    },
  },
  argTypes: {
    item: { description: 'The item: `label`, `hint`, `tone`, `checked`, `disabledReason`.' },
    domId: { description: 'DOM id of the row.' },
    itemRef: { description: 'Ref callback the menu uses to move focus here.' },
    onActivate: { description: 'Point the menu’s focus here (pointer hover).' },
    onChoose: { description: 'Run the item (pointer click).' },
  },
  args: {
    item: item(),
    domId: 'menu-item-row-default',
    itemRef: fn(),
    onActivate: fn(),
    onChoose: fn(),
  },
  decorators: [
    (Story) => (
      <div
        role="menu"
        aria-label="More actions for “department is Sales”"
        className="flex w-68 max-w-full flex-col gap-px rounded-md border border-neutral-200 bg-white p-1.5"
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MenuItemRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An ordinary action. A press runs it. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('menuitem', { name: 'Move down' }));
    await expect(args.onChoose).toHaveBeenCalledTimes(1);
  },
};

/** A hint on the right edge, read as the row's description. */
export const WithHint: Story = {
  args: { item: item({ hint: 'Alt ↓' }), domId: 'menu-item-row-hint' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('menuitem', { name: 'Move down' })).toHaveAccessibleDescription(
      'Alt ↓',
    );
  },
};

/** A destructive verb. */
export const Danger: Story = {
  args: {
    item: item({ id: 'del', label: 'Delete', hint: 'Del', tone: 'danger' }),
    domId: 'menu-item-row-danger',
  },
};

/** A toggle that is on: a `menuitemcheckbox` with its ✓. */
export const Checked: Story = {
  args: {
    item: item({ id: 'case', label: 'Ignore case', hint: 'adds lower case', checked: true }),
    domId: 'menu-item-row-checked',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('menuitemcheckbox', { name: 'Ignore case' })).toBeChecked();
  },
};

/** The same toggle off: the ✓ keeps its space, so the label does not shift. */
export const Unchecked: Story = {
  args: {
    item: item({ id: 'case', label: 'Ignore case', hint: 'adds lower case', checked: false }),
    domId: 'menu-item-row-unchecked',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('menuitemcheckbox', { name: 'Ignore case' })).not.toBeChecked();
  },
};

/** Unavailable: the reason replaces the hint, and neither a press nor a hover reaches the menu. */
export const Disabled: Story = {
  args: {
    item: item({ id: 'up', label: 'Move up', hint: 'Alt ↑', disabledReason: 'Already first' }),
    domId: 'menu-item-row-disabled',
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole('menuitem', { name: 'Move up' });
    await expect(row).toHaveAttribute('aria-disabled', 'true');
    await expect(row).toHaveAccessibleDescription('Already first');
    await userEvent.click(row);
    await expect(args.onChoose).not.toHaveBeenCalled();
    await expect(args.onActivate).not.toHaveBeenCalled();
  },
};
