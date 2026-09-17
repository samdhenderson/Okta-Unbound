/**
 * @module sidepanel/components/groups/GroupsListActionBar.test
 * @description The two structural properties of the groups-list strip that a story
 * cannot state.
 *
 * Which verb is where is asserted in `GroupsListActionBar.stories.tsx`, which runs
 * as a headless-browser render test; this file does not duplicate it. What is here
 * is the pair that needs a **re-render** to mean anything — you cannot compare two
 * selection sizes inside one story — plus the accessible explanation a disabled
 * control owes its reader.
 *
 * jsdom loads no stylesheet and defines no `ResizeObserver`, so the strip renders
 * its no-measurement fallback: every bar-eligible action stays in its row and no
 * measurement probe is rendered. Structure is therefore deterministic; any claim
 * about tone, elevation or pixels would be meaningless, so none is made.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import GroupsListActionBar from './GroupsListActionBar';

const handlers = {
  onSelectAll: vi.fn(),
  onDeselectAll: vi.fn(),
  onCompare: vi.fn(),
  onExportSelection: vi.fn(),
  onExportGroupsList: vi.fn(),
};

const bar = (selectedCount: number, filteredCount = 42) => (
  <GroupsListActionBar selectedCount={selectedCount} filteredCount={filteredCount} {...handlers} />
);

/** The strip's band — the box whose direct children are its rows. */
const band = (): HTMLElement => {
  const node = screen.getByTestId('groups-list-action-bar');
  return node;
};

const register = (): HTMLElement =>
  screen.getByRole('group', { name: 'Selection actions for the groups list' });

describe('the selection register shares its row rather than stacking a new one', () => {
  /*
    A register that materialises on the first tick pushes everything below the band
    down by a row, under the pointer that was ticking a checkbox.

    Asserted as *structure*: the band's rows are its direct children, so "no new row
    appeared" is "the child count did not change" and "the register was not
    remounted" is "it is the same DOM node". jsdom has no layout, so a height
    assertion here would always be zero.
  */
  it('adds no row to the band when the first group is ticked', () => {
    const { rerender } = render(bar(0));

    const before = band().children.length;
    const registerBefore = register();
    // Non-vacuity: the register is already a row before anything is selected.
    expect(registerBefore).toBeInTheDocument();

    rerender(bar(1));

    expect(band().children.length).toBe(before);
    expect(register()).toBe(registerBefore);
  });

  it('keeps the same row count all the way to a full selection', () => {
    const { rerender } = render(bar(0));
    const rows = band().children.length;

    for (const selected of [1, 2, 3, 6, 42]) {
      rerender(bar(selected));
      expect({ selected, rows: band().children.length }).toEqual({ selected, rows });
    }
  });

  it('grows the register in place instead of moving verbs into the action row', () => {
    const { rerender } = render(bar(0));
    expect(within(register()).getAllByRole('button')).toHaveLength(1);

    rerender(bar(3));

    // Deselect all, Select all, Compare — the selection verbs joined the row that
    // was already there. No label carries a count: `ListCountLine` above the list
    // states both numbers once.
    expect(
      within(register())
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Deselect all', 'Select all', 'Compare']);
  });
});

describe('position one of the register is a selection control', () => {
  it.each([0, 1, 2, 3, 6, 42])('leads with a selection control at %i selected', (selected) => {
    render(bar(selected));

    const first = within(register()).getAllByRole('button')[0];
    expect(first.textContent).toBe(selected > 0 ? 'Deselect all' : 'Select all');
  });

  /*
    RETARGETED, assertions byte-for-byte. This case was `never leads with Merge,
    whatever the selection size`; `Merge` has been retired, but the claim it
    observed is not about that verb. The `it.each` above renders each size fresh,
    which says nothing about the *transition* — and the property ADR-0051 §2 is
    actually about is that the control under the pointer does not change as rows
    are ticked. That needs one mounted strip re-rendered across sizes, which is
    what this loop does and what nothing else here does.
  */
  it('never moves a verb under the pointer as rows are ticked', () => {
    const { rerender } = render(bar(0));

    for (const selected of [2, 3, 6, 42]) {
      rerender(bar(selected));
      const first = within(register()).getAllByRole('button')[0];
      expect({ selected, first: first.textContent }).toEqual({ selected, first: 'Deselect all' });
    }
  });
});

describe('a disabled control says why', () => {
  it('explains a full selection rather than vanishing or swapping label', () => {
    render(bar(42));

    const selectAll = screen.getByRole('button', { name: 'Select all' });
    // Still there, holding position one, and saying which boundary it sits on.
    expect(selectAll).toBeDisabled();
    expect(selectAll).toHaveAccessibleDescription(
      'All 42 groups matching the filter are already selected',
    );
    // It does not become `Deselect all`; that is a separate, still-enabled control.
    expect(screen.getByRole('button', { name: 'Deselect all' })).toBeEnabled();
  });

  it('explains an empty filter differently from a full selection', () => {
    render(bar(0, 0));

    expect(screen.getByRole('button', { name: 'Select all' })).toHaveAccessibleDescription(
      'No groups match the current filter',
    );
    expect(screen.getByRole('button', { name: 'Export list' })).toHaveAccessibleDescription(
      'No groups match the current filter, so there is nothing to export',
    );
  });
});

describe('the register states no counts', () => {
  /*
    `GroupsListPanel`'s `ListCountLine` is the rung's one statement of how many
    rows matched and how many are ticked. A count in a label here is a second
    copy of a fact two inches away, free to disagree with it, and a label that
    grows a digit re-measures the row it sits in as checkboxes are ticked.

    Non-vacuity: before the counts were removed, every one of these labels
    carried one, so this fails on the previous implementation.
  */
  it.each([0, 1, 3, 42])('writes no digit in any register label at %i selected', (selected) => {
    render(bar(selected));

    for (const button of within(register()).getAllByRole('button')) {
      expect({ selected, label: button.textContent }).toEqual({
        selected,
        label: expect.not.stringMatching(/\d/) as unknown as string,
      });
    }
  });

  it('keeps the count in the title, where it describes rather than labels', () => {
    render(bar(3));

    // The verb still says what it would act on — as its accessible description,
    // which is the thing a label was the wrong place for.
    expect(screen.getByRole('button', { name: 'Compare' })).toHaveAccessibleDescription(
      'Compare the 3 selected groups',
    );
  });
});
