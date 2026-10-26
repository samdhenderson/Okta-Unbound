import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import PanelTopMark from './PanelTopMark';
import { Button } from '../shared';
import { resolvePanelTopMark, type PanelTopMarkInput } from './usePanelTopMark';

/** The resting inputs; each story overrides the one row it shows. */
const REST: PanelTopMarkInput = {
  oktaTab: 'connected',
  navigating: false,
  syncing: false,
  syncFailed: false,
  traffic: 'idle',
  menuOpen: false,
  offerOpen: false,
  offerRemaining: 1,
  introPhase: 'done',
  pointingAtOkta: false,
};

const handlers = {
  onClick: fn(),
  onKeyDown: fn(),
};

/** The panel top's key mark: the launchpad trigger, in each state of its priority table. */
const meta = {
  title: 'Sidepanel/PanelTop/PanelTopMark',
  component: PanelTopMark,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    motion: 'on',
    docs: {
      description: {
        component:
          'A 48px button whose face is the Unbound mark. It opens the menu on click, Enter, ' +
          'Space or ⌘K — never on hover; a hover answers with a lift instead (a hairline ' +
          'border, a `--lift-1` shadow, the glyph up 1px). It rests as the U and becomes the ring ' +
          'whenever it is in motion or an Okta action is pointed at. It reports only the ' +
          'panel’s relationship with Okta — no tab (`dot`), detecting (ring `ripple`), ' +
          'navigating or syncing (ring `roll`), pointing at an Okta action (still ring), ' +
          'menu open (the U in primary), an offer counting down (the ring, lit keys falling), ' +
          'a failed sync (the U in danger), rest (the U). `aria-haspopup="menu"` and ' +
          '`aria-expanded` name what it opens.',
      },
    },
  },
  argTypes: {
    mark: { description: 'The resolved mark state.' },
    label: { description: 'Accessible name.' },
    expanded: { description: 'Whether the menu is open.' },
    markRef: { description: 'Callback ref, for focus restore.' },
    handlers: { description: 'Click and keyboard handlers — nothing opens on hover.' },
  },
  args: {
    mark: resolvePanelTopMark(REST),
    label: 'Open the menu',
    expanded: false,
    handlers,
  },
} satisfies Meta<typeof PanelTopMark>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Connected and idle: the U. */
export const Rest: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Open the menu' });
    await expect(button).toHaveAttribute('aria-haspopup', 'menu');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  },
};

/**
 * Hovered: the hairline border, the `--lift-1` shadow and the glyph's 1px rise —
 * and the menu stays shut, so `aria-expanded` stays false. Distinct from
 * {@link MenuOpen}'s raised primary U.
 */
export const Hover: Story = {
  parameters: { pseudo: { hover: true } },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Open the menu' });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  },
};

/** No Okta tab in the window. */
export const NoOktaTab: Story = {
  args: { mark: resolvePanelTopMark({ ...REST, oktaTab: 'none' }) },
};

/** Syncing the snapshot: the ring rolls at the default speed. */
export const Syncing: Story = {
  args: { mark: resolvePanelTopMark({ ...REST, syncing: true }) },
};

/** Looking for the Okta tab. */
export const Detecting: Story = {
  args: { mark: resolvePanelTopMark({ ...REST, oktaTab: 'detecting' }) },
};

/** The address just changed. */
export const Navigating: Story = {
  args: { mark: resolvePanelTopMark({ ...REST, navigating: true }) },
};

/** The menu is open: the raised U in primary. */
export const MenuOpen: Story = {
  args: { mark: resolvePanelTopMark({ ...REST, menuOpen: true }), expanded: true },
};

/** An offer is counting down, a third of the way through. */
export const OfferCountdown: Story = {
  args: { mark: resolvePanelTopMark({ ...REST, offerOpen: true, offerRemaining: 0.66 }) },
};

/** An action that opens an Okta tab is hovered or focused: the still ring. */
export const PointingAtOkta: Story = {
  args: { mark: resolvePanelTopMark({ ...REST, pointingAtOkta: true }) },
};

/** Toggle the pointing flag to watch the U roll into the ring and wave back. */
export const PointingToggle: Story = {
  render: function PointingToggleStory(args) {
    const [pointing, setPointing] = useState(false);
    return (
      <div className="flex flex-col items-center gap-6">
        <PanelTopMark {...args} mark={resolvePanelTopMark({ ...REST, pointingAtOkta: pointing })} />
        <Button size="sm" icon="okta-ring" onClick={() => setPointing((p) => !p)}>
          {pointing ? 'Stop pointing at Okta' : 'Point at Okta'}
        </Button>
      </div>
    );
  },
};

/** The intro's reveal: the ring waves back into the U, in primary. */
export const IntroReveal: Story = {
  args: { mark: resolvePanelTopMark({ ...REST, introPhase: 'reveal' }) },
};

/** The last snapshot sync failed. */
export const SyncFailed: Story = {
  args: { mark: resolvePanelTopMark({ ...REST, syncFailed: true }) },
};
