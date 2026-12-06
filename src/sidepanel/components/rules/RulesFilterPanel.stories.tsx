import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RulesFilterPanel from './RulesFilterPanel';
import type { RuleSortMode } from '../../../shared/rules/similarity';
import { ruleMatchesStatus, type RuleShowFilter, type RuleStatusFilter } from './ruleListFilters';

/** Fake rules for the live harness, spanning the status and conflict axes. */
const sampleRules = [
  { name: 'Engineering — all ICs', status: 'ACTIVE' as const, conflicted: false },
  { name: 'Engineering Managers', status: 'ACTIVE' as const, conflicted: true },
  { name: 'Contractors — EMEA', status: 'INACTIVE' as const, conflicted: false },
  { name: 'Sales — AMER', status: 'INACTIVE' as const, conflicted: true },
  { name: 'Legacy — deleted group', status: 'INVALID' as const, conflicted: false },
];

/** Keeps only the rules both axes admit — they combine. */
const applyFilter = (status: RuleStatusFilter, show: RuleShowFilter) =>
  sampleRules.filter(
    (rule) => ruleMatchesStatus(rule, status) && (show !== 'conflicts' || rule.conflicted),
  );

/** The Rules rung's disclosed filter panel: the Status and Show axes and the sort order. */
const meta = {
  title: 'Components/App screens/Rules/RulesFilterPanel',
  component: RulesFilterPanel,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "The Rules rung's two filter axes — Status (Active, Inactive, Broken: the row badge's " +
          'words) and Show — and its sort pills, disclosed below the action strip by its ' +
          '`FilterToggle`. The axes combine. Presentational: every pill reports upward, and ' +
          'the rung owns the filtering.\n\n' +
          'The Conflicts pill is disabled rather than omitted at zero, and keeps its `(0)` — ' +
          '"how many rules conflict" is a finding about the loaded set, and zero is the good ' +
          'answer, worth stating rather than leaving the reader to wonder whether the check ran.',
      },
    },
  },
  argTypes: {
    statusFilter: { description: 'The Status axis.' },
    onStatusFilterChange: { description: 'Called with the newly chosen status bucket.' },
    showFilter: { description: 'The Show axis.' },
    onShowFilterChange: { description: 'Called with the newly chosen Show bucket.' },
    conflictsCount: { description: 'Conflict count shown on, and gating, the Conflicts chip.' },
    showCurrentGroup: { description: 'Whether to offer the "Current group" pill.' },
    sortMode: { description: 'Active list sort mode.' },
    onSortChange: { description: 'Called with the newly chosen sort mode.' },
  },
  args: {
    statusFilter: 'all',
    onStatusFilterChange: fn(),
    showFilter: 'all',
    onShowFilterChange: fn(),
    conflictsCount: 0,
    showCurrentGroup: false,
    sortMode: 'default',
    onSortChange: fn(),
  },
} satisfies Meta<typeof RulesFilterPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No filter applied, default order, no conflicts found. */
export const Default: Story = {};

/** Conflicts were found — the chip is live and states how many. */
export const WithConflicts: Story = {
  args: { conflictsCount: 3, showFilter: 'conflicts' },
};

/** A group is detected on the live Okta tab, so the "Current group" pill is offered. */
export const WithCurrentGroup: Story = {
  args: { showCurrentGroup: true, showFilter: 'current-group' },
};

/** Both axes applied at once: the inactive rules that conflict. */
export const CombinedAxes: Story = {
  args: { statusFilter: 'inactive', showFilter: 'conflicts', conflictsCount: 2 },
};

/** The near-duplicate detector's order — one of the two things the badge counts. */
export const SortedBySimilarity: Story = {
  args: { sortMode: 'similarity' satisfies RuleSortMode },
};

/**
 * The panel wired to real state over a four-rule list, so each chip narrows the
 * list beneath it and the sort reorders it.
 */
export const Interactive: Story = {
  render: (args) => {
    const Harness = () => {
      const [statusFilter, setStatusFilter] = useState<RuleStatusFilter>('all');
      const [showFilter, setShowFilter] = useState<RuleShowFilter>('all');
      const [sortMode, setSortMode] = useState<RuleSortMode>('default');

      const visible = applyFilter(statusFilter, showFilter);
      const ordered =
        sortMode === 'name' ? [...visible].sort((a, b) => a.name.localeCompare(b.name)) : visible;

      return (
        <div className="space-y-(--sp-field)">
          <RulesFilterPanel
            {...args}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            showFilter={showFilter}
            onShowFilterChange={setShowFilter}
            conflictsCount={sampleRules.filter((rule) => rule.conflicted).length}
            sortMode={sortMode}
            onSortChange={setSortMode}
          />
          <ul aria-label="Rules" className="space-y-1 text-sm text-neutral-700">
            {ordered.map((rule) => (
              <li key={rule.name}>{rule.name}</li>
            ))}
          </ul>
        </div>
      );
    };
    return <Harness />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByRole('list', { name: 'Rules' });
    await expect(within(list).getAllByRole('listitem')).toHaveLength(5);

    await userEvent.click(canvas.getByRole('button', { name: 'Active' }));
    await expect(canvas.getByRole('button', { name: 'Active' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(within(list).getAllByRole('listitem')).toHaveLength(2);

    // The axes combine: Active and Conflicts together leave the one active conflict.
    await userEvent.click(canvas.getByRole('button', { name: 'Conflicts (2)' }));
    await expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    await expect(within(list).getByText('Engineering Managers')).toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: 'Inactive' }));
    await expect(within(list).getByText('Sales — AMER')).toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: 'Broken' }));
    await userEvent.click(
      within(canvas.getByRole('group', { name: 'Show' })).getByRole('button', { name: 'All' }),
    );
    await expect(within(list).getByText('Legacy — deleted group')).toBeInTheDocument();

    await userEvent.click(
      within(canvas.getByRole('group', { name: 'Filter by status' })).getByRole('button', {
        name: 'All',
      }),
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Name' }));
    await expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Contractors — EMEA');
  },
};
