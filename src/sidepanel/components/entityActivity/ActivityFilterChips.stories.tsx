import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import ActivityFilterChips from './ActivityFilterChips';
import { NO_FILTERS, type ActivityFilters } from '../../activity/activityFilterModel';
import { makeLabelOf, type LabelOf } from './activityFilterEdits';

const base = makeLabelOf([]);
const labelOf: LabelOf = (key, value) =>
  key === 'actor' && value === '00uFAKEmarcus'
    ? 'Marcus Lee'
    : key === 'group' && value === '00gFAKElong'
      ? 'Finance – Accounts Payable – EMEA – Contractors and Temporary Staff'
      : base(key, value);

const filters = (over: Partial<ActivityFilters>): ActivityFilters => ({ ...NO_FILTERS, ...over });

/**
 * The filters in force, one removable chip each, ending in Clear filters. A chip prints the word of the
 * facet the reader pressed; an id no event named prints truncated, in mono.
 */
const meta = {
  title: 'Components/App screens/Activity/ActivityFilterChips',
  component: ActivityFilterChips,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: {
    labelOf,
    onChange: fn(),
    onClear: fn(),
    filters: filters({
      actorIds: { include: ['00uFAKEmarcus'], exclude: [] },
      outcome: { include: ['refused'], exclude: [] },
    }),
  },
} satisfies Meta<typeof ActivityFilterChips>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A named actor and an outcome; removing one leaves the other. */
export const Chips: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('button', { name: 'Remove Actor: Marcus Lee' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Outcome: Refused' }));
    await expect(args.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: { include: [], exclude: [] } }),
    );
  },
};

/** An exclude prints Not. */
export const ExcludeChip: Story = {
  args: {
    filters: filters({ actorClasses: { include: [], exclude: ['okta-system'] } }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Remove Not: Okta' })).toBeVisible();
  },
};

/** An id no event named: truncated, in mono, the full id in the title. */
export const IdWithoutName: Story = {
  args: { filters: filters({ actorIds: { include: ['00uFAKEnobodyknows'], exclude: [] } }) },
  play: async ({ canvas }) => {
    const id = canvas.getByText('00uFAKEnob…');
    await expect(id).toHaveClass('font-mono');
    await expect(id.closest('li')).toHaveAttribute('title', '00uFAKEnobodyknows');
  },
};

/** A long name truncates inside the chip at 320px. */
export const LongNamesNarrow: Story = {
  decorators: [(Story) => <div style={{ width: 320 }}>{Story()}</div>],
  args: {
    filters: filters({
      targets: {
        user: { include: [], exclude: [] },
        app: { include: [], exclude: [] },
        group: { include: ['00gFAKElong'], exclude: [] },
      },
      lens: 'sign-in-trouble',
    }),
  },
};

/** Clear filters hands the whole clear (filters and search) to the bar. */
export const ClearFilters: Story = {
  args: { filters: filters({ outcome: { include: ['refused'], exclude: [] }, search: 'priya' }) },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Clear filters' }));
    await expect(args.onClear).toHaveBeenCalledTimes(1);
  },
};

/** No filter, no chips. */
export const Empty: Story = {
  args: { filters: NO_FILTERS },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('list')).toBeNull();
  },
};
