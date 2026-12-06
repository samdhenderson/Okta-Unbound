/**
 * @module sidepanel/selection/useSelection
 * @description Reads and writes the selection basket from anywhere in the panel. A thin
 * subscription over {@link module:sidepanel/selection/selectionStore}, used by every rung that
 * can tick a row, the chrome that counts what has been ticked and the surface that reviews it.
 *
 * @remarks
 * - No provider is involved, so a story or a unit test that renders one row in isolation gets a
 *   working basket rather than a thrown "outside a provider". The store is simply empty.
 * - The mutators are stable for the life of the component, because the store is a singleton, so
 *   a row can pass `toggle` straight into a memoized child. `isPicked` is the exception: it is a
 *   new function on every basket change, so a memoized row holding it re-renders when the
 *   basket moves.
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  countsByKind,
  isPicked as isPickedIn,
  selectionStore,
  type AddOutcome,
  type SelectionBasket,
  type SelectionKind,
  type SelectionRef,
} from './selectionStore';

/** What {@link useSelection} hands back. */
export interface Selection {
  /** The whole basket, in pick order. */
  basket: SelectionBasket;
  /** How many entities are ticked, across every kind. */
  total: number;
  /** One entry per **non-empty** kind: an empty partition is absent, not zero. */
  counts: Partial<Record<SelectionKind, number>>;
  /** Whether one entity is ticked. */
  isPicked: (kind: SelectionKind, id: string) => boolean;
  /** Tick or untick one entity, whichever it is not already. */
  toggle: (ref: Omit<SelectionRef, 'pickedAt'>) => void;
  /**
   * Tick many at once, as a Select-all over a filtered list.
   *
   * Returns the outcome rather than swallowing it: a batch refused by the cap
   * adds nothing, and the caller is the only thing that can say so on screen.
   */
  addMany: (refs: Omit<SelectionRef, 'pickedAt'>[]) => AddOutcome;
  /**
   * Replace one partition wholesale: a Select-all, or loading a saved set.
   *
   * Atomic: a batch the cap refuses leaves the partition exactly as it was,
   * rather than emptying it first and reporting that nothing was added.
   */
  replaceKind: (kind: SelectionKind, refs: Omit<SelectionRef, 'pickedAt'>[]) => AddOutcome;
  /** Untick one entity. */
  remove: (ref: { kind: SelectionKind; id: string }) => void;
  /** Untick many entities of one kind, as a list's *Deselect shown*. */
  removeMany: (kind: SelectionKind, ids: readonly string[]) => void;
  /** Empty one partition, leaving the others alone. */
  clearKind: (kind: SelectionKind) => void;
  /** Empty the whole basket. */
  clearAll: () => void;
}

/**
 * Subscribe to the selection basket.
 *
 * @returns The basket, its per-kind breakdown, and the verbs that change it.
 */
export function useSelection(): Selection {
  const basket = useSyncExternalStore(
    useCallback((listener: () => void) => selectionStore.subscribe(listener), []),
    useCallback(() => selectionStore.getSnapshot(), []),
  );

  const counts = useMemo(() => countsByKind(basket), [basket]);

  // Closes over `basket` rather than reading the store, so it is a new function
  // on every change. That is the point: a memoized row holding this callback must
  // re-render when the basket moves, or it would keep drawing a stale tick.
  const isPicked = useCallback(
    (kind: SelectionKind, id: string) => isPickedIn(basket, kind, id),
    [basket],
  );

  const toggle = useCallback((ref: Omit<SelectionRef, 'pickedAt'>) => {
    selectionStore.toggle(ref);
  }, []);
  const addMany = useCallback(
    (refs: Omit<SelectionRef, 'pickedAt'>[]) => selectionStore.addMany(refs),
    [],
  );
  const replaceKind = useCallback(
    (kind: SelectionKind, refs: Omit<SelectionRef, 'pickedAt'>[]) =>
      selectionStore.replaceKind(kind, refs),
    [],
  );
  const remove = useCallback((ref: { kind: SelectionKind; id: string }) => {
    selectionStore.remove(ref);
  }, []);
  const removeMany = useCallback((kind: SelectionKind, ids: readonly string[]) => {
    selectionStore.removeMany(kind, ids);
  }, []);
  const clearKind = useCallback((kind: SelectionKind) => {
    selectionStore.clearKind(kind);
  }, []);
  const clearAll = useCallback(() => {
    selectionStore.clearAll();
  }, []);

  return {
    basket,
    total: basket.picked.length,
    counts,
    isPicked,
    toggle,
    addMany,
    replaceKind,
    remove,
    removeMany,
    clearKind,
    clearAll,
  };
}
