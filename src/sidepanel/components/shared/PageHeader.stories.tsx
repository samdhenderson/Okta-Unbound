import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import PageHeader from './PageHeader';
import type { EntityIdentityDescriptor } from './identityDescriptor';

/** A group as `groupIdentity` describes it. Placeholder id only. */
const GROUP: EntityIdentityDescriptor = {
  key: '00gFAKEeng00001',
  name: 'engineering.all',
  id: '00gFAKEeng00001',
  summary: {
    lead: { mark: { tone: 'primary', text: 'Okta group' }, traits: [] },
    counts: [
      { value: '1,284', label: 'members' },
      { value: '2', label: 'assigning rules' },
    ],
  },
  link: { type: 'group', id: '00gFAKEeng00001' },
};

/** A user as `userIdentity` describes it, with an alarming status. */
const LOCKED_USER: EntityIdentityDescriptor = {
  key: '00uFAKEada00001',
  name: 'Ada Lovelace',
  id: '00uFAKEada00001',
  summary: {
    lead: { mark: { tone: 'danger', text: 'Locked out' }, traits: ['Last sign-in 2 days ago'] },
    counts: [
      { value: '42', label: 'groups' },
      { value: '7', label: 'apps' },
    ],
  },
  link: { type: 'user', id: '00uFAKEada00001' },
};

/** An app as `appIdentity` describes it, its certificate close to expiry. */
const APP: EntityIdentityDescriptor = {
  key: '0oaFAKEcrm00001',
  name: 'Acme CRM',
  id: '0oaFAKEcrm00001',
  summary: {
    lead: { mark: { tone: 'success', text: 'Active' }, traits: ['SAML 2.0'] },
    counts: [
      { value: '6', label: 'assigned groups' },
      { value: '1,204', label: 'individual assignments' },
    ],
    notice: { tone: 'warning', text: 'Signing certificate expires in 12 days, Fri, Mar 12, 2027' },
  },
  link: { type: 'app', id: '0oaFAKEcrm00001', name: 'acme_crm' },
};

/** The rung's summary — the slimmed header under the panel's address bar. */
const meta = {
  title: 'Components/Design system/PageHeader',
  component: PageHeader,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The one header a tab keeps mounted, slimmed to a summary. The panel’s address bar names the section, the entity and its id and owns the way back up, so this renders no title, badge, back button, breadcrumbs or verbs. An entity rung states its `descriptor.summary` through `HeaderSummary` (a lead, counts and a notice that wrap and never truncate); a rung with no entity states one data line. Timestamps are the body’s. The `title` is a visually hidden `<h1>`.\n\n' +
          'A changed `descriptor.key` crossfades the summary; an unchanged one swaps silently. Sticky, the header pins, collapses, and publishes `--header-h` for the action strip.',
      },
    },
  },
  argTypes: {
    title: { description: 'What the rung is, as a visually hidden `<h1>`.' },
    subtitle: {
      description: 'A data line for a rung with no entity: names or a count, never a description.',
    },
    descriptor: { description: 'The entity; its summary renders through `HeaderSummary`.' },
    sticky: { description: 'Pin under the chrome, collapsing the summary.' },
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

/** A group: its type, then its counts, with no id — the address bar has it. */
export const Group: Story = {
  args: { title: GROUP.name, descriptor: GROUP },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Okta group')).toBeInTheDocument();
    await expect(canvas.getByText('assigning rules')).toBeInTheDocument();
    await expect(canvas.queryByText('00gFAKEeng00001')).toBeNull();
  },
};

/** A locked-out user: the status word is set in the danger ink — no badge. */
export const UserLockedOut: Story = {
  args: { title: LOCKED_USER.name, descriptor: LOCKED_USER },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Locked out')).toBeInTheDocument();
  },
};

/** An app with its certificate notice, at the default panel width. */
export const AppWithNotice: Story = {
  args: { title: APP.name, descriptor: APP },
  parameters: { viewport: { value: 'sidepanelDefault' } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('Signing certificate expires in 12 days, Fri, Mar 12, 2027'),
    ).toBeInTheDocument();
  },
};

/** The 360px floor: the counts stack under the lead and wrap, whole. */
export const AppCompact: Story = {
  args: { title: APP.name, descriptor: APP },
  parameters: { viewport: { value: 'sidepanelCompact' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('individual assignments')).toBeInTheDocument();
  },
};

/** A wide panel: the counts share the lead's line, behind a rule. */
export const GroupWide: Story = {
  args: { title: GROUP.name, descriptor: GROUP },
  parameters: { viewport: { value: 'sidepanelWide' } },
};

/** No description and no entity: only the hidden heading, so the band takes no height. */
export const Empty: Story = {};
