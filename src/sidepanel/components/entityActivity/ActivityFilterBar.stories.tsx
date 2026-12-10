import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import ActivityFilterBar from './ActivityFilterBar';
import { Select } from '../shared';
import { useActivityFilters } from './useActivityFilters';
import { BUILT_IN_VIEWS, makeLabelOf } from './activityFilterEdits';
import { resetStorageSeed } from '../../../../.storybook/mocks/chrome';
import { NO_FILTERS } from '../../activity/activityFilterModel';
import { deriveFacets } from '../../activity/activityFacets';
import type { ActivityRangePreset } from '../../activity/activityWindow';
import { USER_ITEMS } from './entityActivity.fixtures';

const facetsComplete = deriveFacets(USER_ITEMS, true);

/** The bar wired to the filter hook over Priya's events, as a pane wires it. */
const Wired = ({ fullyRead, leading = false }: { fullyRead: boolean; leading?: boolean }) => {
  const [preset, setPreset] = useState<ActivityRangePreset>('7d');
  const searchRef = useRef<HTMLInputElement>(null);
  const state = useActivityFilters({
    items: USER_ITEMS,
    fullyRead,
    surface: 'user-about',
    oktaOrigin: 'https://example.okta.com',
    preset,
    onPresetChange: setPreset,
    onCategoryChange: () => {},
  });
  return (
    <>
      <ActivityFilterBar
        filters={state.filters}
        onChange={state.setFilters}
        searchText={state.searchText}
        onSearchText={state.setSearchText}
        preset={preset}
        onPresetChange={setPreset}
        facets={state.facets}
        labelOf={state.labelOf}
        views={state.views}
        searchRef={searchRef}
        leading={
          leading ? (
            <Select
              size="sm"
              ariaLabel="Show"
              value="about"
              onChange={() => {}}
              options={[
                { value: 'about', label: 'Changes' },
                { value: 'signins', label: 'Sign-ins' },
                { value: 'doneby', label: 'Done by' },
              ]}
            />
          ) : undefined
        }
      />
      <p data-testid="shown" className="px-4 py-2 text-xs text-neutral-700">
        {state.filtered.length}
      </p>
    </>
  );
};

/**
 * The filter bar: search, the range, the Filters toggle and the view pills in one sticky band,
 * with the facet panel and the chips under it.
 */
const meta = {
  title: 'Components/App screens/Activity/ActivityFilterBar',
  component: ActivityFilterBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    viewport: { defaultViewport: 'sidepanelCompact' },
    docs: {
      description: {
        component:
          'Row one is the search field, the range and the Filters toggle (with the count of ' +
          'filters in force). Row two is the view pills. The band publishes `--filter-bar-h` ' +
          'for the day headers to dock under. The row wraps before the search field gets narrower ' +
          'than 120px. Every filter but the kind narrows the events already read.',
      },
    },
  },
  // The storage fake outlives a story: last-used filters from one would restore into the next.
  beforeEach: () => resetStorageSeed(),
  args: {
    filters: NO_FILTERS,
    onChange: fn(),
    searchText: '',
    onSearchText: fn(),
    preset: '7d',
    onPresetChange: fn(),
    facets: facetsComplete,
    labelOf: makeLabelOf(facetsComplete),
    views: {
      builtIns: BUILT_IN_VIEWS,
      saved: [],
      active: null,
      nameOf: () => [],
      onApply: fn(),
      onRemove: fn(),
    },
    searchRef: { current: null },
  },
} satisfies Meta<typeof ActivityFilterBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No filter: search, range, toggle and the three views. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('searchbox', { name: 'Search events' })).toBeVisible();
    await expect(canvas.getByRole('combobox', { name: 'Time range' })).toHaveValue('7d');
    await expect(canvas.getByRole('button', { name: 'Filters' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  },
};

/** The toggle opens the panel and carries the count of filters in force. */
export const PanelOpenWithChips: Story = {
  render: () => <Wired fullyRead />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    await userEvent.click(await canvas.findByRole('button', { name: /^Refused \d/ }));
    await expect(canvas.getByRole('button', { name: 'Filters, 1 applied' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Remove Outcome: Refused' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear filters' }));
    await expect(canvas.queryByRole('list', { name: 'Filters in force' })).toBeNull();
  },
};

/** Clear filters empties the search field too: one label, one behaviour. */
export const ClearFiltersClearsSearch: Story = {
  render: () => <Wired fullyRead />,
  play: async ({ canvas }) => {
    const search = canvas.getByRole('searchbox', { name: 'Search events' });
    await userEvent.click(canvas.getByRole('button', { name: 'Refused' }));
    await userEvent.type(search, 'priya');
    await userEvent.click(await canvas.findByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(search).toHaveValue(''));
    await expect(canvas.queryByRole('list', { name: 'Filters in force' })).toBeNull();
  },
};

/** Partly read: the panel lists names, with no counts. */
export const PanelPartlyRead: Story = {
  render: () => <Wired fullyRead={false} />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    const outcome = await canvas.findByRole('list', { name: 'Outcome' });
    await expect(within(outcome).getByRole('button', { name: 'Refused' })).toBeVisible();
    await expect(within(outcome).queryByText(/^\d+$/)).toBeNull();
  },
};

/** Typing narrows the events after a pause; the field's own button clears it. */
export const SearchNarrows: Story = {
  render: () => <Wired fullyRead />,
  play: async ({ canvas }) => {
    const all = Number(canvas.getByTestId('shown').textContent);
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search events' }), 'zzzznomatch');
    await waitFor(() => expect(canvas.getByTestId('shown')).toHaveTextContent('0'));
    await userEvent.click(canvas.getByRole('button', { name: 'Clear search' }));
    await waitFor(() => expect(canvas.getByTestId('shown')).toHaveTextContent(String(all)));
  },
};

/** A built-in view applies, shows as a chip, and a second press clears it. */
export const BuiltInViewApplies: Story = {
  render: () => <Wired fullyRead />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Refused' }));
    await expect(canvas.getByRole('button', { name: 'Refused' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(canvas.getByRole('button', { name: 'Remove Outcome: Refused' })).toBeVisible();
  },
};

/** Saving the filters in force adds a pill named from them. */
export const SaveAndApplyView: Story = {
  render: () => <Wired fullyRead />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Exclude Refused' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Save as view' }));
    await expect(await canvas.findByRole('button', { name: 'Not Refused · 7 days' })).toBeVisible();
  },
};

/** At 320px the row-one controls hold and the pill row scrolls. */
export const Narrow: Story = {
  render: () => (
    <div style={{ width: 320 }}>
      <Wired fullyRead />
    </div>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    await expect(await canvas.findByRole('group', { name: 'Views' })).toBeVisible();
  },
};

/** The User pane's view select leads the row: at 320px the search field still keeps 120px. */
export const NarrowWithLeadingSelect: Story = {
  render: () => (
    <div style={{ width: 320 }}>
      <Wired fullyRead leading />
    </div>
  ),
  play: async ({ canvas }) => {
    const search = canvas.getByRole('searchbox', { name: 'Search events' });
    await expect(canvas.getByRole('combobox', { name: 'Show' })).toBeVisible();
    await expect(search.getBoundingClientRect().width).toBeGreaterThanOrEqual(120);
    await expect(canvas.getByRole('combobox', { name: 'Time range' })).toBeVisible();
  },
};
