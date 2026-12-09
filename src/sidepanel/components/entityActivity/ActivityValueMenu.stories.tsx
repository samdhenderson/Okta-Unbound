import type { Meta, StoryObj } from '@storybook/react-vite';
import { useId, useRef, useState, type ComponentRef } from 'react';
import { expect, fn, userEvent } from 'storybook/test';
import { MenuButton } from '../shared';
import ActivityValueMenu, { type ActivityValueMenuProps } from './ActivityValueMenu';

/** Opens the menu under a pressed value, the way a row's line 2 and the sheet do. */
const Harness = (props: Omit<ActivityValueMenuProps, 'open' | 'onClose' | 'returnFocusTo'>) => {
  const [open, setOpen] = useState(false);
  const trigger = useRef<ComponentRef<'button'>>(null);
  const menuId = useId();
  return (
    <div>
      <span className="text-xs">{props.label ?? props.value}</span>
      <MenuButton
        label="Open menu"
        open={open}
        onOpenChange={setOpen}
        menuId={menuId}
        buttonRef={trigger}
      />
      <ActivityValueMenu
        {...props}
        id={menuId}
        open={open}
        onClose={() => setOpen(false)}
        returnFocusTo={trigger}
      />
    </div>
  );
};

/**
 * Only this, Exclude and Copy for a pressed value, built on the shared `Menu`. It opens in flow
 * under what was pressed; a caller adds Open or Open in Okta before Copy.
 */
const meta = {
  title: 'Components/App screens/Activity/ActivityValueMenu',
  component: ActivityValueMenu,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: {
    open: false,
    onClose: fn(),
    returnFocusTo: { current: null },
    facet: 'actor',
    value: '00uFAKEmarcus',
    label: 'Marcus Lee',
    onFilter: fn(),
  },
  render: (args) => <Harness {...args} />,
} satisfies Meta<typeof ActivityValueMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Only this sets the filter and closes the menu. */
export const OnlyThis: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open menu' }));
    await userEvent.click(await canvas.findByRole('menuitem', { name: 'Only this' }));
    await expect(args.onFilter).toHaveBeenCalledWith('actor', '00uFAKEmarcus', 'include');
    await expect(canvas.queryByRole('menu')).toBeNull();
  },
};

/** Exclude, reached from the keyboard alone. */
export const ExcludeByKeyboard: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open menu' }));
    await canvas.findByRole('menu');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(args.onFilter).toHaveBeenCalledWith('actor', '00uFAKEmarcus', 'exclude');
  },
};

/** A value no event named: the menu names the id. */
export const IdWithoutName: Story = {
  args: { label: null, value: '00uFAKEnobodyknows' },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open menu' }));
    await expect(
      await canvas.findByRole('menu', { name: 'Actions for 00uFAKEnobodyknows' }),
    ).toBeVisible();
  },
};

/** The caller's own items sit before Copy. */
export const WithExtraItems: Story = {
  args: {
    facet: 'user',
    extraItems: [{ id: 'open', label: 'Open', onSelect: fn() }],
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open menu' }));
    const names = (await canvas.findAllByRole('menuitem')).map((i) => i.textContent);
    await expect(names).toEqual(['Only this', 'Exclude', 'Open', 'Copy']);
  },
};
