/**
 * @module sidepanel/selection/useRungSelection
 * @description Back a rung's checkbox column with the shared basket instead of
 * component-local state.
 *
 * Every list in this panel already draws its rows against the same small
 * contract — a set of selected ids, a toggle, an add, a remove — which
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
 * ## Select all adds, Deselect removes, and both act on what is shown
 *
 * `selectShown` **adds** the ids it is handed and `deselectShown` **removes**
 * them; neither touches an entry it was not handed. A reader who ticked three
 * people on the Users rung, then opened a group and pressed *Select all shown*,
 * still has those three: the list's control is about the rows in front of them,
 * and a Select-all that silently replaced the partition used to throw away a
 * cohort assembled on another screen. The caller hands the filtered view's ids,
 * so "shown" means the current search and filters.
 *
 * `selectShown` returns its {@link AddOutcome} rather than `void`. A Select-all
 * that crosses {@link SELECTION_LIMIT} adds **nothing** and changes nothing — the
 * add is all-or-nothing — and the rung is the only thing that can say so on
 * screen. Swallowing that return would leave a reader looking at an unchanged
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
   * Tick every id given — *Select all shown*. Additive: entries already held,
   * including ones ticked on another screen, are kept.
   *
   * @returns What the basket did. A refusal adds nothing and must be reported.
   */
  selectShown: (ids: readonly string[]) => AddOutcome;
  /**
   * Untick every id given — *Deselect shown*. Entries of this kind that were not
   * handed in, including ones ticked on another screen, are kept.
   */
  deselectShown: (ids: readonly string[]) => void;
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
  const { basket, isPicked, toggle, remove, addMany, removeMany } = useSelection();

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

  const selectShown = useCallback(
    (ids: readonly string[]) => {
      const wanted = new Set(ids);
      // Resolved against the full list for the display name, the same reason
      // `toggleSelect` resolves: a row the caller cannot name was never shown.
      return addMany(
        entities
          .filter((entity) => wanted.has(entity.id))
          .map((entity) => ({ kind, id: entity.id, name: nameOf(entity) })),
      );
    },
    [addMany, entities, kind, nameOf],
  );

  const deselectShown = useCallback(
    (ids: readonly string[]) => {
      removeMany(kind, ids);
    },
    [kind, removeMany],
  );

  return { selectedIds, selectedEntities, toggleSelect, selectShown, deselectShown };
}
