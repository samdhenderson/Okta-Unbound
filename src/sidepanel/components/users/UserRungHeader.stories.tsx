import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import UserRungHeader from './UserRungHeader';
import type { OktaUser } from '../../../shared/types';
import type { ViewStack, ViewStackCrumb } from '../../hooks/useViewStack';
import { USERS_REPORTS, type UsersViewEntry } from '../../hooks/useUsersTabState';

/** An obviously fake user — no real org data ever ships in a story. */
const user: OktaUser = {
  id: '00uFAKE00000000000001',
  status: 'ACTIVE',
  created: '2024-03-11T09:12:00.000Z',
  lastLogin: '2026-08-17T08:41:00.000Z',
  profile: {
    login: 'user@example.com',
    email: 'user@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    department: 'Platform Engineering',
    title: 'Staff Engineer',
  },
};

/** The name most likely to wrap the `<h1>` at 360px, plus a longer status word. */
const longNameUser: OktaUser = {
  ...user,
  id: '00uFAKE00000000000002',
  status: 'PROVISIONED',
  profile: {
    ...user.profile,
    firstName: 'Wilhelmina-Constance',
    lastName: 'Featherstonehaugh-Villanueva',
  },
};

/** The crumb a pushed entry gets, as the tab's own stack names it. */
const crumb = (entry: UsersViewEntry): { key: string; label: string } => {
  switch (entry.kind) {
    case 'detail':
      return { key: `detail-${entry.userId}`, label: entry.userName };
    case 'compare':
      return { key: `compare-${entry.userId}`, label: 'Compare users' };
    case 'report':
      return { key: `report-${entry.report}`, label: USERS_REPORTS[entry.report].title };
  }
};

/** A stand-in for the tab's real `useViewStack`; the header only reads the stack. */
const makeNav = (entries: UsersViewEntry[]): ViewStack<UsersViewEntry> => {
  const trail: ViewStackCrumb[] = [
    {
      key: 'root',
      label: 'User Search',
      depth: 0,
      isCurrent: entries.length === 0,
      ...(entries.length === 0 ? {} : { onSelect: fn() }),
    },
    ...entries.map((entry, index) => ({
      ...crumb(entry),
      depth: index + 1,
      isCurrent: index === entries.length - 1,
      ...(index === entries.length - 1 ? {} : { onSelect: fn() }),
    })),
  ];

  return {
    entries,
    currentEntry: entries[entries.length - 1],
    depth: entries.length,
    isRoot: entries.length === 0,
    trail,
    transition: null,
    push: fn(),
    pop: fn(),
    popTo: fn(),
    reset: fn(),
  };
};

const searchNav = makeNav([]);
const detailNav = makeNav([{ kind: 'detail', userId: user.id, userName: 'Ada Lovelace' }]);
const longNameNav = makeNav([
  {
    kind: 'detail',
    userId: longNameUser.id,
    userName: 'Wilhelmina-Constance Featherstonehaugh-Villanueva',
  },
]);
const reportNav = makeNav([{ kind: 'report', report: 'sign-in-trouble' }]);
const compareNav = makeNav([
  { kind: 'detail', userId: user.id, userName: 'Ada Lovelace' },
  { kind: 'compare', userId: user.id, userName: 'Ada Lovelace' },
]);

/** What the Users tab's one `PageHeader` says on each rung of its view stack. */
const meta = {
  title: 'Components/App screens/Users/UserRungHeader',
  component: UserRungHeader,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'What the Users tab’s single `PageHeader` says on each rung of its view stack: **search** states nothing beyond the section, **detail** the `userIdentity` facts, **compare** the user compared from (`Name vs …`), because the subject there is two users, and **report** nothing beyond its title, because the subject there is the org. The name itself is in the panel’s address bar; here it is a visually hidden `<h1>`.\n\n' +
          'An unloaded count is absent, not `0` — `appCount: undefined` drops the metric entirely, and the group count does the same while memberships load. The header never falls back to the entity detected on the live Okta tab; that is the mark’s subject.',
      },
    },
  },
  decorators: [
    (Story: () => React.ReactElement) => (
      <div className="bg-canvas">
        <Story />
      </div>
    ),
  ],
  args: {
    nav: detailNav,
    isDetailOpen: true,
    isCompareOpen: false,
    selectedUser: user,
    membershipCount: 12,
    isLoadingMemberships: false,
    appCount: undefined,
    isActive: true,
  },
  argTypes: {
    nav: {
      description:
        'The tab’s sub-navigation stack: search → a user’s detail → comparison, or search → a report.',
    },
    isDetailOpen: { description: 'Whether a user’s detail page is the view on screen.' },
    isCompareOpen: { description: 'Whether a comparison is the view on screen.' },
    selectedUser: { description: 'The user the tab has loaded, or `null`.' },
    membershipCount: { description: 'How many groups that user is in.' },
    isLoadingMemberships: {
      description: 'True while memberships load — the group count is then omitted, not zeroed.',
    },
    appCount: {
      description:
        'How many apps the user has; `undefined` omits the metric rather than zeroing it.',
    },
    isActive: {
      description:
        'Whether the Users tab is the visible one, so a hidden panel publishes no `--header-h`.',
    },
  },
} satisfies Meta<typeof UserRungHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The detail rung, with memberships loaded and the apps count not yet known. */
export const Default: Story = {};

/** The root rung: no facts, just the section’s one-line description. */
export const SearchRung: Story = {
  args: {
    nav: searchNav,
    isDetailOpen: false,
    selectedUser: null,
    membershipCount: 0,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'User Search' }),
    ).toBeInTheDocument();
  },
};

/** The Apps pane has not answered yet, so there is no apps metric at all — not `0 apps`. */
export const DetailWithoutAppsMetric: Story = {
  args: { appCount: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('12')).toBeInTheDocument();
    await expect(canvas.queryByText('Apps')).toBeNull();
    await expect(canvas.queryByText('App')).toBeNull();
  },
};

/** The same rung once the Apps pane resolved: the metric appears, stating a fact. */
export const DetailWithAppsMetric: Story = {
  args: { appCount: 7 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Apps')).toBeInTheDocument();
  },
};

/** Exactly one app: the metric pluralises with the number rather than saying `1 apps`. */
export const DetailWithOneApp: Story = {
  args: { appCount: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('App')).toBeInTheDocument();
  },
};

/** Memberships still loading, so the group count is omitted on the same principle. */
export const Loading: Story = {
  args: { isLoadingMemberships: true, appCount: undefined },
};

/** A long display name at full width — the name lives in the address bar, so the facts keep their grid. */
export const LongDisplayName: Story = {
  args: { nav: longNameNav, selectedUser: longNameUser, membershipCount: 41, appCount: 23 },
};

/** The comparison rung: the subject is two users, so there are no facts at all. */
export const CompareRung: Story = {
  args: { nav: compareNav, isCompareOpen: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Compare users' }),
    ).toBeInTheDocument();
  },
};

/**
 * The report rung: the subject is the org, so there are no facts — the title names the
 * report and no subtitle follows. The user still loaded behind the search is not
 * this rung's subject and is never described here.
 */
export const ReportRung: Story = {
  args: { nav: reportNav, isDetailOpen: false, isCompareOpen: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Refused or locked out today' }),
    ).toBeInTheDocument();
    await expect(canvas.queryByText('12')).toBeNull();
    await expect(canvas.queryByText('user@example.com')).toBeNull();
  },
};

/** The loaded user is not yet the one this rung is for, so the push-time snapshot name stands alone. */
export const SnapshotNameOnly: Story = {
  args: { selectedUser: null },
};

/** The 360px floor, where the facts grid wraps onto a second line. */
export const Compact: Story = {
  args: { nav: longNameNav, selectedUser: longNameUser, membershipCount: 41, appCount: 23 },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
