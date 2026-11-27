/**
 * Tests for useRosterTicks — the group page's view of the reader's ticks.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useRosterTicks } from './useRosterTicks';
import { selectionStore } from './selectionStore';
import type { OktaUser } from '../../shared/types';

const member = (n: number): OktaUser => ({
  id: `00uFAKEROSTER0000${n}`,
  status: 'ACTIVE',
  profile: {
    firstName: 'Ada',
    lastName: `${n}`,
    email: `m${n}@example.com`,
    login: `m${n}@example.com`,
  },
});
const roster = [member(1), member(2)];

beforeEach(() => selectionStore.clearAll());

describe('useRosterTicks', () => {
  it('splits ticks into this roster and elsewhere, and unticks only the ones here', () => {
    selectionStore.toggle({ kind: 'user', id: roster[0].id, name: 'here' });
    selectionStore.toggle({ kind: 'user', id: '00uFAKEELSEWHERE001', name: 'elsewhere' });
    const { result } = renderHook(() => useRosterTicks(roster));

    expect(result.current.here).toEqual([roster[0]]);
    expect(result.current.elsewhere).toBe(1);

    act(() => result.current.untickHere());

    expect(selectionStore.getSnapshot().picked.map((ref) => ref.id)).toEqual([
      '00uFAKEELSEWHERE001',
    ]);
    expect(result.current.here).toEqual([]);
  });

  it('counts every tick as elsewhere before the roster has loaded', () => {
    selectionStore.toggle({ kind: 'user', id: roster[0].id, name: 'here' });
    const { result } = renderHook(() => useRosterTicks(null));
    expect(result.current).toMatchObject({ here: [], elsewhere: 1 });
  });
});
