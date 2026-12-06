import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import LaunchpadSpine from './LaunchpadSpine';
import { resolvePanelTopMark } from './usePanelTopMark';
import { TAB_DEFS } from '../../tabs';

/** The Menu button and the launchpad's section list as one shape. */
const meta = {
  title: 'Components/App screens/Sidepanel/PanelTop/LaunchpadSpine',
  component: LaunchpadSpine,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The Menu button grown straight down into a column of every section, glyph over ' +
          'label, in `TAB_DEFS` order — never wider than the button.\n\n' +
          'Closed it is the button alone and its list is `inert`. Open, the section on ' +
          'screen carries `aria-current="page"` and the highlight rests on it, then follows ' +
          'the pointer or focus. Up and Down wrap, Home and End jump to the ends, Left ' +
          'crosses to the search field, Escape and Tab close, and choosing a section goes ' +
          'there and closes. With motion on the height springs and each section pops in as ' +
          'the growing edge passes it; under reduced motion it crossfades.',
      },
    },
  },
  decorators: [
    (Story) => (
      // Room for the open spine, which grows down from the button.
      <div className="flex h-[560px] items-start">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    open: { description: 'Whether the menu is open — the spine grows and its sections show.' },
    mark: { description: 'The resolved glyph state of the Menu button at the top.' },
    sections: { description: 'Every section, in display order.' },
    currentSection: { description: 'The section on screen: `aria-current`, and the highlight.' },
    onSelectSection: { description: 'Go to a section. The spine closes the menu afterwards.' },
    onClose: { description: 'Close the menu — Escape, Tab, and after a choice.' },
    onCrossToSearch: { description: 'Move focus to the search field — Left from a section.' },
    handlers: { description: 'Click and keyboard handlers for the Menu button.' },
  },
  args: {
    open: false,
    mark: resolvePanelTopMark({ menuOpen: false, introPhase: 'done' }),
    handlers: { onClick: fn(), onKeyDown: fn() },
    sections: TAB_DEFS,
    currentSection: 'groups',
    onSelectSection: fn(),
    onClose: fn(),
    onCrossToSearch: fn(),
  },
} satisfies Meta<typeof LaunchpadSpine>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closed: the Menu button alone, its sections folded away and out of reach. */
export const Closed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Menu' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  },
};

/** Open on Groups: every section down the spine, Groups current. */
export const Open: Story = {
  args: {
    open: true,
    mark: resolvePanelTopMark({ menuOpen: true, introPhase: 'done' }),
  },
  play: async ({ canvasElement }) => {
    const menu = within(canvasElement).getByRole('menu', { name: 'Go to' });
    await expect(within(menu).getAllByRole('menuitem')).toHaveLength(TAB_DEFS.length);
    await expect(within(menu).getByRole('menuitem', { name: 'Groups' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  },
};

/** Open at Home, the first section: the highlight rests at the top of the list. */
export const OpenAtHome: Story = {
  args: {
    open: true,
    mark: resolvePanelTopMark({ menuOpen: true, introPhase: 'done' }),
    currentSection: 'home',
  },
};

/**
 * Live, with motion on: the button opens and closes the spine, and a section
 * becomes the one on screen when chosen.
 */
export const Live: Story = {
  parameters: { motion: 'on' },
  render: function LiveSpine(args) {
    const [open, setOpen] = useState(false);
    const [current, setCurrent] = useState(args.currentSection);
    return (
      <LaunchpadSpine
        {...args}
        open={open}
        mark={resolvePanelTopMark({ menuOpen: open, introPhase: 'done' })}
        currentSection={current}
        handlers={{ onClick: () => setOpen((was) => !was), onKeyDown: () => {} }}
        onSelectSection={setCurrent}
        onClose={() => setOpen(false)}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Menu' });
    await userEvent.click(button);
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(canvas.getByRole('menuitem', { name: 'Users' }));
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByRole('menuitem', { name: 'Users', hidden: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
  },
};
