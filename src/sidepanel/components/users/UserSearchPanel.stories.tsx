import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import UserSearchPanel from './UserSearchPanel';
import AlertMessage from '../shared/AlertMessage';
import { selectionStore } from '../../selection/selectionStore';
import { mockUsers } from '../../../test/mocks/fixtures';

/** The Users tab's search surface: search box, detected-user banner, results, empty state. */
const meta = {
  title: 'Users/UserSearchPanel',
  component: UserSearchPanel,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Users tab\'s "find a user" surface: the search box, the manual-load detected-user banner, the search results and the pre-search empty state.\n\n' +
          "The debounced query, the banner's visibility and the results are all owned by `useUsersTabState`, so this panel renders without touching Okta. Its parts render as siblings of the tab body (a fragment), and the `alerts` slot carries the tab's merged error / result banners between the search box and the results.\n\n" +
          "The one thing the panel owns itself is this rung's tie to the selection basket (`useRungSelection`), which backs the results' checkbox column. `searchUsers` returns at most twenty rows and cannot be filtered by profile attribute, so a cohort is assembled here **across** searches, one person at a time — nothing clears the basket when a new query replaces the rows, and the readout above the results counts the basket rather than the ticked rows on screen, because most of a growing cohort is off-screen by construction.\n\n" +
          '**Related internals:** [Hooks](?path=/docs/internals-hooks--docs)',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        <Story />
      </div>
    ),
  ],
  args: {
    searchQuery: '',
    onSearchQueryChange: fn(),
    onClearSearch: fn(),
    isSearching: false,
    searchResults: [],
    onSelectUser: fn(),
    hasSelectedUser: false,
    hasError: false,
  },
  argTypes: {
    searchQuery: { description: 'Current search box value.' },
    onSearchQueryChange: {
      description: "Invoked on every keystroke; the caller's debounce decides when to search.",
    },
    onClearSearch: {
      description: "Clears the search, selection and banners (the search box's clear button).",
    },
    isSearching: { description: 'True while a debounced search is in flight.' },
    searchResults: {
      description: 'Latest committed search results; an empty array renders no results block.',
    },
    onSelectUser: { description: 'Invoked with the chosen user when a result row is clicked.' },
    hasSelectedUser: {
      description: 'Whether a user is selected — hides the results and the empty state.',
    },
    hasError: { description: 'Whether the tab is showing an error — suppresses the empty state.' },
    alerts: {
      description:
        "The tab's merged error / result banners, rendered between the search box and the results.",
    },
  },
} satisfies Meta<typeof UserSearchPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing searched yet — the empty state invites a search. */
export const Default: Story = {};

/** A query is being typed and its debounced search is in flight. */
export const Searching: Story = {
  args: { searchQuery: 'ada', isSearching: true },
};

/** Committed search results, each row selectable. */
export const WithResults: Story = {
  args: { searchQuery: 'ada', searchResults: mockUsers.slice(10, 14) },
};

/** The tab's merged error channel, rendered through the `alerts` slot. */
export const WithError: Story = {
  args: {
    searchQuery: 'ada',
    hasError: true,
    alerts: <AlertMessage message={{ text: 'Failed to search users', type: 'danger' }} />,
  },
};

/** A user is selected — the results and the empty state give way to the detail panel. */
export const UserSelected: Story = {
  args: { hasSelectedUser: true, searchResults: mockUsers.slice(10, 14) },
};

/**
 * The same rung at 360px — the width the compaction was for. Each result stays
 * two lines.
 *
 * Three detected-user stories used to sit here, and they went with the banner
 * itself (ADR-0022): the subject was deleted, not silenced. What it offered is
 * now the masthead's handoff affordance, whose own `ContextBar` stories cover
 * the offer, the decline and the return on a new entity.
 */
export const Compact360: Story = {
  args: {
    searchQuery: 'ada',
    searchResults: mockUsers.slice(10, 14),
  },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/**
 * A cohort assembled across earlier searches, with the current query's rows on
 * screen.
 *
 * The readout counts the **basket**, not the ticked rows: two of these three
 * people were ticked in searches that have long since been replaced, and only one
 * of them is among the rows below. It is absent entirely at zero — never
 * `0 selected` (`docs/claims.md`).
 */
export const SelectionCarriedAcrossSearches: Story = {
  args: { searchQuery: 'first1', searchResults: mockUsers.slice(10, 14) },
  beforeEach: () => {
    selectionStore.clearAll();
    selectionStore.toggle({ kind: 'user', id: 'user11', name: 'First11 Last11' });
    selectionStore.toggle({ kind: 'user', id: '00uFAKE0002', name: 'Dana Example' });
    selectionStore.toggle({ kind: 'user', id: '00uFAKE0003', name: 'Rowan Example' });
    return () => selectionStore.clearAll();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('3 users selected')).toBeInTheDocument();
    // The one basket entry that is also on screen draws itself ticked.
    await expect(canvas.getByRole('checkbox', { name: 'Select First11 Last11' })).toBeChecked();
  },
};

/**
 * A query that matches nobody, while the basket still holds a cohort.
 *
 * The results block renders nothing at all here, which is exactly why the readout
 * is not inside it: this is the moment a reader most needs telling that the
 * people they already ticked are still held.
 */
export const NoMatchesWithACohortHeld: Story = {
  args: { searchQuery: 'nobody', searchResults: [] },
  beforeEach: () => {
    selectionStore.clearAll();
    selectionStore.toggle({ kind: 'user', id: '00uFAKE0001', name: 'Dana Example' });
    return () => selectionStore.clearAll();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('1 user selected')).toBeInTheDocument();
  },
};

/** Ticking a result adds that user to the basket, and the readout appears. */
export const TickingAResult: Story = {
  args: { searchQuery: 'first1', searchResults: mockUsers.slice(10, 13) },
  beforeEach: () => {
    selectionStore.clearAll();
    return () => selectionStore.clearAll();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Absent at zero: there is no readout to find before the first tick.
    await expect(canvas.queryByText(/selected/)).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole('checkbox', { name: 'Select First11 Last11' }));

    await expect(canvas.getByText('1 user selected')).toBeInTheDocument();
  },
};
