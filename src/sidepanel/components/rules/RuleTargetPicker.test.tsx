/**
 * Tests for the rule group picker's query minimum, which the searcher states:
 * a snapshot-backed searcher answers one character, and the live `q=` one (or
 * any searcher that states nothing) waits for two.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RuleTargetPicker, { type GroupHit, type GroupSearch } from './RuleTargetPicker';

const HITS: GroupHit[] = [{ id: '00gFAKE0000000000001', name: 'Engineering', type: 'OKTA_GROUP' }];

function renderPicker(searchGroups: GroupSearch) {
  render(<RuleTargetPicker searchGroups={searchGroups} takenIds={new Set()} onPick={vi.fn()} />);
  return screen.getByRole('textbox', { name: 'Add a group' });
}

describe('RuleTargetPicker', () => {
  it('searches from one character when the searcher answers one', async () => {
    const search = Object.assign(
      vi.fn(async () => HITS),
      { minQuery: 1 },
    );
    await userEvent.type(renderPicker(search), 'e');
    expect(await screen.findByText('Engineering')).toBeInTheDocument();
    expect(search).toHaveBeenCalledWith('e');
  });

  it('waits for two characters when the searcher states no minimum', async () => {
    const search = vi.fn(async () => HITS);
    const field = renderPicker(search);
    await userEvent.type(field, 'e');
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(search).not.toHaveBeenCalled();
    expect(screen.queryByText('Engineering')).toBeNull();

    await userEvent.type(field, 'n');
    expect(await screen.findByText('Engineering')).toBeInTheDocument();
    expect(search).toHaveBeenCalledWith('en');
  });
});
