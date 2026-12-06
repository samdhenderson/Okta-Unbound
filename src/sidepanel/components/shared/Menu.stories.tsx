import React, { useId, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import Button from './Button';
import Menu, { type MenuEntry } from './Menu';
import MenuButton from './MenuButton';

/** The comparison row's ⋯ menu from the rule builder handoff. */
function comparisonItems(run: (what: string) => void, ignoreCase: boolean): MenuEntry[] {
  return [
    {
      id: 'case',
      label: 'Ignore case',
      hint: 'adds lower case',
      checked: ignoreCase,
      onSelect: () => run('Ignore case'),
    },
    { id: 'negate', label: 'Change to “is not”', onSelect: () => run('Change to “is not”') },
    { kind: 'divider', id: 'd1' },
    {
      id: 'up',
      label: 'Move up',
      hint: 'Alt ↑',
      disabledReason: 'Already first',
      onSelect: () => run('Move up'),
    },
    { id: 'down', label: 'Move down', hint: 'Alt ↓', onSelect: () => run('Move down') },
    { id: 'dup', label: 'Duplicate', onSelect: () => run('Duplicate') },
    { kind: 'divider', id: 'd2' },
    { id: 'del', label: 'Delete', hint: 'Del', tone: 'danger', onSelect: () => run('Delete') },
  ];
}

/** A condition row with its ⋯ trigger; the menu opens below the whole row. */
const Harness: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [ran, setRan] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const label = 'More actions for “department is Sales”';

  return (
    <div className="flex w-90 max-w-full flex-col gap-3">
      <div className="flex flex-col rounded-md border border-neutral-200 bg-white p-2">
        <div className="flex items-center justify-between gap-2 text-sm text-neutral-900">
          <span>department is “Sales”</span>
          <MenuButton
            label={label}
            open={open}
            onOpenChange={setOpen}
            menuId={menuId}
            buttonRef={triggerRef}
          />
        </div>
        <Menu
          id={menuId}
          open={open}
          onClose={() => setOpen(false)}
          returnFocusTo={triggerRef}
          label={label}
          items={comparisonItems(setRan, false)}
        />
      </div>
      <p role="status" className="text-sm text-neutral-700">
        {ran ? `Ran ${ran}` : 'Nothing run'}
      </p>
      <Button size="sm">Somewhere else</Button>
    </div>
  );
};

/** The ⋯ overflow menu: verbs for one row, opening in flow below it. */
const meta = {
  title: 'Components/Design system/Menu',
  component: Menu,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The ⋯ overflow menu for a row or group, paired with `MenuButton`. It renders **in ' +
          'flow, below the row** (never portalled), 272px wide and never wider than its ' +
          'container.\n\n' +
          'WAI-ARIA menu: `role="menu"`, `menuitem` / `menuitemcheckbox` items, roving real ' +
          'focus. ↑/↓ wrap across every item, disabled ones included, Home/End jump, Enter or Space runs, Escape ' +
          'closes and returns focus to the trigger; an outside pointer-down or Tab closes. ' +
          'Each item carries a hint on the right; `tone: "danger"` marks a destructive verb; a ' +
          'disabled item stays visible with its reason underneath.',
      },
    },
  },
  argTypes: {
    open: { description: 'Whether the menu is showing. Closed, it renders nothing.' },
    onClose: { description: 'Escape, outside pointer-down, Tab, or after an item runs.' },
    returnFocusTo: {
      description: 'The trigger. Focus returns here; a press on it is not outside.',
    },
    label: { description: 'Accessible name of the menu.' },
    items: {
      description: 'Items (`label`, `hint`, `tone`, `checked`, `disabledReason`) and dividers.',
    },
    id: { description: 'DOM id — the trigger’s `aria-controls`.' },
    align: { description: 'Edge to align with: `start` or `end` (default).' },
  },
  args: {
    open: true,
    onClose: fn(),
    returnFocusTo: { current: null },
    label: 'More actions for “department is Sales”',
    items: comparisonItems(fn(), true),
  },
  decorators: [
    (Story) => (
      <div className="flex w-90 max-w-full flex-col">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Menu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The menu on its own: a ✓ toggle, hints, dividers, a disabled item with its reason, a danger verb. */
export const Default: Story = {};

/** Group menu: an `Ungroup` that would change meaning is disabled, with the reason spelled out. */
export const GroupMenu: Story = {
  args: {
    label: 'More actions for “none of 3 conditions”',
    items: [
      {
        id: 'group',
        label: 'Group with next',
        disabledReason: 'Nothing below to group with',
        onSelect: fn(),
      },
      {
        id: 'ungroup',
        label: 'Ungroup',
        disabledReason:
          'Change to all or any first. Ungrouping “none of” would change what it means.',
        onSelect: fn(),
      },
      { kind: 'divider', id: 'd1' },
      { id: 'dup', label: 'Duplicate group', onSelect: fn() },
      { kind: 'divider', id: 'd2' },
      { id: 'del', label: 'Delete group', hint: '3 inside', tone: 'danger', onSelect: fn() },
    ],
  },
};

/** Opens on the first enabled item; arrows land on the disabled one too; Enter runs and returns focus. */
export const KeyboardSelection: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: /More actions/ });

    await userEvent.click(trigger);
    const menu = await canvas.findByRole('menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(
      canvas.getByRole('menuitemcheckbox', { name: 'Ignore case' }),
    );

    // Change to "is not" → Move up (disabled, but focusable so its reason is read).
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    const moveUp = canvas.getByRole('menuitem', { name: 'Move up' });
    expect(document.activeElement).toBe(moveUp);
    expect(moveUp).toHaveAccessibleDescription('Already first');

    // Enter and Space do nothing on it; the menu stays open.
    await userEvent.keyboard('{Enter} ');
    expect(menu.isConnected).toBe(true);
    expect(canvas.getByRole('status')).toHaveTextContent('Nothing run');

    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(canvas.getByRole('menuitem', { name: 'Move down' }));

    // Wraps from the last item to the first.
    await userEvent.keyboard('{End}');
    expect(document.activeElement).toBe(canvas.getByRole('menuitem', { name: 'Delete' }));
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(
      canvas.getByRole('menuitemcheckbox', { name: 'Ignore case' }),
    );

    await userEvent.keyboard('{End}{Enter}');
    await waitFor(() => expect(menu.isConnected).toBe(false));
    expect(canvas.getByRole('status')).toHaveTextContent('Ran Delete');
    expect(document.activeElement).toBe(trigger);
  },
};

/** A disabled item is announced as such and cannot run, even from a click. */
export const DisabledItem: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /More actions/ }));
    const moveUp = await canvas.findByRole('menuitem', { name: 'Move up' });
    expect(moveUp).toHaveAttribute('aria-disabled', 'true');
    expect(moveUp).toHaveAccessibleDescription('Already first');

    await userEvent.click(moveUp);
    expect(canvas.getByRole('menu')).toBeInTheDocument();
    expect(canvas.getByRole('status')).toHaveTextContent('Nothing run');
  },
};

/** Escape returns focus to the trigger; ↓ on the trigger reopens; an outside press closes. */
export const Dismissal: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: /More actions/ });

    await userEvent.click(trigger);
    await canvas.findByRole('menu');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(trigger);

    await userEvent.keyboard('{ArrowDown}');
    await canvas.findByRole('menu');
    expect(document.activeElement).toBe(
      canvas.getByRole('menuitemcheckbox', { name: 'Ignore case' }),
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Somewhere else' }));
    await waitFor(() => expect(canvas.queryByRole('menu')).toBeNull());
    expect(canvas.getByRole('status')).toHaveTextContent('Nothing run');
  },
};
