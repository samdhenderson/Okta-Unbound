/**
 * @module sidepanel/selection/useRungSelection
 * @description Backs a rung's checkbox column with the shared basket instead of
 * component-local state. Reach for it when converting a list rung from
 * {@link module:sidepanel/hooks/useEntitySelection}.
 *
 * @remarks
 * - It answers the same contract as `useEntitySelection` (a set of selected ids, a toggle, an
 *   add, a remove) from {@link module:sidepanel/selection/selectionStore}, so converting a
 *   rung is one hook swap rather than a rewrite of its rows.
 * - Picks survive a tab switch and are not private to the list that made them. The basket is
 *   keyed by `{kind, id}`, so `selectedIds` reports **every** entry of this kind, including
 *   ones ticked on another surface, and a row draws itself ticked whenever the entity is in
 *   the basket.
 * - `selectShown` **adds** the ids it is handed and `deselectShown` **removes** them. Neither
 *   touches an entry it was not handed, so a reader who ticked three people on the Users rung
 *   and then pressed *Select all shown* in a group keeps those three. The caller hands the
 *   filtered view's ids, so "shown" means the current search and filters.
 * - `selectShown` returns its {@link AddOutcome} rather than `void`. A Select-all that crosses
 *   {@link SELECTION_LIMIT} adds **nothing**, and the rung is the only thing that can say so on
 *   screen. Swallowing the return would leave a reader looking at an unchanged count with no
 *   explanation.
 * - Ids resolve against the **full** list, never the filtered view, so picks survive filtering.
 *
 * @see docs/selection-verbs.md
 */
import { useCallback, useMemo } from 'react';
import { useSelection } from './useSelection';
import type { AddOutcome, SelectionKind } from './selectionStore';

/** What {@link useRungSelection} hands a list rung. */
export interface RungSelection<T extends { id: string }> {
  /**
   * Every basket id of this kind, including entities ticked on another surface
   * and not present in `entities`.
   */
  selectedIds: Set<string>;
  /** The selected entities, resolved against the full list passed in. */
  selectedEntities: T[];
  /** Tick or untick one row. */
  toggleSelect: (id: string) => void;
  /**
   * Tick every id given, as *Select all shown*. Additive: entries already held,
   * including ones ticked on another screen, are kept.
   *
   * @returns What the basket did. A refusal adds nothing and must be reported.
   */
  selectShown: (ids: readonly string[]) => AddOutcome;
  /**
   * Untick every id given, as *Deselect shown*. Entries of this kind that were not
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
