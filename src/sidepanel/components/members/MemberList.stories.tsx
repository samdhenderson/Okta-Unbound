import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { MemberMfaResult } from '../../../shared/types';
import MemberList from './MemberList';
import { mockUsers } from '../../../test/mocks/fixtures';

const mfaResults = new Map<string, MemberMfaResult>(
  mockUsers.slice(0, 50).map((user, i) => [
    user.id,
    {
      userId: user.id,
      factors: [],
      enrolled: i % 3 !== 0,
      factorCount: i % 3 === 0 ? 0 : (i % 3) + 1,
      factorLabels:
        i % 3 === 0 ? [] : ['Okta Verify (Fastpass)'].concat(i % 3 === 2 ? ['SMS'] : []),
    },
  ]),
);

/** Windowed, auto-paging scrollable list of member rows with a "Load more" footer. */
const meta = {
  title: 'Components/App screens/Members/MemberList',
  component: MemberList,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Windowed, auto-paging scrollable list of member rows. Only the first `visibleCount` rows mount; the list grows via a "Load more" footer plus an IntersectionObserver sentinel, which caps DOM size for very large groups.\n\n' +
          'While `loading`, the rows are replaced by `Skeleton variant="row"` placeholders rather than a spinner, because the shape of what is coming is already known.',
      },
    },
  },
  argTypes: {
    members: { description: 'Members to display, already filtered and sorted by the caller.' },
    loading: {
      description:
        'True while the member set is being re-fetched; swaps the rows for skeleton placeholders.',
    },
    mfaResults: { description: 'Per-member MFA scan results, or null before a scan has run.' },
    mfaScanned: {
      description: 'True once a scan completed, so rows render "No MFA" for 0-factor users.',
    },
    visibleCount: { description: 'How many rows are currently mounted.' },
    onLoadMore: { description: 'Reveal the next page of rows.' },
    loadingMore: {
      description:
        'True while the member walk is still reading pages; the count row states how many have loaded.',
    },
    refreshingFrom: {
      description:
        'When the rows were read, for a roster past its TTL shown while a walk refreshes it.',
    },
    expectedTotal: {
      description:
        'The group member count, when known, for the loading count row. Omitted ⇒ no total is written.',
    },
    oktaOrigin: {
      description: 'Okta org origin for per-member Admin Console links (null when unknown).',
    },
    selectedIds: {
      description:
        'Which members are in the selection basket. May hold ids for people ticked elsewhere.',
    },
    onToggleSelect: {
      description: 'Tick or untick one member. Absent ⇒ no row renders a checkbox.',
    },
  },
  args: {
    members: mockUsers.slice(0, 20),
    loading: false,
    mfaResults: null,
    mfaScanned: false,
    visibleCount: 20,
    onLoadMore: fn(),
    oktaOrigin: null,
  },
} satisfies Meta<typeof MemberList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A short list that fits entirely within the visible window. */
export const Default: Story = {};

/** A large group with more rows than the current visible window: "Load more" shown. */
export const WithLoadMore: Story = {
  args: { members: mockUsers, visibleCount: 50 },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Load more/ }));
    await expect(args.onLoadMore).toHaveBeenCalled();
  },
};

/** MFA scan complete: factor tags or "No MFA" badges render per row. */
export const WithMfaResults: Story = {
  args: {
    members: mockUsers.slice(0, 50),
    mfaResults,
    mfaScanned: true,
    visibleCount: 50,
  },
};

/** Rows link out to the Okta Admin Console when an org origin is known. */
export const WithOktaOrigin: Story = {
  args: { oktaOrigin: 'https://example.okta.com' },
};

/** No members match the current search and filters. */
export const Empty: Story = {
  args: { members: [], visibleCount: 20 },
};

/** Reloading after a membership change: the stale rows are replaced by skeletons, not left showing figures about to change. */
export const Reloading: Story = {
  args: { loading: true },
};

/**
 * The member walk is still reading pages: the rows already loaded stay live, and
 * the count row states how many have loaded against the group's member count —
 * never the loaded number as the total.
 */
export const LoadingMore: Story = {
  args: { members: mockUsers.slice(0, 20), loadingMore: true, expectedTotal: 1000 },
  play: async ({ canvas }) => {
    // In a polite live region, so each page's new figures are announced.
    await expect(canvas.getByText(/loaded 20 of 1,000/)).toHaveAttribute('aria-live', 'polite');
    await expect(canvas.queryByText(/^Showing 20 of 20$/)).not.toBeInTheDocument();
  },
};

/**
 * A roster past its TTL, shown while a walk refreshes it: the count row says when
 * the list was read and that it is refreshing, in a polite live region.
 */
export const RefreshingStale: Story = {
  args: { members: mockUsers.slice(0, 20), refreshingFrom: Date.UTC(2026, 0, 5, 15, 42) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/as read at .*, refreshing/)).toHaveAttribute(
      'aria-live',
      'polite',
    );
  },
};

/** Still loading with no member count to hand: the total is withheld rather than invented. */
export const LoadingMoreWithoutTotal: Story = {
  args: { members: mockUsers.slice(0, 20), loadingMore: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/loaded 20 so far/)).toBeInTheDocument();
  },
};

/**
 * Selection passes straight through this list; it owns none of it. `selectedIds`
 * comes from the panel-wide basket, which resolves ids against the group's full
 * roster rather than the filtered slice handed here — so the set may name people
 * whose rows are not currently mounted, and a row only ever asks it about itself.
 */
export const WithSelection: Story = {
  args: {
    onToggleSelect: fn(),
    selectedIds: new Set([mockUsers[0].id, mockUsers[2].id]),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const checked = canvas
      .getAllByRole('checkbox')
      .filter((box) => (box as HTMLInputElement).checked);
    await expect(checked).toHaveLength(2);

    await userEvent.click(checked[0]);
    await expect(args.onToggleSelect).toHaveBeenCalledWith(mockUsers[0].id);
  },
};
