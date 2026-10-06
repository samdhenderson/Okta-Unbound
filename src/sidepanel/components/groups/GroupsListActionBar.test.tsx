/**
 * @module sidepanel/components/groups/GroupsListActionBar.test
 * @description The structural properties of the groups-list strip that a story
 * cannot state.
 *
 * Which verb is where is asserted in `GroupsListActionBar.stories.tsx`, which runs
 * as a headless-browser render test; this file does not duplicate it. What is here
 * is the set that needs a **re-render** to mean anything — you cannot compare two
 * selection sizes inside one story — plus the accessible explanation a disabled
 * control owes its reader.
 *
 * `Select all` and `Deselect all` are no longer this component's: they are
 * furniture and moved to the rung's count row
 * (`shared/ListCountRow`, rendered by `GroupsListPanel`). Their ordering, their
 * disabled boundary and its accessible description are asserted in
 * `shared/ListCountRow.stories.tsx` and `GroupsListPanel.stories.tsx`. What this
 * file keeps is the register's own half of the position-one property: the
 * register's contents vary with the selection size, so whatever leads it must be
 * a control whose worst outcome is another click — and the export, the one verb
 * that leaves the rung, must never be that control.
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

const registerLabels = (): string[] =>
  within(register())
    .queryAllByRole('button')
    .map((b) => b.textContent);

describe('the selection register shares its row rather than stacking a new one', () => {
  /*
    A register that materialises on the first tick pushes everything below the band
    down by a row, under the pointer that was ticking a checkbox. This matters more
    now than it did, not less: with the two selection controls moved to the count
    row, the register is *empty* until something is ticked, so the only thing
    holding its row open is that `GroupsListActionBar` passes it unconditionally.

    Asserted as *structure*: the band's rows are its direct children, so "no new row
    appeared" is "the child count did not change" and "the register was not
    remounted" is "it is the same DOM node". jsdom has no layout, so a height
    assertion here would always be zero.
  */
  it('adds no row to the band when the first group is ticked', () => {
    const { rerender } = render(bar(0));

    const before = band().children.length;
    const registerBefore = register();
    // Non-vacuity: the register is already a row before anything is selected,
    // holding its space with no controls in it at all.
    expect(registerBefore).toBeInTheDocument();
    expect(registerLabels()).toEqual([]);

    rerender(bar(2));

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
    expect(registerLabels()).toEqual([]);

    rerender(bar(3));

    // `Compare` joined the row that was already there. No label carries a count:
    // `ListCountRow` above the list states both numbers once.
    expect(registerLabels()).toEqual(['Compare']);
  });
});

describe('position one of the register is never a verb that leaves the rung', () => {
  /*
    RETARGETED. This suite used to assert that the register led with `Deselect all`
    or `Select all`; both controls now live on the count row, where
    `ListCountRow.stories.tsx` pins their order (`['Deselect all', 'Select all']`)
    and the leftward growth that keeps `Select all` still.

    The property itself is the register's too, and survives the move: its contents
    vary with the selection size, so whatever sits first changes as rows are
    ticked, and it must cost at worst another click. `Compare` opens a modal;
    `Export` forwards to the Export tab and is `tier` from the start, so it must
    never be the control the register leads with — at any size, including the
    transition between sizes, which is what a re-rendered strip shows and a story
    cannot.
  */
  it.each([0, 1, 2, 3, 6, 42])('leads with no export at %i selected', (selected) => {
    render(bar(selected));

    const first = within(register()).queryAllByRole('button')[0];
    expect({ selected, first: first?.textContent ?? null }).toEqual({
      selected,
      first: selected >= 2 && selected <= 5 ? 'Compare' : null,
    });
  });

  it('never moves a verb under the pointer as rows are ticked', () => {
    const { rerender } = render(bar(0));

    for (const selected of [2, 3, 6, 42]) {
      rerender(bar(selected));
      // Non-vacuity: the export really is on the strip at each of these sizes —
      // it is just in the tier, never at the head of the register.
      expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
      expect({ selected, leads: registerLabels()[0] ?? null }).toEqual({
        selected,
        leads: selected <= 5 ? 'Compare' : null,
      });
    }
  });
});

describe('a disabled control says why', () => {
  it('explains an empty filter rather than vanishing', () => {
    render(bar(0, 0));

    const exportList = screen.getByRole('button', { name: 'Export list' });
    expect(exportList).toHaveAttribute('aria-disabled', 'true');
    expect(exportList).toHaveAccessibleDescription(
      'No groups match the current filter, so there is nothing to export',
    );
  });

  it('keeps Export list wired and enabled once the filter matches rows', () => {
    render(bar(0));

    const exportList = screen.getByRole('button', { name: 'Export list' });
    expect(exportList).toBeEnabled();
    expect(exportList).toHaveAccessibleDescription('Export the current groups list as CSV');
  });
});

describe('the strip states no counts', () => {
  /*
    `GroupsListPanel`'s `ListCountRow` is the rung's one statement of how many
    rows matched and how many are ticked. A count in a label here is a second
    copy of a fact two inches away, free to disagree with it, and a label that
    grows a digit re-measures the row it sits in as checkboxes are ticked.

    Non-vacuity at 3 and 42: `Compare` and `Export` are both on the strip at
    those sizes, and both carried a count in the label before it was removed.
  */
  it.each([0, 1, 3, 42])('writes no digit in any label at %i selected', (selected) => {
    render(bar(selected));

    for (const button of screen.getAllByRole('button')) {
      expect({ selected, label: button.textContent }).toEqual({
        selected,
        label: expect.not.stringMatching(/\d/) as unknown as string,
      });
    }
  });

  it('keeps the count in the title, where it describes rather than labels', () => {
    render(bar(3));

    // Each verb still says what it would act on — as its accessible description,
    // which is the thing a label was the wrong place for.
    expect(screen.getByRole('button', { name: 'Compare' })).toHaveAccessibleDescription(
      'Compare the 3 selected groups',
    );
    expect(screen.getByRole('button', { name: 'Export' })).toHaveAccessibleDescription(
      'Export the 3 selected groups',
    );
  });

  it('writes the export title in the singular for one group', () => {
    render(bar(1));

    expect(screen.getByRole('button', { name: 'Export' })).toHaveAccessibleDescription(
      'Export the 1 selected group',
    );
  });
});
