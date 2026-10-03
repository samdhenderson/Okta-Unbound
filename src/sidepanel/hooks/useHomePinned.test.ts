/**
 * Tests for the Pinned card's state: the first shown pin is selected until the
 * reader picks one, unpinning the selected pin selects its neighbour, a filter
 * whose kind has no pins left falls back to every pin, and a pin's questions
 * carry the pin and nothing else.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { EntityFactsApi } from '../entityFacts/entityFacts';
import type { WorkingSetRef } from '../../shared/storage/workingSetStore';
import { useHomePinned } from './useHomePinned';

const ref = (kind: WorkingSetRef['kind'], id: string): WorkingSetRef => ({
  kind,
  id,
  name: `${kind} ${id}`,
  lastSeenAt: 1,
});
const G1 = ref('group', '00gFAKE0000000000001');
const U1 = ref('user', '00uFAKE0000000000001');
const G2 = ref('group', '00gFAKE0000000000002');
const R1 = ref('rule', '0prFAKE0000000000001');

const api = { makeApiRequest: vi.fn() } as unknown as EntityFactsApi;

const setup = (initial: WorkingSetRef[]) => {
  const forget = vi.fn();
  const restorePin = vi.fn();
  const hook = renderHook(
    ({ pinned }) =>
      useHomePinned({
        api,
        oktaOrigin: 'https://example.okta.com',
        workingSet: { pinned, forget, restorePin },
        enabled: false,
      }),
    { initialProps: { pinned: initial } },
  );
  return { ...hook, forget };
};

describe('useHomePinned', () => {
  it('selects the first shown pin until the reader picks one', () => {
    const { result } = setup([G1, U1, G2]);
    expect(result.current.selected).toEqual(G1);
    act(() => result.current.select(G2));
    expect(result.current.selected).toEqual(G2);
  });

  it('selects the neighbour when the selected pin is unpinned', () => {
    const { result, rerender, forget } = setup([G1, U1, G2]);
    act(() => result.current.select(U1));
    act(() => result.current.unpin.unpin(U1));
    expect(forget).toHaveBeenCalledWith('user', U1.id);
    rerender({ pinned: [G1, G2] });
    expect(result.current.selected).toEqual(G2);
  });

  it('selects the previous pin when the last one is unpinned', () => {
    const { result, rerender } = setup([G1, U1, G2]);
    act(() => result.current.select(G2));
    act(() => result.current.unpin.unpin(G2));
    rerender({ pinned: [G1, U1] });
    expect(result.current.selected).toEqual(U1);
  });

  it('filters by kind, and falls back to every pin when that kind runs out', () => {
    const { result, rerender } = setup([G1, U1, G2]);
    expect(result.current.kinds).toEqual(['group', 'user']);
    act(() => result.current.setFilter('user'));
    expect(result.current.shown).toEqual([U1]);
    rerender({ pinned: [G1, G2] });
    expect(result.current.filter).toBe('all');
    expect(result.current.shown).toEqual([G1, G2]);
  });

  it('offers questions that carry only the pin, and none for a rule', () => {
    const { result } = setup([U1, R1]);
    const pinRef = { kind: 'user', id: U1.id, name: U1.name };
    expect(result.current.asks.length).toBeGreaterThan(0);
    for (const ask of result.current.asks) {
      // A slot value, or the entity a scoped picker reads from — never anything else.
      const scoped = ask.scope?.kind === 'predicate-from-user' ? [ask.scope.user] : [];
      expect([...Object.values(ask.slots), ...scoped]).toEqual([pinRef]);
    }
    act(() => result.current.select(R1));
    expect(result.current.asks).toEqual([]);
  });
});
