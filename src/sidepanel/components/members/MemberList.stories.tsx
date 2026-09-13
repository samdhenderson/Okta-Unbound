import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { MemberMfaResult } from '../../../shared/types';
import { expect, userEvent, within } from 'storybook/test';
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
  title: 'Members/MemberList',
  component: MemberList,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Windowed, auto-paging scrollable list of member rows.\n\n' +
          'Mounts only the first `visibleCount` rows and grows via a "Load more" footer ' +
          'plus an IntersectionObserver sentinel, capping DOM size for very large groups ' +
          '(up to ~64k members). Each row optionally renders MFA factor tags once a scan ' +
          'completes and deep-links to the Admin Console when an org origin is known; an ' +
          'empty list shows the "no members match" message.\n\n' +
          'Rows enter through the shared `.rise-in-stagger` wrapper driven by ' +
          '`useStaggerReveal` — each row holds until it scrolls into view, then cascades ' +
          'with its batch, wired through the wrapper so `MemberRow` needs no index prop. ' +
          'While `loading`, the rows are replaced by ' +
          '`Skeleton variant="row"` placeholders rather than a spinner: the shape of what ' +
          'is coming is already known.\n\n' +
          '**Related internals:** [Types](?path=/docs/internals-types--docs)',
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

/**
 * Reloading after a membership change (a bulk removal, or a retry). The rows on
 * screen are stale, so they are replaced by row skeletons rather than left showing
 * figures that are about to change.
 */
export const Reloading: Story = {
  args: { loading: true },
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
