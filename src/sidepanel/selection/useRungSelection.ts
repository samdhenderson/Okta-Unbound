/**
 * @module sidepanel/selection/useRungSelection
 * @description Back a rung's checkbox column with the shared basket instead of
 * component-local state.
 *
 * Every list in this panel already draws its rows against the same small
 * contract — a set of selected ids, a toggle, a replace, a clear — which
 * {@link module:sidepanel/hooks/useEntitySelection} has served with `useState`.
 * This is the same contract answered by
 * {@link module:sidepanel/selection/selectionStore}, so converting a rung is one
 * hook swap rather than a rewrite of its rows.
 *
 * ## What changes when a rung swaps
 *
 * The picks stop dying on a tab switch, and they stop being private to the list
 * that made them. A group ticked on the Groups rung is the same basket entry as
 * the same group ticked inside a user's memberships, because the basket is keyed
 * by `{kind, id}` — so `selectedIds` here reports **every** entry of this kind,
 * including ones ticked somewhere else. That is deliberate: a row must draw
 * itself ticked if the entity is in the basket, whatever surface put it there.
 *
 * ## The one place the contract had to widen
 *
 * `replaceSelection` returns its {@link AddOutcome} rather than `void`. A
 * Select-all that crosses {@link SELECTION_LIMIT} adds **nothing** and changes
 * nothing — the replace is atomic, so a refusal leaves the partition exactly as
 * it was — and the rung is the only thing that can say so on screen. Swallowing that return would leave a reader looking at an unchanged
 * count with no explanation, which is the failure the all-or-nothing rule exists
 * to make visible.
 *
 * The invariant `useEntitySelection` documents is preserved exactly: ids resolve
 * against the **full** list, never the filtered view, so picks survive filtering.
 */
import { useCallback, useMemo } from 'react';
import { useSelection } from './useSelection';
import type { AddOutcome, SelectionKind } from './selectionStore';

/** What {@link useRungSelection} hands a list rung. */
export interface RungSelection<T extends { id: string }> {
  /**
   * Every basket id of this kind — including entities ticked on another surface
   * and not present in `entities`.
   */
  selectedIds: Set<string>;
  /** The selected entities, resolved against the full list passed in. */
  selectedEntities: T[];
  /** Tick or untick one row. */
  toggleSelect: (id: string) => void;
  /**
   * Replace this kind's whole partition — Select-all over a filtered view, or
   * loading a saved set.
   *
   * @returns What the basket did. A refusal adds nothing and must be reported.
   */
  replaceSelection: (ids: string[]) => AddOutcome;
  /** Empty this kind's partition, leaving other kinds alone. */
  deselectAll: () => void;
}

/**
 * Own a rung's selection through the shared basket.
 *
 * @param kind - Which partition this rung's rows belong to.
 * @param entities - The **full** entity list, not a filtered view.
 * @param nameOf - How to read an entity's display name, which is the one extra
 * fact the basket stores so a picked row stays reviewable after you navigate away
 * from the list that produced it.
 */
export function useRungSelection<T extends { id: string }>(
  kind: SelectionKind,
  entities: T[],
  nameOf: (entity: T) => string,
): RungSelection<T> {
  const { basket, isPicked, toggle, remove, replaceKind, clearKind } = useSelection();

  const selectedIds = useMemo(
    () => new Set(basket.picked.filter((ref) => ref.kind === kind).map((ref) => ref.id)),
    [basket, kind],
  );

  const selectedEntities = useMemo(
    () => entities.filter((entity) => selectedIds.has(entity.id)),
    [entities, selectedIds],
  );

  const toggleSelect = useCallback(
    (id: string) => {
      // Unticking is asymmetric with ticking, and deliberately so: releasing an
      // entity needs only its identity, so a row whose entity has since left the
      // list can still be released. Ticking needs a display name, and a row the
      // caller cannot produce was never on screen — so there is nothing to add,
      // and inventing a placeholder name would put an unreviewable row in the
      // basket.
      if (isPicked(kind, id)) {
        remove({ kind, id });
        return;
      }
      const entity = entities.find((candidate) => candidate.id === id);
      if (!entity) return;
      toggle({ kind, id, name: nameOf(entity) });
    },
    [entities, isPicked, kind, nameOf, remove, toggle],
  );

  const replaceSelection = useCallback(
    (ids: string[]) => {
      const wanted = new Set(ids);
      // One atomic replace, never clear-then-add. Clearing first would mean a
      // batch the cap refuses empties the partition on its way to reporting that
      // it added nothing — a reader who pressed Select-all on too wide a filter
      // would lose the cohort they had already assembled.
      return replaceKind(
        kind,
        entities
          .filter((entity) => wanted.has(entity.id))
          .map((entity) => ({ kind, id: entity.id, name: nameOf(entity) })),
      );
    },
    [entities, kind, nameOf, replaceKind],
  );

  const deselectAll = useCallback(() => {
    clearKind(kind);
  }, [clearKind, kind]);

  return { selectedIds, selectedEntities, toggleSelect, replaceSelection, deselectAll };
}
