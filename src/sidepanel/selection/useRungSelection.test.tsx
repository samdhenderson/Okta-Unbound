/**
 * Tests for useRungSelection, which backs one rung's checkbox column with the
 * shared selection basket. See useSelection.test.tsx for the underlying
 * subscription and selectionStore.test.ts for the reducers both build on.
 *
 * The store is module-scoped and shared across every case in this process, so
 * each test clears it in `beforeEach` rather than constructing a fresh store.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRungSelection } from './useRungSelection';
import { SELECTION_LIMIT, selectionStore } from './selectionStore';

interface FakeEntity {
  id: string;
  name: string;
}

const fullGroupList: FakeEntity[] = [
  { id: '00gFAKE0001', name: 'Marketing' },
  { id: '00gFAKE0002', name: 'Engineering' },
  { id: '00gFAKE0003', name: 'Sales' },
];

const nameOf = (entity: FakeEntity) => entity.name;

beforeEach(() => {
  selectionStore.clearAll();
});

describe('useRungSelection', () => {
  it('resolves selectedEntities against the full list, so a pick survives the list being filtered down and back', () => {
    // This is the invariant inherited from useEntitySelection: selectedEntities
    // must never be computed from a filtered view, or a tick would vanish from
    // the basket the instant its row scrolled out of a search result.
    const { result, rerender } = renderHook(
      ({ entities }: { entities: FakeEntity[] }) => useRungSelection('group', entities, nameOf),
      { initialProps: { entities: fullGroupList } },
    );

    act(() => {
      result.current.toggleSelect('00gFAKE0002');
    });
    expect(result.current.selectedEntities.map((e) => e.id)).toEqual(['00gFAKE0002']);

    // Filter down to a list that excludes the ticked entity.
    rerender({ entities: [fullGroupList[0]] });
    expect(result.current.selectedIds.has('00gFAKE0002')).toBe(true);

    // Return to the full list: the tick is still resolvable to its entity.
    rerender({ entities: fullGroupList });
    expect(result.current.selectedEntities.map((e) => e.id)).toEqual(['00gFAKE0002']);
  });

  it('a group ticked through one rung hook shows up in a second, independently-rendered rung hook of the same kind', () => {
    // This is the reason the basket exists at all: one entity, one entry,
    // wherever it was ticked.
    const first = renderHook(() => useRungSelection('group', fullGroupList, nameOf));
    const second = renderHook(() => useRungSelection('group', fullGroupList, nameOf));

    act(() => {
      first.result.current.toggleSelect('00gFAKE0001');
    });

    expect(second.result.current.selectedIds.has('00gFAKE0001')).toBe(true);
    expect(second.result.current.selectedEntities.map((e) => e.id)).toEqual(['00gFAKE0001']);
  });

  it('a group hook does not report an entry ticked under kind user', () => {
    const users: FakeEntity[] = [{ id: '00uFAKE0001', name: 'user@example.com' }];
    const userHook = renderHook(() => useRungSelection('user', users, nameOf));
    const groupHook = renderHook(() => useRungSelection('group', fullGroupList, nameOf));

    act(() => {
      userHook.result.current.toggleSelect('00uFAKE0001');
    });

    expect(groupHook.result.current.selectedIds.size).toBe(0);
    expect(groupHook.result.current.selectedEntities).toEqual([]);
  });

  it('deselectShown on the group partition leaves a previously-ticked user entry untouched', () => {
    // A "Deselect shown" on the Groups rung silently wiping a 1,200-person cohort
    // ticked on the Users rung would be a serious bug, not a UX nit.
    const users: FakeEntity[] = [{ id: '00uFAKE0001', name: 'user@example.com' }];
    const userHook = renderHook(() => useRungSelection('user', users, nameOf));
    const groupHook = renderHook(() => useRungSelection('group', fullGroupList, nameOf));

    act(() => {
      userHook.result.current.toggleSelect('00uFAKE0001');
      groupHook.result.current.toggleSelect('00gFAKE0001');
    });
    expect(userHook.result.current.selectedIds.size).toBe(1);
    expect(groupHook.result.current.selectedIds.size).toBe(1);

    act(() => {
      groupHook.result.current.deselectShown(fullGroupList.map((g) => g.id));
    });

    expect(groupHook.result.current.selectedIds.size).toBe(0);
    expect(userHook.result.current.selectedIds.has('00uFAKE0001')).toBe(true);
  });

  it('toggleSelect does nothing for an id not present in entities — there is no display name to record', () => {
    const { result } = renderHook(() => useRungSelection('group', fullGroupList, nameOf));

    act(() => {
      result.current.toggleSelect('00gNOTINLIST');
    });

    expect(result.current.selectedIds.size).toBe(0);
  });

  it('toggleSelect releases an entity that has since left entities, because unticking needs only identity', () => {
    const { result, rerender } = renderHook(
      ({ entities }: { entities: FakeEntity[] }) => useRungSelection('group', entities, nameOf),
      { initialProps: { entities: fullGroupList } },
    );

    act(() => {
      result.current.toggleSelect('00gFAKE0002');
    });
    expect(result.current.selectedIds.has('00gFAKE0002')).toBe(true);

    // The entity leaves the list entirely (deleted upstream, or filtered away).
    rerender({ entities: fullGroupList.filter((g) => g.id !== '00gFAKE0002') });

    act(() => {
      result.current.toggleSelect('00gFAKE0002');
    });

    expect(result.current.selectedIds.has('00gFAKE0002')).toBe(false);
  });

  it('selectShown returns the AddOutcome with the added count on a Select-all', () => {
    const { result } = renderHook(() => useRungSelection('group', fullGroupList, nameOf));

    let outcome;
    act(() => {
      outcome = result.current.selectShown(fullGroupList.map((g) => g.id));
    });

    expect(outcome).toMatchObject({ added: 3, alreadyPicked: 0, refused: 0 });
    expect(result.current.selectedIds.size).toBe(3);
  });

  it('selectShown adds to the partition rather than replacing it — a row ticked elsewhere stays ticked', () => {
    const { result } = renderHook(() => useRungSelection('group', fullGroupList, nameOf));

    act(() => {
      result.current.toggleSelect('00gFAKE0003');
    });
    expect(result.current.selectedIds.has('00gFAKE0003')).toBe(true);

    let outcome;
    act(() => {
      outcome = result.current.selectShown(['00gFAKE0001', '00gFAKE0002']);
    });

    expect(result.current.selectedIds).toEqual(
      new Set(['00gFAKE0001', '00gFAKE0002', '00gFAKE0003']),
    );
    expect(outcome).toMatchObject({ added: 2, alreadyPicked: 0, refused: 0 });
  });

  it('deselectShown removes only the ids it is handed — a row ticked elsewhere stays ticked', () => {
    const { result } = renderHook(() => useRungSelection('group', fullGroupList, nameOf));

    act(() => {
      result.current.selectShown(fullGroupList.map((g) => g.id));
    });

    act(() => {
      result.current.deselectShown(['00gFAKE0001', '00gFAKE0002']);
    });

    expect(result.current.selectedIds).toEqual(new Set(['00gFAKE0003']));
  });

  it('selectShown over the cap adds nothing and leaves the ticks already held', () => {
    const many = Array.from({ length: SELECTION_LIMIT + 1 }, (_, index) => ({
      id: `00gFAKECAP${index}`,
      name: `Group ${index}`,
    }));
    const { result } = renderHook(() => useRungSelection('group', many, nameOf));

    act(() => {
      result.current.toggleSelect(many[0].id);
    });

    let outcome;
    act(() => {
      outcome = result.current.selectShown(many.map((g) => g.id));
    });

    expect(outcome).toMatchObject({ added: 0, refused: SELECTION_LIMIT });
    expect(result.current.selectedIds).toEqual(new Set([many[0].id]));
  });
});
