import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import PanelTop from './PanelTop';
import ConnectionBanner from './ConnectionBanner';
import { useHandoffOffer } from './useHandoffOffer';
import { usePanelTopIntro } from './usePanelTopIntro';
import { Button, SelectionSummaryButton } from '../shared';
import { OktaIntentProvider, usePointingAtOkta } from '../../contexts/OktaIntentContext';
import { FAKE_GROUP, FAKE_OFFER } from './storyFixtures';
import { StoryContext, StoryTrigger } from './StoryPlaceholders';

const back = { label: 'Amara Okonkwo', onBack: fn() };
const offer = { name: FAKE_OFFER.name, onShowHere: fn(), onDismiss: fn() };

/** The panel's top chrome: the chrome bar over the path line, 96px on one white surface. */
const meta = {
  title: 'Components/App screens/Sidepanel/PanelTop/PanelTop',
  component: PanelTop,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Two rows, two subjects, 96px in all. **Row one** is the path field — Back, the ' +
          'path to what the panel is browsing, and its id — with the Menu button at the far ' +
          'right. **Row two** is the live Okta tab (the blue Okta context, with its offer), ' +
          'then Selection and Refresh, all one height.\n\n' +
          'Layout only — every live piece is a slot or plain data. When the menu opens both ' +
          'lines blur out and go inert; a changed `addressKey` crossfades the path. ' +
          '`PanelTopChrome` mounts it in the app with the real launchpad and history.',
      },
    },
  },
  argTypes: {
    trigger: { description: 'The Menu button — the launchpad trigger.' },
    address: { description: 'Section, crumbs, entity name and id.' },
    addressKey: { description: 'Identity of the place shown; a change crossfades the path.' },
    back: { description: 'The panel’s Back, leading the path field; omitted with nowhere to go.' },
    context: { description: 'The Okta context — status, ring and offer.' },
    selection: { description: 'The selection control, before Refresh.' },
    onRefresh: { description: 'Re-read whatever the panel is showing.' },
    refreshLabel: { description: "Refresh's accessible name and tooltip." },
    menu: { description: 'The launchpad overlay.' },
    menuOpen: { description: 'Both lines blur out and go inert beneath the menu.' },
    intro: { description: 'The first-run intro’s phase; `done` at rest.' },
    onSkipIntro: { description: 'Finish the intro — a tap on the surface while it plays.' },
  },
  args: {
    trigger: <StoryTrigger />,
    context: <StoryContext />,
    address: {
      section: 'Groups',
      onSectionClick: fn(),
      name: FAKE_GROUP.name,
      id: FAKE_GROUP.id,
    },
    addressKey: FAKE_GROUP.id,
    back,
    onRefresh: fn(),
  },
} satisfies Meta<typeof PanelTop>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A group open, reached from a user: Back names where it goes. */
export const DetailWithBack: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Back to Amara Okonkwo' }));
    await expect(args.back?.onBack).toHaveBeenCalledOnce();
  },
};

/** The same, at the 360px floor. */
export const DetailWithBackNarrow: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/** A section root, the first place this session: the section name alone, and no Back. */
export const SectionRoot: Story = {
  args: { address: { section: 'Groups' }, addressKey: 'groups', back: null },
};

/** Two levels deep — the crumb goes back to its own level. */
export const WithCrumbs: Story = {
  args: {
    address: {
      section: 'Users',
      onSectionClick: fn(),
      crumbs: [{ key: 'ada', label: 'Ada Lovelace', onSelect: fn() }],
      name: 'Compare users',
    },
    addressKey: 'compare',
  },
};

/** A deep Rules trail: the middle levels fold into a ⋯ that lists them. */
export const DeepTrail: Story = {
  args: {
    address: {
      section: 'Rules',
      onSectionClick: fn(),
      crumbs: [
        { key: 'r1', label: 'Eng - by department', onSelect: fn() },
        { key: 'r2', label: 'Platform - by cost center', onSelect: fn() },
        { key: 'r3', label: 'SRE - by title', onSelect: fn() },
      ],
      name: 'On-call - by team',
      id: '0prFAKEr4team4',
    },
    addressKey: '0prFAKEr4team4',
    back: { label: 'SRE - by title', onBack: fn() },
  },
};

/** No Okta tab: the pill says so in a word; the banner says what to do, with no button. */
export const NoOktaTab: Story = {
  args: {
    context: <StoryContext input={{ session: 'no-tab' }} />,
    banner: <ConnectionBanner session="no-tab" onReload={fn()} onSignIn={fn()} />,
  },
};

/** The session has ended: the pill says Signed out; the banner under the path line has the sentence and Sign in. */
export const SignedOut: Story = {
  args: {
    context: <StoryContext input={{ session: 'signed-out' }} />,
    banner: <ConnectionBanner session="signed-out" onReload={fn()} onSignIn={fn()} />,
  },
};

/** The Okta tab is not answering: Not connected on the pill, Reload Okta tab in the banner. */
export const Unreachable: Story = {
  args: {
    context: <StoryContext input={{ session: 'unreachable' }} />,
    banner: <ConnectionBanner session="unreachable" onReload={fn()} onSignIn={fn()} />,
  },
};

/** The Okta tab moved: its offer stands in the Okta context until acted on. */
export const OfferShowing: Story = {
  args: { context: <StoryContext offer={offer} /> },
};

/** The offer at the 360px floor: "Okta tab:" goes to screen-reader text, the name truncates. */
export const OfferShowingNarrow: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: { context: <StoryContext offer={offer} /> },
};

/** Something is ticked: the Selection count joins row two before Refresh, at the pill's height. */
export const WithSelection: Story = {
  args: {
    context: <StoryContext offer={offer} />,
    selection: <SelectionSummaryButton counts={{ user: 3, group: 1 }} total={4} onOpen={fn()} />,
  },
};

/** A problem state never yields to the offer: its word stays, and the name truncates. */
export const OfferWhileRateLimited: Story = {
  args: { context: <StoryContext input={{ traffic: 'cooldown' }} offer={offer} /> },
};

/** The Okta context as the live chrome feeds it: pointing at an Okta action raises its ring. */
const IntentContext = () => (
  <StoryContext input={{ session: 'signed-out', pointingAtOkta: usePointingAtOkta() }} />
);

/** Point at the banner's "Sign in" — it reloads the Okta tab — and the Okta ring lifts. */
export const PointingAtOkta: Story = {
  parameters: { motion: 'on' },
  args: {
    context: <IntentContext />,
    banner: <ConnectionBanner session="signed-out" onReload={fn()} onSignIn={fn()} />,
  },
  render: (args) => (
    <OktaIntentProvider>
      <PanelTop {...args} />
    </OktaIntentProvider>
  ),
};

/** The launchpad is open (a placeholder stands in): both lines blur out beneath it. */
export const MenuOpen: Story = {
  args: {
    trigger: <StoryTrigger expanded />,
    menuOpen: true,
    menu: (
      <div className="launchpad-column absolute inset-x-0 top-0 min-h-full bg-white text-sm text-neutral-600">
        The launchpad renders here.
      </div>
    ),
  },
};

/** The whole offer, live: move the fake Okta tab, then Show here, dismiss it, or move it back. */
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
    const live = useHandoffOffer({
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
          context={
            <StoryContext
              offer={
                live.phase === 'open' && live.entity
                  ? {
                      name: live.entity.name,
                      onShowHere: live.showHere,
                      onDismiss: () => setOkta(null),
                    }
                  : null
              }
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
 * The first-run intro, live: the sections fan out of the Menu button across the chrome
 * bar, gather back into it, the ring rolls and waves back into the U, and both lines are
 * revealed. Escape or a tap finishes it; Replay plays it again. Motion is on here; under
 * reduced motion (and in the headless test runner, which loads no stylesheet) it lands on
 * `done` at once.
 */
export const FirstRunIntro: Story = {
  parameters: { motion: 'on' },
  args: { back: null },
  render: function FirstRunIntroStory(args) {
    const intro = usePanelTopIntro({ pending: true });
    return (
      <div className="flex flex-col gap-4">
        <PanelTop
          {...args}
          trigger={<StoryTrigger introPhase={intro.phase} />}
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
