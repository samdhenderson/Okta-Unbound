import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import MenuTrigger from './MenuTrigger';
import { resolvePanelTopMark } from './usePanelTopMark';

const handlers = {
  onClick: fn(),
  onKeyDown: fn(),
};

/** The panel top's Menu button: the launchpad trigger, at rest, open and in the intro. */
const meta = {
  title: 'Components/App screens/Sidepanel/PanelTop/MenuTrigger',
  component: MenuTrigger,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    motion: 'on',
    docs: {
      description: {
        component:
          'The face of the Menu button — the Unbound mark and a chevron, glyph only at ' +
          'every width. The box around it is the spine it grows into (`LaunchpadSpine`), ' +
          'drawn here by the decorator. Its accessible name is "Menu", and its tooltip adds the chord for this ' +
          'keyboard (⌘K on macOS, Ctrl+K elsewhere). It opens the launchpad on click, Enter, ' +
          'Space or the chord — never on hover. The glyph says nothing about the Okta tab; ' +
          'it rests as the U, turns primary while the menu is open, and plays the first-run ' +
          'intro. `aria-haspopup="menu"` and `aria-expanded` name what it opens.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="launchpad-spine">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    controls: { description: 'The id of the section list it opens.' },
    mark: { description: 'The resolved glyph state.' },
    expanded: { description: 'Whether the menu is open.' },
    triggerRef: { description: 'Callback ref, for focus restore.' },
    handlers: { description: 'Click and keyboard handlers — nothing opens on hover.' },
  },
  args: {
    mark: resolvePanelTopMark({ menuOpen: false, introPhase: 'done' }),
    expanded: false,
    handlers,
  },
} satisfies Meta<typeof MenuTrigger>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At rest: the U and the chevron, in the folded spine. */
export const Rest: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Menu' });
    await expect(button).toHaveAttribute('aria-haspopup', 'menu');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button.getAttribute('title')).toMatch(/^Menu \((⌘K|Ctrl\+K)\)$/);
  },
};

/** Hovered: a wash — and the menu stays shut, so `aria-expanded` stays false. */
export const Hover: Story = {
  parameters: { pseudo: { hover: true } },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Menu' });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  },
};

/** The menu is open: the raised U in primary, the chevron turned up. */
export const MenuOpen: Story = {
  args: { mark: resolvePanelTopMark({ menuOpen: true, introPhase: 'done' }), expanded: true },
};

/** The intro gathering into the button: the ring blooms in primary. */
export const IntroGather: Story = {
  args: { mark: resolvePanelTopMark({ menuOpen: false, introPhase: 'gather' }) },
};

/** The intro's reveal: the ring waves back into the U, in primary. */
export const IntroReveal: Story = {
  args: { mark: resolvePanelTopMark({ menuOpen: false, introPhase: 'reveal' }) },
};
