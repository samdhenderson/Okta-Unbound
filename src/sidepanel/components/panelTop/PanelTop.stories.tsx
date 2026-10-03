import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import PanelTop from './PanelTop';
import SessionSegment from './SessionSegment';
import HandoffFold from './HandoffFold';
import GatheredChip from './GatheredChip';
import { useHandoffOffer } from './useHandoffOffer';
import PanelTopMark from './PanelTopMark';
import { usePanelTopIntro } from './usePanelTopIntro';
import { resolvePanelTopMark } from './usePanelTopMark';
import { Button } from '../shared';
import { OktaIntentProvider, usePointingAtOkta } from '../../contexts/OktaIntentContext';
import { FAKE_GROUP, FAKE_OFFER } from './storyFixtures';
import { StoryChipMark, StoryMark } from './StoryPlaceholders';

const live = <SessionSegment state="live" onSignIn={fn()} />;

/** The panel's top chrome: mark, address, selection and Refresh on one white row. */
const meta = {
  title: 'Sidepanel/PanelTop/PanelTop',
  component: PanelTop,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'One white chrome row replacing the context bar, the tab rail and the session ' +
          'chrome. The mark sits at the leading edge above everything, resting as the U; the ' +
          'address field takes the remaining width, with the Okta-tab ' +
          'offer folding down over it; the selection slot and Refresh follow.\n\n' +
          'Layout only — every live piece is a slot or plain data. When the menu opens the ' +
          'row blurs out and goes inert; a changed `addressKey` crossfades the path. ' +
          '`PanelTopChrome` mounts it in the app with the real mark and launchpad.',
      },
    },
  },
  argTypes: {
    mark: { description: 'The 34px mark — the launchpad trigger.' },
    address: { description: 'Section, crumbs, entity name and id.' },
    addressKey: { description: 'Identity of the place shown; a change crossfades the path.' },
    session: { description: 'The session segment, after the divider.' },
    chip: { description: 'The gathered offer chip.' },
    fold: { description: 'The handoff fold, laid over the address field.' },
    selection: { description: 'The selection control, before Refresh.' },
    onRefresh: { description: 'Re-read whatever the panel is showing.' },
    refreshLabel: { description: "Refresh's accessible name and tooltip." },
    menu: { description: 'The launchpad overlay.' },
    menuOpen: { description: 'The row beneath the menu blurs out and goes inert.' },
    intro: { description: 'The first-run intro’s phase; `done` at rest.' },
    onSkipIntro: { description: 'Finish the intro — a tap on the surface while it plays.' },
  },
  args: {
    mark: <StoryMark />,
    address: {
      section: 'Groups',
      onSectionClick: fn(),
      name: FAKE_GROUP.name,
      id: FAKE_GROUP.id,
    },
    addressKey: FAKE_GROUP.id,
    session: live,
    onRefresh: fn(),
  },
} satisfies Meta<typeof PanelTop>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A group open, the session live. */
export const LiveEntity: Story = {};

/** A section root: the section is the current page, with no id line. */
export const SectionRoot: Story = {
  args: { address: { section: 'Groups' }, addressKey: 'groups' },
};

/** Two levels deep — the crumb goes back to its own level. */
export const WithCrumbs: Story = {
  args: {
    address: {
      section: 'Groups',
      onSectionClick: fn(),
      crumbs: [{ key: 'grp', label: FAKE_GROUP.name, onSelect: fn() }],
      name: 'Jane Doe',
      id: '00uFAKEjan00001',
    },
    addressKey: '00uFAKEjan00001',
  },
};

/** The session has ended: "Sign in" replaces "Live". */
export const SignedOut: Story = {
  args: { session: <SessionSegment state="signed-out" onSignIn={fn()} /> },
};

/** The mark as the live chrome feeds it: the U, the ring while an Okta action is pointed at. */
const IntentMark = () => <StoryMark pointingAtOkta={usePointingAtOkta()} />;

/**
 * Point at "Sign in" — it reloads the Okta tab, so it wears the still ring — and
 * the mark rolls from the U into the ring; leave it and the mark waves back.
 */
export const PointingAtOkta: Story = {
  parameters: { motion: 'on' },
  args: {
    mark: <IntentMark />,
    session: <SessionSegment state="signed-out" onSignIn={fn()} />,
  },
  render: (args) => (
    <OktaIntentProvider>
      <PanelTop {...args} />
    </OktaIntentProvider>
  ),
};

/** The Okta tab moved: the offer is folded down over the address field. */
export const OfferFolded: Story = {
  args: {
    fold: (
      <HandoffFold
        open
        name={FAKE_OFFER.name}
        paused={false}
        onShowHere={fn()}
        onHoverChange={fn()}
      />
    ),
  },
};

/** The countdown ran out: the offer waits as a chip at the end of the path. */
export const GatheredChipShown: Story = {
  name: 'Gathered chip',
  args: {
    chip: <GatheredChip open name={FAKE_OFFER.name} onShowHere={fn()} mark={<StoryChipMark />} />,
  },
};

/** The launchpad is open (a placeholder stands in): the row blurs out beneath it. */
export const MenuOpen: Story = {
  args: {
    menuOpen: true,
    menu: (
      <div className="absolute inset-x-0 top-0 min-h-full rounded-md border border-t-0 border-neutral-200 bg-white py-3 pr-3 pl-14.5 text-sm text-neutral-600">
        The launchpad renders here.
      </div>
    ),
  },
};

/** The whole offer, live: move the fake Okta tab and watch fold → countdown → chip. */
export const OfferLive: Story = {
  render: function OfferLiveStory(args) {
    const [okta, setOkta] = useState<{ key: string; name: string } | null>({
      key: FAKE_GROUP.id,
      name: FAKE_GROUP.name,
    });
    const [panel, setPanel] = useState<{ key: string; name: string }>({
      key: FAKE_GROUP.id,
      name: FAKE_GROUP.name,
    });
    const offer = useHandoffOffer({
      oktaEntity: okta,
      panelEntityKey: panel.key,
      onShowHere: (key) => setPanel({ key, name: okta?.name ?? key }),
    });
    return (
      <div className="flex flex-col gap-4">
        <PanelTop
          {...args}
          address={{ section: 'Groups', onSectionClick: fn(), name: panel.name, id: panel.key }}
          addressKey={panel.key}
          fold={
            <HandoffFold
              open={offer.phase === 'open'}
              name={offer.entity?.name ?? ''}
              paused={offer.paused}
              onShowHere={offer.showHere}
              onHoverChange={offer.setPaused}
            />
          }
          chip={
            <GatheredChip
              open={offer.phase === 'gathered'}
              name={offer.entity?.name ?? ''}
              onShowHere={offer.showHere}
              mark={<StoryChipMark />}
            />
          }
        />
        <div className="flex gap-2 px-4">
          <Button size="sm" onClick={() => setOkta({ ...FAKE_OFFER })}>
            Okta tab → {FAKE_OFFER.name}
          </Button>
          <Button size="sm" onClick={() => setOkta({ key: panel.key, name: panel.name })}>
            Okta tab → the panel’s entity
          </Button>
        </div>
      </div>
    );
  },
};

/**
 * The first-run intro, live: the sections fan out of the mark across the address
 * field, gather back into it, the ring rolls and waves back into the U, and the row is revealed. Escape or a tap finishes it;
 * Replay plays it again. Motion is on here; under reduced motion (and in the
 * headless test runner, which loads no stylesheet) it lands on `done` at once.
 */
export const FirstRunIntro: Story = {
  parameters: { motion: 'on' },
  render: function FirstRunIntroStory(args) {
    const intro = usePanelTopIntro({ pending: true });
    const mark = resolvePanelTopMark({
      oktaTab: 'connected',
      navigating: false,
      syncing: false,
      syncFailed: false,
      traffic: 'idle',
      menuOpen: false,
      offerOpen: false,
      offerRemaining: 1,
      introPhase: intro.phase,
      pointingAtOkta: false,
    });
    return (
      <div className="flex flex-col gap-4">
        <PanelTop
          {...args}
          mark={
            <PanelTopMark
              mark={mark}
              label="Open the menu"
              expanded={false}
              handlers={{
                onPointerEnter: fn(),
                onPointerLeave: fn(),
                onClick: fn(),
                onKeyDown: fn(),
              }}
            />
          }
          intro={intro.phase}
          onSkipIntro={intro.skip}
        />
        <div className="px-4">
          <Button size="sm" onClick={intro.replay}>
            Replay the intro
          </Button>
        </div>
      </div>
    );
  },
};
