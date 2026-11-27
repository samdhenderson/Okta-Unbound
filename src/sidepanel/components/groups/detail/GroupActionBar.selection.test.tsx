/**
 * GroupActionBar's selection bar: the count and its note, Set attribute over
 * the ticked rows, Remove behind More, and the filter-scoped "Set attribute on
 * N members" out of reach while the bar shows (ADR-0027).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GroupActionBar from './GroupActionBar';
import { elsewhereNote } from './groupSelectionBar';
import type { GroupSummary } from '../../../../shared/types';

const group = {
  id: '00gFAKEGROUP0000001',
  name: 'Engineering - All',
  type: 'OKTA_GROUP',
} as GroupSummary;

function renderBar(active: boolean, overrides: Partial<GroupSummary> = {}) {
  const onRemove = vi.fn();
  const onSetAttribute = vi.fn();
  render(
    <GroupActionBar
      group={{ ...group, ...overrides }}
      targetTabId={1}
      onAddMember={vi.fn()}
      onCompare={vi.fn()}
      filteredMemberCount={47}
      onSetProfileAttribute={vi.fn()}
      sticky={false}
      selection={{
        active,
        count: 3,
        elsewhere: 2,
        onClear: vi.fn(),
        onSetAttribute,
        onRemove,
      }}
    />,
  );
  return { onRemove, onSetAttribute };
}

const filterVerb = () => screen.queryByRole('button', { name: /^Set attribute on 47 members/ });

describe('GroupActionBar selection bar', () => {
  it('offers the filter-scoped Set attribute while nothing is ticked', () => {
    renderBar(false);
    expect(filterVerb()).toBeInTheDocument();
    expect(screen.getByTestId('action-bar-selection')).toHaveAttribute('data-off', 'true');
  });

  it('withdraws the filter-scoped Set attribute while the bar shows', () => {
    renderBar(true);
    expect(filterVerb()).toBeNull();
  });

  it('states the count and the people elsewhere, and acts on the ticked rows', async () => {
    const { onSetAttribute, onRemove } = renderBar(true);
    const bar = screen.getByTestId('action-bar-selection');
    expect(within(bar).getByText('3 selected')).toBeInTheDocument();
    expect(within(bar).getByText('2 more elsewhere, not included')).toBeInTheDocument();

    await userEvent.click(within(bar).getByRole('button', { name: 'Set attribute' }));
    expect(onSetAttribute).toHaveBeenCalled();

    const tier = screen.getByTestId('action-bar-selection-tier');
    await userEvent.click(within(tier).getByRole('button', { name: 'Remove from this group' }));
    expect(onRemove).toHaveBeenCalled();
  });

  it('omits Remove for an app group, whose membership the app masters', () => {
    renderBar(true, { type: 'APP_GROUP' });
    expect(screen.queryByRole('button', { name: 'Remove from this group' })).toBeNull();
  });

  it('writes no note when nobody is ticked elsewhere', () => {
    expect(elsewhereNote(0)).toBeUndefined();
    expect(elsewhereNote(1200)).toBe('1,200 more elsewhere, not included');
  });
});
