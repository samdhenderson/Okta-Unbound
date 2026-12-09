import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import PageHeader from './PageHeader';
import type { EntityIdentityDescriptor } from './identityDescriptor';

/** A group as `groupIdentity` describes it. Placeholder id only. */
const GROUP: EntityIdentityDescriptor = {
  key: '00gFAKEeng00001',
  name: 'engineering.all',
  rows: [
    [
      { kind: 'status', label: 'Type', variant: 'primary', text: 'Okta group' },
      { kind: 'id', value: '00gFAKEeng00001', copyLabel: 'Copy group id' },
    ],
    [
      { kind: 'metric', icon: 'users', value: '1,284', label: 'members' },
      { kind: 'metric', icon: 'bolt', value: '2', label: 'rules' },
    ],
    [
      { kind: 'text', icon: 'clock', label: 'Created', text: '12 Mar 2021' },
      { kind: 'text', label: 'Profile', text: '4 days ago' },
      { kind: 'text', label: 'Membership', text: '2 years ago' },
    ],
  ],
  link: { type: 'group', id: '00gFAKEeng00001' },
};

/** A user as `userIdentity` describes it, with an alarming status. */
const LOCKED_USER: EntityIdentityDescriptor = {
  key: '00uFAKEada00001',
  name: 'Ada Lovelace',
  rows: [
    [
      { kind: 'status', label: 'Status', variant: 'danger', text: 'LOCKED_OUT' },
      { kind: 'id', value: '00uFAKEada00001', copyLabel: 'Copy user id' },
    ],
    [{ kind: 'metric', icon: 'users', value: '42', label: 'groups' }],
    [{ kind: 'text', icon: 'clock', label: 'Last login', text: '2 days ago' }],
  ],
  link: { type: 'user', id: '00uFAKEada00001' },
};

/** The rung's facts row — the slimmed header under the panel's address bar. */
const meta = {
  title: 'Components/Design system/PageHeader',
  component: PageHeader,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The one header a tab keeps mounted, slimmed to a facts row. The panel’s address bar names the section, the entity and its id and owns the way back up, so this renders no title, badge, back button, breadcrumbs or verbs. An entity rung states its `descriptor` facts as label-over-value cells (the `id` fact goes to the address bar); a rung with no entity states one line of description. The `title` is a visually hidden `<h1>`.\n\n' +
          'A changed `descriptor.key` crossfades the facts; an unchanged one swaps silently. Sticky, the header pins, collapses, and publishes `--header-h` for the action strip.',
      },
    },
  },
  argTypes: {
    title: { description: 'What the rung is, as a visually hidden `<h1>`.' },
    subtitle: {
      description: 'A data line for a rung with no entity: names or a count, never a description.',
    },
    descriptor: { description: 'The entity; its rows render as the facts row.' },
    sticky: { description: 'Pin under the chrome, collapsing the facts.' },
    tabId: { description: 'The owning tab; with `isActive`, publishes the address.' },
    isActive: { description: 'Whether the owning tab is the visible one.' },
    trail: { description: 'The view stack’s trail, published to the address.' },
    onBack: { description: 'Pops one level; published to the address, never rendered.' },
  },
  args: {
    title: 'Groups',
  },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A section root: no subtitle, so the body opens on its first section. */
export const SectionRoot: Story = {
  args: { title: 'Groups' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'Groups' })).toBeInTheDocument();
  },
};

/** A group: type, counts and timestamps as cells, with no id — the address bar has it. */
export const GroupFacts: Story = {
  args: { title: GROUP.name, descriptor: GROUP },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Type')).toBeInTheDocument();
    await expect(canvas.queryByText('00gFAKEeng00001')).toBeNull();
  },
};

/** A locked-out user: the status fact is set in the danger ink — no badge. */
export const UserLockedOut: Story = {
  args: { title: LOCKED_USER.name, descriptor: LOCKED_USER },
};

/** The 360px floor, where the cells wrap onto further lines. */
export const GroupFactsCompact: Story = {
  args: { title: GROUP.name, descriptor: GROUP },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/** No description and no entity: only the hidden heading, so the band takes no height. */
export const Empty: Story = {};
