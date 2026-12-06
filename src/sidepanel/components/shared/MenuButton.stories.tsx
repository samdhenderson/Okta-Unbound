import React, { useId, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { IconButtonSize } from './IconButton';
import Menu from './Menu';
import MenuButton from './MenuButton';

interface HarnessProps {
  label: string;
  /** Whether the menu starts open. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  size?: IconButtonSize;
}

/** A condition row whose ⋯ trigger opens a real `Menu` below it, as a caller wires the pair. */
const Harness: React.FC<HarnessProps> = ({ label, open: startsOpen, onOpenChange, size }) => {
  const [open, setOpen] = useState(startsOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const change = (next: boolean) => {
    onOpenChange(next);
    setOpen(next);
  };

  return (
    <div className="flex w-90 max-w-full flex-col rounded-md border border-neutral-200 bg-white p-2">
      <div className="flex items-center justify-between gap-2 text-sm text-neutral-900">
        <span>department is “Sales”</span>
        <MenuButton
          label={label}
          open={open}
          onOpenChange={change}
          menuId={menuId}
          buttonRef={triggerRef}
          {...(size ? { size } : {})}
        />
      </div>
      <Menu
        id={menuId}
        open={open}
        onClose={() => change(false)}
        returnFocusTo={triggerRef}
        label={label}
        items={[
          { id: 'dup', label: 'Duplicate', onSelect: () => undefined },
          { id: 'del', label: 'Delete', hint: 'Del', tone: 'danger', onSelect: () => undefined },
        ]}
      />
    </div>
  );
};

/** The ⋯ trigger for a `Menu`, with the menu-button ARIA already wired. */
const meta = {
  title: 'Components/Design system/MenuButton',
  component: MenuButton,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The ⋯ button that opens a `Menu`: an `IconButton` with the `more` glyph, ' +
          '`aria-haspopup="menu"`, `aria-expanded`, and `aria-controls` while the menu is ' +
          'open.\n\n' +
          'It owns no state. The caller holds `open`, renders the `Menu` below the row, and ' +
          'passes the same ref to the menu’s `returnFocusTo`. A click toggles; ↓ or ↑ on the ' +
          'closed trigger opens. The stories wire it to a real `Menu`, so `menuId` and ' +
          '`buttonRef` come from the harness.',
      },
    },
  },
  argTypes: {
    label: { description: 'Accessible name. Say what the actions are for.' },
    open: { description: 'Whether the menu is open; reflected as `aria-expanded`.' },
    onOpenChange: {
      description: 'Called with the next open state. A click toggles; ↓/↑ opens.',
    },
    menuId: { description: 'The menu’s DOM id; `aria-controls` while it is open.' },
    buttonRef: { description: 'Ref to the button. Pass the same ref to `returnFocusTo`.' },
    size: { description: 'Padding scale. Defaults to `sm`, the row-end size.' },
  },
  args: {
    label: 'More actions for “department is Sales”',
    open: false,
    onOpenChange: fn(),
    menuId: 'menu-button-story-menu',
    buttonRef: { current: null },
  },
  render: ({ label, open, onOpenChange, size }) => (
    <Harness label={label} open={open} onOpenChange={onOpenChange} {...(size ? { size } : {})} />
  ),
} satisfies Meta<typeof MenuButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closed, at the end of its row. A click opens the menu, and a second click closes it. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: /More actions/ });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(trigger);
    await expect(args.onOpenChange).toHaveBeenLastCalledWith(true);
    const menu = await canvas.findByRole('menu');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger).toHaveAttribute('aria-controls', menu.id);

    await userEvent.click(trigger);
    await waitFor(() => expect(canvas.queryByRole('menu')).toBeNull());
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  },
};

/** Open: the trigger reports expanded and names the menu it controls. */
export const Open: Story = {
  args: { open: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menu = await canvas.findByRole('menu');
    const trigger = canvas.getByRole('button', { name: /More actions/ });
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger).toHaveAttribute('aria-controls', menu.id);
  },
};

/** ↓ on the closed trigger opens the menu, as a click does. */
export const OpensOnArrowKey: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: /More actions/ }).focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(args.onOpenChange).toHaveBeenLastCalledWith(true);
    await expect(await canvas.findByRole('menu')).toBeInTheDocument();
  },
};

/** The `md` padding scale, for a trigger that is not at a row end. */
export const Medium: Story = {
  args: { size: 'md' },
};
