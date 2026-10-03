import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import AddressBar from './AddressBar';
import SessionSegment from './SessionSegment';
import GatheredChip from './GatheredChip';
import { FAKE_GROUP, FAKE_OFFER } from './storyFixtures';
import { StoryChipMark } from './StoryPlaceholders';

/** The panel's address: section, trail, entity and id. */
const meta = {
  title: 'Sidepanel/PanelTop/AddressBar',
  component: AddressBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Where the panel is: `Section › [crumbs ›] Entity`, with the entity id beneath. The ' +
          'section label and each crumb go back up to their level — this replaces the back ' +
          'button. Clicking the id copies it and confirms in place.\n\n' +
          'A long trail collapses to its first and last crumbs around a counted ellipsis. ' +
          'Trailing slots take the gathered offer chip and the session segment. It never ' +
          'describes the live Okta tab.',
      },
    },
  },
  argTypes: {
    section: { description: 'The section label. Always shown.' },
    onSectionClick: { description: 'Go back to the section root; wired only with an entity open.' },
    crumbs: { description: 'Levels between the section and the entity, root-first.' },
    name: { description: 'The open entity’s name; omit at a section root.' },
    id: { description: 'The open entity’s id, copied on click.' },
    chip: { description: 'The gathered offer chip.' },
    session: { description: 'The session segment, after the divider.' },
    fading: { description: 'Fade the path out — the first half of a navigation crossfade.' },
  },
  args: {
    section: 'Groups',
    onSectionClick: fn(),
    name: FAKE_GROUP.name,
    id: FAKE_GROUP.id,
    session: <SessionSegment state="live" onSignIn={fn()} />,
  },
} satisfies Meta<typeof AddressBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An entity open. */
export const Default: Story = {};

/** A section root. */
export const SectionRoot: Story = { args: { name: undefined, id: undefined } };

/** A deep trail, collapsed in the middle. */
export const LongTrail: Story = {
  args: {
    crumbs: [
      { key: 'a', label: 'Sales', onSelect: fn() },
      { key: 'b', label: 'Sales-EMEA', onSelect: fn() },
      { key: 'c', label: 'Benelux account managers', onSelect: fn() },
    ],
    name: 'Jane Doe',
    id: '00uFAKEjan00001',
  },
};

/** A name too long for the field truncates; the section stays whole. */
export const LongName: Story = {
  args: { name: 'engineering.platform.infrastructure.on-call.secondary-rotation' },
};

/** With the gathered chip in its trailing slot. */
export const WithChip: Story = {
  args: {
    chip: <GatheredChip open name={FAKE_OFFER.name} onShowHere={fn()} mark={<StoryChipMark />} />,
  },
};
