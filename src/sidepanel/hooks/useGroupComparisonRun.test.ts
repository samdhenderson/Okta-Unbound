/**
 * @module sidepanel/hooks/useGroupComparisonRun.test
 * @description The comparison rung's read: once per set of groups, never while the
 * tab is hidden, no partial answer on failure, and a retry that reads again.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useGroupComparisonRun } from './useGroupComparisonRun';
import { comparedGroup, twoGroupResult } from '../components/groups/compare/comparisonFixtures';
import type { OktaUser } from '../../shared/types';

const groups = [
  comparedGroup('00gFAKEeng', 'Engineering', 60),
  comparedGroup('00gFAKEprod', 'Product', 45),
];
const cache = new Map<string, OktaUser[]>();

describe('useGroupComparisonRun', () => {
  it('reads once while on screen, then holds the answer', async () => {
    const compareGroups = vi.fn(async () => twoGroupResult);
    const { result, rerender } = renderHook(() =>
      useGroupComparisonRun({ groups, compareGroups, memberCache: cache, isActive: true }),
    );
    expect(result.current.state.status).toBe('running');
    await waitFor(() => expect(result.current.state.status).toBe('done'));
    rerender();
    expect(compareGroups).toHaveBeenCalledTimes(1);
    expect((compareGroups.mock.calls[0] as unknown[])[2]).toBe(cache);
  });

  it('reads nothing while the tab is hidden, and reads on return', async () => {
    const compareGroups = vi.fn(async () => twoGroupResult);
    const { rerender } = renderHook(
      ({ isActive }) =>
        useGroupComparisonRun({ groups, compareGroups, memberCache: cache, isActive }),
      { initialProps: { isActive: false } },
    );
    expect(compareGroups).not.toHaveBeenCalled();
    rerender({ isActive: true });
    await waitFor(() => expect(compareGroups).toHaveBeenCalledTimes(1));
  });

  it('fails whole, then reads again on retry', async () => {
    const compareGroups = vi
      .fn()
      .mockRejectedValueOnce(new Error('fake'))
      .mockResolvedValueOnce(twoGroupResult);
    const { result } = renderHook(() =>
      useGroupComparisonRun({ groups, compareGroups, memberCache: cache, isActive: true }),
    );
    await waitFor(() => expect(result.current.state.status).toBe('failed'));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.state.status).toBe('done'));
    expect(compareGroups).toHaveBeenCalledTimes(2);
  });
});
