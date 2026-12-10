import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import FacetPanel from './FacetPanel';
import { NO_FILTERS, type ActivityFilters } from '../../activity/activityFilterModel';
import { deriveFacets, type Facet } from '../../activity/activityFacets';
import { USER_ITEMS } from './entityActivity.fixtures';

const partlyRead = deriveFacets(USER_ITEMS, false);
const complete = deriveFacets(USER_ITEMS, true);

const manyApps: Facet[] = [
  {
    key: 'app',
    matching: 105,
    values: Array.from({ length: 14 }, (_, i) => ({
      value: `0oaFAKEapp${String(i).padStart(2, '0')}`,
      label: `Application number ${i + 1}`,
      count: 14 - i,
    })),
  },
];

const withFilters = (over: Partial<ActivityFilters>): ActivityFilters => ({
  ...NO_FILTERS,
  ...over,
});

/**
 * The Filters panel: one collapsible group per facet, with the values the events read carry.
 * A count and a proportion bar appear only once the window is fully read; before that a value
 * shows its name alone.
 */
const meta = {
  title: 'Components/App screens/Activity/FacetPanel',
  component: FacetPanel,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    viewport: { defaultViewport: 'sidepanelCompact' },
    docs: {
      description: {
        component:
          'Pressing a value includes it; the minus beside it excludes it, by keyboard as well ' +
          'as pointer. A value’s count is `null` while the window is partly read, and then no ' +
          'number is drawn, never 0. A long list is capped, and *Show N more* lists the rest.',
      },
    },
  },
  args: {
    id: 'facet-panel',
    facets: complete,
    filters: NO_FILTERS,
    onToggle: fn(),
  },
} satisfies Meta<typeof FacetPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Fully read: every value has a count and a bar. Pressing includes it. */
export const FacetsComplete: Story = {
  play: async ({ canvas, args }) => {
    const refused = canvas.getByRole('button', { name: /^Refused \d/ });
    await expect(refused).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(refused);
    await expect(args.onToggle).toHaveBeenCalledWith('outcome', 'refused', 'include');
  },
};

/** A bar is the value's share of the events matching the other filters, not of the largest value. */
export const BarsAreShares: Story = {
  args: {
    facets: [
      {
        key: 'outcome',
        matching: 8,
        values: [
          { value: 'landed', label: null, count: 6 },
          { value: 'refused', label: null, count: 2 },
        ],
      },
    ],
  },
  play: async ({ canvas }) => {
    const fill = (name: RegExp) =>
      canvas.getByRole('button', { name }).querySelector<HTMLElement>('[style*="width"]')?.style
        .width;
    await expect(fill(/^Succeeded 6/)).toBe('75%');
    await expect(fill(/^Refused 2/)).toBe('25%');
  },
};

/** Partly read: names only. No number, no bar, no zero. */
export const FacetsPartlyRead: Story = {
  args: { facets: partlyRead },
  play: async ({ canvas }) => {
    const refused = canvas.getByRole('button', { name: 'Refused' });
    await expect(refused).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas.queryByText(/^\d+$/)).toBeNull();
    await expect(canvas.queryByText('0')).toBeNull();
  },
};

/** Exclude is a button of its own, reached by Tab and Enter. */
export const ExcludeByKeyboard: Story = {
  play: async ({ canvas, args }) => {
    const exclude = canvas.getByRole('button', { name: 'Exclude Refused' });
    exclude.focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onToggle).toHaveBeenCalledWith('outcome', 'refused', 'exclude');
  },
};

/** A value in force on each side: one included, one excluded. */
export const ChosenValues: Story = {
  args: {
    filters: withFilters({ outcome: { include: ['landed'], exclude: ['refused'] } }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Exclude Refused' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(canvas.getByRole('button', { name: /^Succeeded \d/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};

/** A long list is capped; Show N more lists the rest, Show fewer folds it. */
export const LongList: Story = {
  args: { facets: manyApps },
  parameters: { viewport: { defaultViewport: 'sidepanelCompact' } },
  decorators: [(Story) => <div style={{ width: 320 }}>{Story()}</div>],
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'App' }));
    await expect(await canvas.findAllByRole('listitem')).toHaveLength(6);
    await userEvent.click(canvas.getByRole('button', { name: 'Show 8 more' }));
    await expect(canvas.getAllByRole('listitem')).toHaveLength(14);
    await userEvent.click(canvas.getByRole('button', { name: 'Show fewer' }));
    await expect(canvas.getAllByRole('listitem')).toHaveLength(6);
  },
};

/** A chosen value past the cap still shows. */
export const ChosenPastTheCap: Story = {
  args: {
    facets: manyApps,
    filters: withFilters({
      targets: {
        user: NO_FILTERS.targets.user,
        group: NO_FILTERS.targets.group,
        app: { include: ['0oaFAKEapp12'], exclude: [] },
      },
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^App/ }));
    await expect(await canvas.findByText('Application number 13')).toBeVisible();
  },
};

/** An id no event named: truncated, in mono. */
export const IdWithoutName: Story = {
  args: {
    facets: [
      {
        key: 'actor',
        matching: null,
        values: [{ value: '00uFAKEnobodyknows', label: null, count: null }],
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('00uFAKEnob…')).toHaveClass('font-mono');
  },
};
