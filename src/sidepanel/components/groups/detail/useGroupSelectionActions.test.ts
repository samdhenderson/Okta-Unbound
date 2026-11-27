/**
 * Tests for the group page's selection bar wiring: Remove and Set attribute
 * reach the shared write flow over exactly this group's ticked rows; people
 * ticked elsewhere are counted and never in the run; the run leaves the reader's
 * selection as it was.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useGroupSelectionActions } from './useGroupSelectionActions';
import { selectionStore } from '../../../selection/selectionStore';
import { removeUsersFromGroups } from '../../../selection/verbs/definitions/membership';
import { setUserProfileAttribute } from '../../../selection/verbs/definitions/profile';
import type { VerbApi } from '../../../selection/verbs/types';
import type { OktaUser } from '../../../../shared/types';

const member = (n: number): OktaUser => ({
  id: `00uFAKEROW00000000${n}`,
  status: 'ACTIVE',
  profile: {
    firstName: 'Row',
    lastName: `${n}`,
    email: `row${n}@example.com`,
    login: `row${n}@example.com`,
  },
});
const roster = [member(1), member(2), member(3)];
const group = { id: '00gFAKEGROUP0000001', name: 'Engineering - All' };
// The preflights never resolve here: the test is about what reaches the flow.
const api = {
  runOperation: vi.fn(() => new Promise(() => undefined)),
  withPlan: vi.fn(() => new Promise(() => undefined)),
} as unknown as VerbApi;

beforeEach(() => {
  selectionStore.clearAll();
  selectionStore.toggle({ kind: 'user', id: roster[0].id, name: 'here' });
  selectionStore.toggle({ kind: 'user', id: roster[2].id, name: 'here too' });
  selectionStore.toggle({ kind: 'user', id: '00uFAKEELSEWHERE001', name: 'elsewhere' });
});

function render(enabled = true) {
  return renderHook(() =>
    useGroupSelectionActions({ group, api, roster, enabled, onDone: vi.fn() }),
  );
}

describe('useGroupSelectionActions', () => {
  it('acts on the rows ticked in this group, and only counts the ones ticked elsewhere', () => {
    const { result } = render();
    expect(result.current.active).toBe(true);
    expect(result.current.here.map((u) => u.id)).toEqual([roster[0].id, roster[2].id]);
    expect(result.current.elsewhere).toBe(1);
    expect(result.current.basket.picked.map((ref) => `${ref.kind}:${ref.id}`)).toEqual([
      `group:${group.id}`,
      `user:${roster[0].id}`,
      `user:${roster[2].id}`,
    ]);
  });

  it('opens Remove from this group on the shared write flow', () => {
    const { result } = render();
    act(() => result.current.remove());
    expect(result.current.run.verb).toBe(removeUsersFromGroups);
    expect(result.current.run.stage).not.toBe('idle');
  });

  it('opens Set attribute on the shared write flow', () => {
    const { result } = render();
    act(() => result.current.setAttribute());
    expect(result.current.run.verb).toBe(setUserProfileAttribute);
  });

  it('leaves the reader’s selection exactly as it was when a run starts', () => {
    const before = selectionStore.getSnapshot();
    const { result } = render();
    act(() => result.current.remove());
    expect(selectionStore.getSnapshot()).toBe(before);
  });

  it('× unticks only the rows ticked here', () => {
    const { result } = render();
    act(() => result.current.untickHere());
    expect(selectionStore.getSnapshot().picked.map((ref) => ref.id)).toEqual([
      '00uFAKEELSEWHERE001',
    ]);
    expect(result.current.active).toBe(false);
  });

  it('stays off when the bar may not show — another pane, or no tab', () => {
    const { result } = render(false);
    expect(result.current.active).toBe(false);
  });
});
