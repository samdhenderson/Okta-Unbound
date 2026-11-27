/**
 * Tests for `GroupsListPanel`'s visible window across re-renders — behaviour a
 * story cannot reach, since it needs the list to change under a mounted panel.
 *
 * - a streamed page growing the list keeps the rows the reader already paged in;
 * - a narrowed result, a re-sort, or a changed filter resets the window to one page.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GroupsListPanel from './GroupsListPanel';
import type { GroupSummary } from '../../../shared/types';

function makeGroups(count: number, from = 0): GroupSummary[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `00gFAKE${String(from + i).padStart(4, '0')}`,
    name: `Team ${from + i + 1}`,
    type: 'OKTA_GROUP' as const,
    memberCount: 1,
    hasRules: false,
    ruleCount: 0,
  }));
}

function props(filteredGroups: GroupSummary[], over: Record<string, unknown> = {}) {
  return {
    loading: false,
    searchMode: 'cached' as const,
    liveSearchQuery: '',
    isLiveSearching: false,
    hasGroups: true,
    activeFilterCount: 0,
    filteredGroups,
    selectedGroupIds: new Set<string>(),
    selectedCount: 0,
    onToggleSelect: vi.fn(),
    onSelectShown: vi.fn(),
    onDeselectShown: vi.fn(),
    onLoadAllGroups: vi.fn(),
    onClearFilters: vi.fn(),
    ...over,
  };
}

/** Render 120 groups and page in a second window, leaving 100 mounted. */
async function renderPagedIn(groups: GroupSummary[]) {
  const view = render(<GroupsListPanel {...props(groups)} />);
  await userEvent.click(screen.getByRole('button', { name: /Load more/ }));
  expect(screen.getByText(/Showing 100 of 120/)).toBeInTheDocument();
  return view;
}

beforeEach(() => {
  // jsdom has no IntersectionObserver; the auto-pager is not under test here.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

describe('GroupsListPanel visible window', () => {
  it('keeps the paged-in rows when a streamed page grows the list', async () => {
    const groups = makeGroups(120);
    const { rerender } = await renderPagedIn(groups);

    rerender(<GroupsListPanel {...props([...groups, ...makeGroups(50, 120)])} />);

    expect(screen.getByText(/Showing 100 of 170/)).toBeInTheDocument();
    expect(screen.getByText('Team 100')).toBeInTheDocument();
  });

  it('keeps the window when the same rows repaint in the same order', async () => {
    const groups = makeGroups(120);
    const { rerender } = await renderPagedIn(groups);

    rerender(<GroupsListPanel {...props(groups.map((g) => ({ ...g, ruleCount: 1 })))} />);

    expect(screen.getByText(/Showing 100 of 120/)).toBeInTheDocument();
  });

  it('resets to one page when the result narrows', async () => {
    const groups = makeGroups(120);
    const { rerender } = await renderPagedIn(groups);

    rerender(<GroupsListPanel {...props(groups.slice(0, 110))} />);

    expect(screen.getByText(/Showing 50 of 110/)).toBeInTheDocument();
  });

  it('resets to one page when the same rows are re-sorted', async () => {
    const groups = makeGroups(120);
    const { rerender } = await renderPagedIn(groups);

    rerender(<GroupsListPanel {...props([...groups].reverse())} />);

    expect(screen.getByText(/Showing 50 of 120/)).toBeInTheDocument();
  });

  it('resets to one page when the filter changes, even if the list grows', async () => {
    const groups = makeGroups(120);
    const { rerender } = await renderPagedIn(groups);

    rerender(
      <GroupsListPanel {...props([...groups, ...makeGroups(10, 120)], { activeFilterCount: 1 })} />,
    );

    expect(screen.getByText(/Showing 50 of 130/)).toBeInTheDocument();
  });
});
