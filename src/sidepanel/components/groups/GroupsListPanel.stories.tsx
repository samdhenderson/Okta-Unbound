import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupsListPanel from './GroupsListPanel';
import { mockGroup } from '../../../test/mocks/fixtures';
import type { GroupSummary } from '../../../shared/types';

const sampleGroups: GroupSummary[] = [
  {
    id: mockGroup.id,
    name: mockGroup.profile.name,
    description: mockGroup.profile.description,
    type: 'OKTA_GROUP',
    memberCount: 128,
    hasRules: true,
    ruleCount: 2,
  },
  {
    id: 'group456',
    name: 'Push - Salesforce Admins',
    type: 'APP_GROUP',
    memberCount: 14,
    hasRules: false,
    ruleCount: 0,
    sourceAppId: 'app1',
    sourceAppName: 'Salesforce',
  },
  {
    id: 'group789',
    name: 'Everyone',
    type: 'BUILT_IN',
    memberCount: 5400,
    hasRules: false,
    ruleCount: 0,
  },
];

/** The scrollable groups list plus its mode-specific empty states. */
const meta = {
  title: 'Groups/GroupsListPanel',
  component: GroupsListPanel,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The scrollable groups list plus its mode-specific empty states.\n\n' +
          'Renders a `GroupListItem` per filtered group, forwarding selection, deep-link, ' +
          'and analyze-source handlers. Shows a spinner during the initial load, and ' +
          'distinct empty states for cached mode with excluding filters versus a live ' +
          'search that returned no matches — the live "no results" copy is suppressed ' +
          'while a search is still in flight.',
      },
    },
  },
  argTypes: {
    loading: { description: 'Whether the initial group load is in progress.' },
    searchMode: { description: '`live` queries Okta directly; `cached` filters the loaded list.' },
    liveSearchQuery: {
      description: 'Current live-search query (drives the live empty-state copy).',
    },
    isLiveSearching: {
      description: 'Whether a live search is in flight (suppresses the "no results" state).',
    },
    hasGroups: {
      description: 'Whether any groups are loaded — gates the cached-mode empty state.',
    },
    activeFilterCount: {
      description: 'Active-filter count — gates the "Clear Filters" empty-state action.',
    },
    filteredGroups: { description: 'Groups to render after filtering/sorting.' },
    selectedGroupIds: { description: 'Ids of the currently selected groups.' },
    selectedCount: {
      description:
        'How many groups are selected — the `· N selected` half of the count line above the list, omitted entirely when zero.',
    },
    onToggleSelect: { description: 'Toggles selection for a group id.' },
    onSelectAll: {
      description:
        'Ticks every group the current filter matches — wired to `Select all` on the count row.',
    },
    onDeselectAll: {
      description: 'Clears the whole selection, including groups picked on another screen.',
    },
    oktaOrigin: { description: 'Okta origin passed to each row for deep-linking.' },
    onLoadAllGroups: {
      description: 'Switches to cached mode by loading all groups (live empty-state action).',
    },
    onClearFilters: { description: 'Clears all filters (cached empty-state action).' },
    onOpenDetail: {
      description:
        "Drills into a group's read-only detail view (pushes onto the tab's view stack).",
    },
    highlightedGroupId: {
      description: 'Group id to highlight (deep-link target from the Rules tab).',
    },
  },
  args: {
    loading: false,
    searchMode: 'cached',
    liveSearchQuery: '',
    isLiveSearching: false,
    hasGroups: true,
    activeFilterCount: 0,
    filteredGroups: sampleGroups,
    selectedGroupIds: new Set<string>(),
    selectedCount: 0,
    onToggleSelect: fn(),
    onSelectAll: fn(),
    onDeselectAll: fn(),
    oktaOrigin: 'https://example.okta.com',
    onLoadAllGroups: fn(),
    onClearFilters: fn(),
    onOpenDetail: fn(),
  },
} satisfies Meta<typeof GroupsListPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three groups spanning the OKTA/APP/BUILT-IN types. */
export const Default: Story = {};

/**
 * One group is selected, and the count row above the list says so — the rung's one
 * plain-prose statement of either number — with the two selection controls trailing
 * on the same row. `Deselect all` leads them: it appears the moment anything is
 * ticked, and a trailing cluster grows leftward, so `Select all` does not move under
 * the pointer that just ticked a row.
 */
export const WithSelection: Story = {
  args: { selectedGroupIds: new Set([sampleGroups[0].id]), selectedCount: 1 },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    // By test id, not by text: the selected clause is a nested `span` carrying
    // its own colour, and `getByText` reads only an element's direct text nodes.
    await expect(canvas.getByTestId('groups-count-line')).toHaveTextContent(
      'Showing 3 of 3 · 1 selected',
    );

    // The pair's ordering is `ListCountRow`'s own property and is pinned in its
    // stories; what is this rung's is the copy each control carries.
    const selectAll = canvas.getByRole('button', { name: 'Select all' });
    await expect(selectAll).toBeEnabled();
    await expect(selectAll).toHaveAccessibleDescription(
      'Select every group the current filter matches',
    );
    await expect(canvas.getByRole('button', { name: 'Deselect all' })).toHaveAccessibleDescription(
      'Clear every selected group, including any picked on another screen',
    );

    await userEvent.click(selectAll);
    await expect(args.onSelectAll).toHaveBeenCalledTimes(1);
    await userEvent.click(canvas.getByRole('button', { name: 'Deselect all' }));
    await expect(args.onDeselectAll).toHaveBeenCalledTimes(1);
  },
};

/**
 * Everything the filter matched is taken — `Select all` stays, disabled, and names
 * the boundary it is sitting on in its accessible description rather than in its
 * label. It is furniture, not a verb: a control that vanished at its boundary would
 * hand its position to whatever came next. The way out is the separate, still-live
 * `Deselect all`, not this control under another name.
 */
export const AllSelected: Story = {
  args: {
    selectedGroupIds: new Set(sampleGroups.map((g) => g.id)),
    selectedCount: sampleGroups.length,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const selectAll = canvas.getByRole('button', { name: 'Select all' });
    await expect(selectAll).toHaveAttribute('aria-disabled', 'true');
    await expect(selectAll).toHaveAccessibleDescription(
      'All 3 groups matching the filter are already selected',
    );
    await expect(canvas.getByRole('button', { name: 'Deselect all' })).toBeEnabled();
  },
};

/**
 * Live mode with results: the count row states the numbers, and there are no
 * selection controls on it. A live result set is a page of server-side matches with
 * no filter behind it, so there is no "every row the filter matched" for
 * `Select all` to take — which is also why the rung's action strip is not rendered
 * in this mode.
 */
export const LiveResultsHaveNoSelectionControls: Story = {
  args: { searchMode: 'live', liveSearchQuery: 'team', hasGroups: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId('groups-count-line')).toHaveTextContent('Showing 3 of 3');
    await expect(canvas.queryByRole('button', { name: 'Select all' })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Deselect all' })).not.toBeInTheDocument();
  },
};

/** One group is highlighted (deep-link target from the Rules tab). */
export const Highlighted: Story = {
  args: { highlightedGroupId: sampleGroups[1].id },
};

/** Initial group load in progress. */
export const Loading: Story = {
  args: { loading: true, filteredGroups: [] },
};

/** Cached mode with active filters that exclude every group. */
export const EmptyWithFilters: Story = {
  args: { filteredGroups: [], hasGroups: true, activeFilterCount: 2 },
};

/** Live mode with a query that returned no matches. */
export const LiveNoResults: Story = {
  args: {
    filteredGroups: [],
    searchMode: 'live',
    liveSearchQuery: 'nonexistent-group',
    isLiveSearching: false,
    hasGroups: false,
  },
};

/** Live mode, a search is currently in flight (suppresses the empty state). */
export const LiveSearching: Story = {
  args: {
    filteredGroups: [],
    searchMode: 'live',
    liveSearchQuery: 'admins',
    isLiveSearching: true,
    hasGroups: false,
  },
};

/**
 * A large filtered list (120 groups): only the first 50 rows are mounted, and the
 * "Load more" footer reveals the rest a page at a time.
 */
export const LargeListWindowed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Showing 50 of 120/)).toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: /Load more/ }));

    await expect(await canvas.findByText(/Showing 100 of 120/)).toBeInTheDocument();
    await expect(canvas.getByText('Team 100')).toBeInTheDocument();
  },
  args: {
    filteredGroups: Array.from({ length: 120 }, (_, i) => ({
      id: `00gFAKE${String(i).padStart(4, '0')}`,
      name: `Team ${i + 1}`,
      description: 'Generated sample group',
      type: 'OKTA_GROUP' as const,
      memberCount: (i * 7) % 400,
      hasRules: i % 5 === 0,
      ruleCount: i % 5 === 0 ? 1 : 0,
    })),
  },
};
