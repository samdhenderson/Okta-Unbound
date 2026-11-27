/**
 * `useGroupComparison`: the Group Detail rung's second-operand picker.
 *
 * The comparison itself belongs to the pushed comparison rung and `api.compareGroups`;
 * this hook only names the group to compare against. Pinned here is the part with no
 * other owner: the search never offers the group you are already looking at, it does
 * not run behind a closed dialog, and only a confirmed pick reaches `onConfirm`.
 *
 * Retargeted when the result modal became a pushed rung (ADR-0024): `comparedWith` was
 * the hook's "a comparison is open" state; the same assertions now read `onConfirm`,
 * which is how the hook opens one. "Closing the comparison" moved to the rung's Back,
 * which `GroupsTab.test` covers, because the hook no longer holds an open comparison.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { GroupSummary } from '../../shared/types';

const api = vi.hoisted(() => ({
  makeApiRequest: vi.fn(),
}));

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => api,
}));

import { useGroupComparison } from './useGroupComparison';

const group = (id: string, name: string, memberCount = 0): GroupSummary => ({
  id,
  name,
  type: 'OKTA_GROUP',
  memberCount,
  hasRules: false,
  ruleCount: 0,
  usedInRuleCount: 0,
});

const viewed = group('00gFAKE1', 'Engineering', 128);

/** The raw `expand=stats` shape the live search maps from. */
const rawGroup = (id: string, name: string, usersCount: number) => ({
  id,
  type: 'OKTA_GROUP',
  profile: { name },
  _embedded: { stats: { usersCount } },
});

beforeEach(() => {
  vi.clearAllMocks();
  api.makeApiRequest.mockResolvedValue({ success: true, data: [] });
});

describe('useGroupComparison', () => {
  it('runs no search until the picker is opened', async () => {
    const { result } = renderHook(() =>
      useGroupComparison({ group: viewed, targetTabId: 1, onConfirm: vi.fn() }),
    );

    act(() => result.current.setQuery('eng'));
    await waitFor(() => expect(result.current.query).toBe('eng'));

    expect(api.makeApiRequest).not.toHaveBeenCalled();
  });

  it('never offers the group already on screen as the other operand', async () => {
    api.makeApiRequest.mockResolvedValue({
      success: true,
      data: [rawGroup('00gFAKE1', 'Engineering', 128), rawGroup('00gFAKE2', 'Product', 61)],
    });

    const { result } = renderHook(() =>
      useGroupComparison({ group: viewed, targetTabId: 1, onConfirm: vi.fn() }),
    );
    act(() => result.current.openPicker());
    act(() => result.current.setQuery('e'));

    await waitFor(() => expect(result.current.results.length).toBe(1));
    expect(result.current.results[0]?.id).toBe('00gFAKE2');
  });

  it('carries the member count the comparison is computed against', async () => {
    api.makeApiRequest.mockResolvedValue({
      success: true,
      data: [rawGroup('00gFAKE2', 'Product', 61)],
    });

    const { result } = renderHook(() =>
      useGroupComparison({ group: viewed, targetTabId: 1, onConfirm: vi.fn() }),
    );
    act(() => result.current.openPicker());
    act(() => result.current.setQuery('pro'));

    await waitFor(() => expect(result.current.results.length).toBe(1));
    expect(result.current.results[0]?.memberCount).toBe(61);
  });

  it('opens no comparison until a pick is confirmed', () => {
    const onConfirm = vi.fn();
    const { result } = renderHook(() =>
      useGroupComparison({ group: viewed, targetTabId: 1, onConfirm }),
    );

    act(() => result.current.openPicker());
    expect(onConfirm).not.toHaveBeenCalled();

    act(() => result.current.select(group('00gFAKE2', 'Product', 61)));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(result.current.selected?.id).toBe('00gFAKE2');

    act(() => result.current.confirm());
    expect(result.current.isPicking).toBe(false);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0][0].id).toBe('00gFAKE2');
  });

  it('confirming nothing opens nothing', () => {
    const onConfirm = vi.fn();
    const { result } = renderHook(() =>
      useGroupComparison({ group: viewed, targetTabId: 1, onConfirm }),
    );

    act(() => result.current.openPicker());
    act(() => result.current.confirm());

    expect(onConfirm).not.toHaveBeenCalled();
    expect(result.current.isPicking).toBe(true);
  });

  it('dismissing the picker drops the pick, so reopening is a clean slate', () => {
    const { result } = renderHook(() =>
      useGroupComparison({ group: viewed, targetTabId: 1, onConfirm: vi.fn() }),
    );

    act(() => result.current.openPicker());
    act(() => result.current.select(group('00gFAKE2', 'Product', 61)));
    act(() => result.current.closePicker());

    expect(result.current.selected).toBeNull();
    expect(result.current.query).toBe('');
  });

  it('suspends the search while the tab is hidden', async () => {
    const { result } = renderHook(() =>
      useGroupComparison({ group: viewed, targetTabId: 1, enabled: false, onConfirm: vi.fn() }),
    );

    act(() => result.current.openPicker());
    act(() => result.current.setQuery('eng'));
    await waitFor(() => expect(result.current.query).toBe('eng'));

    expect(api.makeApiRequest).not.toHaveBeenCalled();
  });
});
