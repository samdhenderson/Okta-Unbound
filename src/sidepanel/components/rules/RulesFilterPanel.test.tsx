/**
 * @module sidepanel/components/rules/RulesFilterPanel.test
 * @description Behavior of the Rules rung's filter chips and sort selector.
 *
 * Retargeted from `RulesToolbar.test.tsx` when that component split in two: the
 * search field moved into the strip's `subRow` (see `RulesSearchRow.test.tsx`)
 * and everything here moved behind the strip's filter disclosure. Every chip and
 * sort case below is the one the toolbar suite had, with the same queries and
 * expectations, against the component that now owns them.
 *
 * The panel is presentational — every interaction is reported upward — so these
 * assert the rendered controls and the callbacks they fire, not any filtering.
 *
 * Retargeted again for ADR-0024: the one-chip filter split into a `Status` and a
 * `Show` axis, and the sort `Select` became a `SortPill` row. Each case keeps its
 * assertion against the control that now carries it.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RulesFilterPanel, { countActiveRuleFilters } from './RulesFilterPanel';

/** Default props; each test overrides only what it exercises. */
function renderPanel(over: Partial<React.ComponentProps<typeof RulesFilterPanel>> = {}) {
  const props: React.ComponentProps<typeof RulesFilterPanel> = {
    statusFilter: 'all',
    onStatusFilterChange: vi.fn(),
    showFilter: 'all',
    onShowFilterChange: vi.fn(),
    conflictsCount: 0,
    showCurrentGroup: false,
    sortMode: 'default',
    onSortChange: vi.fn(),
    ...over,
  };
  return { props, ...render(<RulesFilterPanel {...props} />) };
}

const statusAxis = () => within(screen.getByRole('group', { name: 'Filter by status' }));
const showAxis = () => within(screen.getByRole('group', { name: 'Show' }));

describe('RulesFilterPanel filter axes', () => {
  it('renders the always-on pills and marks the active one pressed', () => {
    renderPanel({ statusFilter: 'active' });

    expect(statusAxis().getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(statusAxis().getByRole('button', { name: 'Active' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /^Conflicts/ })).toBeInTheDocument();
  });

  it('names the statuses with the row badge words, never Paused', () => {
    renderPanel();

    for (const word of ['Active', 'Inactive', 'Broken']) {
      expect(statusAxis().getByRole('button', { name: word })).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: 'Paused' })).not.toBeInTheDocument();
  });

  it('reports the chosen status', async () => {
    const uev = userEvent.setup();
    const { props } = renderPanel();

    await uev.click(statusAxis().getByRole('button', { name: 'Active' }));
    expect(props.onStatusFilterChange).toHaveBeenCalledWith('active');

    await uev.click(statusAxis().getByRole('button', { name: 'Broken' }));
    expect(props.onStatusFilterChange).toHaveBeenCalledWith('broken');

    await uev.click(statusAxis().getByRole('button', { name: 'All' }));
    expect(props.onStatusFilterChange).toHaveBeenCalledWith('all');
  });

  it('keeps the two axes independent — a Show pill and a Status pill are pressed together', () => {
    renderPanel({ statusFilter: 'inactive', showFilter: 'conflicts', conflictsCount: 2 });

    expect(statusAxis().getByRole('button', { name: 'Inactive' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(showAxis().getByRole('button', { name: 'Conflicts (2)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('disables the Conflicts pill until conflicts exist, and shows the count', async () => {
    const uev = userEvent.setup();
    const { props, unmount } = renderPanel({ conflictsCount: 0 });

    const emptyChip = screen.getByRole('button', { name: 'Conflicts (0)' });
    expect(emptyChip).toBeDisabled();
    await uev.click(emptyChip);
    expect(props.onShowFilterChange).not.toHaveBeenCalled();

    unmount();
    const second = renderPanel({ conflictsCount: 3 });
    const chip = screen.getByRole('button', { name: 'Conflicts (3)' });
    expect(chip).toBeEnabled();
    await uev.click(chip);
    expect(second.props.onShowFilterChange).toHaveBeenCalledWith('conflicts');
  });

  it('hides the Current group pill until a group is detected', () => {
    const { unmount } = renderPanel({ showCurrentGroup: false });
    expect(screen.queryByRole('button', { name: 'Current group' })).not.toBeInTheDocument();

    unmount();
    renderPanel({ showCurrentGroup: true, showFilter: 'current-group' });
    expect(screen.getByRole('button', { name: 'Current group' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('reports the current-group filter when its pill is clicked', async () => {
    const uev = userEvent.setup();
    const { props } = renderPanel({ showCurrentGroup: true });

    await uev.click(screen.getByRole('button', { name: 'Current group' }));
    expect(props.onShowFilterChange).toHaveBeenCalledWith('current-group');
  });
});

describe('RulesFilterPanel sort pills', () => {
  it('offers every sort mode and reflects the active one', () => {
    renderPanel({ sortMode: 'similarity' });

    const sort = within(screen.getByRole('group', { name: 'Sort rules' }));
    // An order with no direction claims none: the active pill's name is the bare label.
    expect(sort.getByRole('button', { name: 'Group similar' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(sort.getByRole('button', { name: 'Default' })).toHaveAttribute('aria-pressed', 'false');
    expect(sort.getByRole('button', { name: 'Name' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('reports the chosen sort mode', async () => {
    const uev = userEvent.setup();
    const { props } = renderPanel();

    await uev.click(screen.getByRole('button', { name: 'Name' }));
    expect(props.onSortChange).toHaveBeenCalledWith('name');
  });
});

/**
 * Once this panel is closed, the badge on the strip's filter toggle is the *only*
 * statement that a filter is narrowing the list, so what it counts is
 * load-bearing.
 */
describe('countActiveRuleFilters', () => {
  it('counts nothing in the resting state', () => {
    expect(
      countActiveRuleFilters({ statusFilter: 'all', showFilter: 'all', sortMode: 'default' }),
    ).toBe(0);
  });

  it('counts a filter axis', () => {
    expect(
      countActiveRuleFilters({ statusFilter: 'inactive', showFilter: 'all', sortMode: 'default' }),
    ).toBe(1);
  });

  it('counts a non-default sort, which reorders the list without removing anything', () => {
    expect(
      countActiveRuleFilters({ statusFilter: 'all', showFilter: 'all', sortMode: 'similarity' }),
    ).toBe(1);
  });

  it('counts every axis together, one each', () => {
    expect(
      countActiveRuleFilters({ statusFilter: 'broken', showFilter: 'conflicts', sortMode: 'name' }),
    ).toBe(3);
  });
});
