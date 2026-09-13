import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import Breadcrumbs from './Breadcrumbs';
import Button from './Button';
import EntityIdentity from './EntityIdentity';
import PageHeader from './PageHeader';
import WorkingSetPinButton from './WorkingSetPinButton';

/**
 * Top-of-view header bar with title, optional subtitle, status badge, leading back
 * affordance, breadcrumb trail, and trailing actions.
 */
const meta = {
  title: 'Shared/PageHeader',
  component: PageHeader,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The one header a tab keeps mounted: title with optional subtitle, status badge, leading slot (back button or breadcrumbs), trailing actions, and an `identity` region describing the entity being browsed. A tab driven by `useViewStack` swaps its contents in place rather than rendering a header per view; changing `identityKey` crossfades the region, while the `<h1>` and its badge never do.\n\n' +
          'On an entity rung the badge column is reserved for `danger` — a locked or deactivated entity should shout — and every calmer status is demoted to a dot-marked `status` fact inside the identity region, which is what holds the header to a constant height.',
      },
    },
  },
  argTypes: {
    title: { description: 'Page/section heading.' },
    subtitle: { description: 'Optional secondary line under the title.' },
    actions: { description: 'Optional trailing action node(s), right-aligned (e.g. a `Button`).' },
    badge: {
      description: 'Optional coloured badge next to the title. Variant defaults to `neutral`.',
    },
    onBack: {
      description: 'When set, renders a leading chevron-left back button before the title.',
    },
    backLabel: {
      description: 'Accessible name / tooltip for the back button. Defaults to `Back`.',
    },
    leading: {
      description: 'Custom leading-slot node; takes precedence over the default back button.',
    },
    breadcrumbs: {
      description: 'Optional breadcrumb trail rendered above the title (e.g. a `Breadcrumbs`).',
    },
    identity: {
      description:
        'Optional expanding region below the title describing the browsed entity — normally an `EntityIdentity`.',
    },
    identityKey: {
      description:
        'Stable key for the described entity. Changing it crossfades the region; leaving it alone swaps content silently.',
    },
  },
  args: {
    title: 'Groups',
  },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Default with title only. */
export const Default: Story = {};

/** Title with a subtitle. */
export const WithSubtitle: Story = {
  args: {
    title: 'Groups',
    subtitle: 'Manage Okta group membership',
  },
};

/** With a primary badge. */
export const WithBadgePrimary: Story = {
  args: {
    title: 'Groups',
    badge: { text: 'Beta', variant: 'primary' },
  },
};

/** With a success badge. */
export const WithBadgeSuccess: Story = {
  args: {
    title: 'Groups',
    badge: { text: 'Active', variant: 'success' },
  },
};

/** With a warning badge. */
export const WithBadgeWarning: Story = {
  args: {
    title: 'Groups',
    badge: { text: 'Caution', variant: 'warning' },
  },
};

/** With a danger badge. */
export const WithBadgeDanger: Story = {
  args: {
    title: 'Groups',
    badge: { text: 'Locked out', variant: 'danger' },
  },
};

/** With trailing action button. */
export const WithActions: Story = {
  args: {
    title: 'Groups',
    actions: <Button icon="plus">New Group</Button>,
  },
};

/** Full: title, subtitle, badge, and actions. */
export const Full: Story = {
  args: {
    title: 'Groups',
    subtitle: 'Manage Okta group membership',
    badge: { text: 'Beta', variant: 'primary' },
    actions: <Button icon="plus">Add Group</Button>,
  },
};

/** Drilled-in view: a back button appears in the leading slot. */
export const WithBackButton: Story = {
  args: {
    title: 'Engineering',
    subtitle: '184 members',
    onBack: fn(),
  },
};

/** Back button plus the breadcrumb trail from a view stack. */
export const WithBreadcrumbs: Story = {
  args: {
    title: 'Engineering',
    subtitle: '184 members',
    onBack: fn(),
    breadcrumbs: (
      <Breadcrumbs
        items={[
          { key: 'root', label: 'Groups', onSelect: fn() },
          { key: 'detail', label: 'Engineering' },
        ]}
      />
    ),
    actions: <Button icon="external-link">Open in Okta</Button>,
  },
};

/** The header describing a group, so the detail body opens on content instead of an identity card. */
export const WithIdentity: Story = {
  args: {
    title: 'Engineering',
    onBack: fn(),
    backLabel: 'Back to groups',
    identityKey: '00gFAKE1a2b3c4d5e6',
    identity: (
      <EntityIdentity
        rows={[
          [
            { kind: 'status', variant: 'primary', text: 'Okta group' },
            { kind: 'id', value: '00gFAKE1a2b3c4d5e6', copyLabel: 'Copy group id' },
          ],
          [
            { kind: 'metric', icon: 'users', value: '1,284', label: 'members' },
            { kind: 'metric', icon: 'bolt', value: '2', label: 'rules' },
          ],
          [
            { kind: 'text', icon: 'clock', text: 'Created 12 Mar 2021' },
            { kind: 'text', text: 'Updated 4 days ago' },
          ],
        ]}
      />
    ),
    actions: <Button icon="external-link">Open in Okta</Button>,
  },
};

/** The corner slot holding the working-set pin, parked below the page action rather than beside it. */
export const WithCornerAction: Story = {
  args: {
    ...WithIdentity.args,
    cornerAction: <WorkingSetPinButton pinned={false} onToggle={fn()} />,
  },
};

/** Already on Home. The toggle reports `aria-pressed`, not a relabelled button. */
export const WithCornerActionPinned: Story = {
  args: {
    ...WithIdentity.args,
    cornerAction: <WorkingSetPinButton pinned onToggle={fn()} />,
  },
};

/** A header with no identity region: the corner column collapses to content height. */
export const CornerActionWithoutIdentity: Story = {
  args: {
    title: 'Groups',
    subtitle: 'Browse, search, and manage groups',
    cornerAction: <WorkingSetPinButton pinned={false} onToggle={fn()} />,
  },
};

/** The same header at the narrowest supported width: with no trailing badge, the identity facts wrap within their rows. */
export const WithIdentityNarrow: Story = {
  args: WithIdentity.args,
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/** A user rung: `ACTIVE` is not `danger`, so it is a dot-marked status fact rather than a header badge. */
export const WithIdentityUser: Story = {
  args: {
    title: 'Priya Raman',
    onBack: fn(),
    backLabel: 'Back to search',
    identityKey: '00uFAKE9z8y7x6w5v',
    identity: (
      <EntityIdentity
        rows={[
          [
            { kind: 'status', variant: 'success', text: 'ACTIVE' },
            { kind: 'id', value: '00uFAKE9z8y7x6w5v', copyLabel: 'Copy user id' },
          ],
          [{ kind: 'metric', icon: 'users', value: '42', label: 'groups' }],
          [{ kind: 'text', icon: 'clock', text: 'Last login 2 days ago' }],
        ]}
      />
    ),
    actions: <Button icon="external-link">Open in Okta</Button>,
  },
};

/** A `LOCKED_OUT` user — the one status that keeps the loud badge. */
export const WithIdentityUserLockedOut: Story = {
  args: {
    title: 'Priya Raman',
    badge: { text: 'LOCKED_OUT', variant: 'danger' },
    onBack: fn(),
    backLabel: 'Back to search',
    identityKey: '00uFAKE9z8y7x6w5v',
    identity: (
      <EntityIdentity
        rows={[
          [{ kind: 'id', value: '00uFAKE9z8y7x6w5v', copyLabel: 'Copy user id' }],
          [{ kind: 'metric', icon: 'users', value: '42', label: 'groups' }],
          [{ kind: 'text', icon: 'clock', text: 'Last login 2 days ago' }],
        ]}
      />
    ),
    actions: <Button icon="external-link">Open in Okta</Button>,
  },
};

/** Two statuses on one entity at the narrowest width, both demoted to facts so the title keeps its width. */
export const WithMultipleStatusFactsNarrow: Story = {
  args: {
    title: 'Priya Raman',
    onBack: fn(),
    backLabel: 'Back to search',
    identityKey: '00uFAKE9z8y7x6w5v',
    identity: (
      <EntityIdentity
        rows={[
          [
            { kind: 'status', variant: 'success', text: 'ACTIVE' },
            { kind: 'status', variant: 'warning', text: 'PASSWORD_EXPIRED' },
            { kind: 'id', value: '00uFAKE9z8y7x6w5v', copyLabel: 'Copy user id' },
          ],
          [{ kind: 'metric', icon: 'users', value: '42', label: 'groups' }],
          [{ kind: 'text', icon: 'clock', text: 'Last login 2 days ago' }],
        ]}
      />
    ),
    actions: <Button icon="external-link">Open in Okta</Button>,
  },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/** A list rung passes no identity, so the region is absent entirely. */
export const WithoutIdentity: Story = {
  args: {
    title: 'Groups',
    subtitle: 'Browse, search, and manage groups',
    badge: { text: '1,284 Cached', variant: 'success' },
  },
};

/** A custom leading node replaces the default back button. */
export const WithCustomLeading: Story = {
  args: {
    title: 'Engineering',
    leading: (
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-primary-light text-sm font-semibold text-primary-text">
        EN
      </span>
    ),
  },
};
