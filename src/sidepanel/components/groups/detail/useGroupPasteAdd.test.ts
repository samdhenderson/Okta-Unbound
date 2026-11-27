/**
 * Tests for useGroupPasteAdd: the pasted-list add runs the house add verb over a
 * basket of this group and exactly the resolved people, and folds into the
 * roster only the members Okta confirmed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useGroupPasteAdd } from './useGroupPasteAdd';
import { selectionStore } from '../../../selection/selectionStore';
import type { VerbApi } from '../../../selection/verbs/types';
import type { OktaUser } from '../../../../shared/types';

vi.mock('../../../../shared/undoManager', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  logBulkAddAction: vi.fn(async () => undefined),
}));

const person = (n: number): OktaUser => ({
  id: `00uFAKEPASTE00000${n}`,
  status: 'ACTIVE',
  profile: {
    firstName: 'Pasted',
    lastName: `${n}`,
    email: `p${n}@example.com`,
    login: `p${n}@example.com`,
  },
});
const ADA = person(1);
const GRACE = person(2);
const group = { id: '00gFAKEGROUP0000001', name: 'Engineering - All' };

/** A client whose membership write succeeds for everyone but `refuse`. */
function fakeApi(refuse: Set<string>) {
  const addUserToGroup = vi.fn(async (_g: string, _n: string, user: { id: string }) =>
    refuse.has(user.id) ? { success: false, error: 'refused' } : { success: true },
  );
  const api = {
    batchGetUserDetails: vi.fn(
      async (ids: string[]) =>
        new Map([ADA, GRACE].filter((u) => ids.includes(u.id)).map((u) => [u.id, u])),
    ),
    runOperation: vi.fn(
      async (
        _name: string,
        items: unknown[],
        task: (item: unknown, i: number) => Promise<unknown>,
      ) => {
        for (let i = 0; i < items.length; i += 1) await task(items[i], i);
        return {
          results: [],
          total: items.length,
          completed: items.length,
          failed: 0,
          skipped: 0,
          stoppedByError: false,
          cancelled: false,
        };
      },
    ),
    addUserToGroup,
  };
  return { api: api as unknown as VerbApi, addUserToGroup };
}

beforeEach(() => selectionStore.clearAll());

describe('useGroupPasteAdd', () => {
  it('scopes the run to this group and exactly the pasted people, leaving the reader’s selection alone', async () => {
    selectionStore.toggle({ kind: 'user', id: '00uFAKEELSEWHERE001', name: 'ticked elsewhere' });
    const before = selectionStore.getSnapshot();
    const { api } = fakeApi(new Set());
    const { result } = renderHook(() => useGroupPasteAdd({ group, api, onMembersAdded: vi.fn() }));

    act(() => result.current.start([ADA, GRACE]));

    expect(result.current.basket.picked.map((ref) => `${ref.kind}:${ref.id}`)).toEqual([
      `group:${group.id}`,
      `user:${ADA.id}`,
      `user:${GRACE.id}`,
    ]);
    await waitFor(() => expect(result.current.run.stage).toBe('confirm'));
    expect(result.current.run.preflight?.cost).toEqual({ requests: 2, writes: 2 });
    expect(selectionStore.getSnapshot()).toBe(before);
  });

  it('folds into the roster only the members Okta confirmed', async () => {
    const onMembersAdded = vi.fn();
    const { api } = fakeApi(new Set([GRACE.id]));
    const { result } = renderHook(() => useGroupPasteAdd({ group, api, onMembersAdded }));

    act(() => result.current.start([ADA, GRACE]));
    await waitFor(() => expect(result.current.run.stage).toBe('confirm'));
    act(() => result.current.run.confirm());
    await waitFor(() => expect(result.current.run.stage).toBe('results'));

    expect(onMembersAdded).toHaveBeenCalledTimes(1);
    expect(onMembersAdded).toHaveBeenCalledWith([ADA]);
  });
});
