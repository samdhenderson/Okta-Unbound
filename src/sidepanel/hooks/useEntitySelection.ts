/**
 * @module sidepanel/hooks/useEntitySelection
 * @description Checkbox selection for any list of id-bearing entities. A section
 * wraps it in a thin typed hook of its own.
 *
 * @remarks
 * - Selection is stored as ids and resolved against the full entity list, so picks
 *   survive filtering and live/cached mode switches.
 * - Do not scope the selection to a filtered list. Hidden picks must stay selected.
 */

import { useState, useMemo, useCallback } from 'react';

/** Selection state and mutators returned by {@link useEntitySelection}. */
export interface EntitySelection<T extends { id: string }> {
  /** The selected ids (source of truth). */
  selectedIds: Set<string>;
  /** The selected entities, resolved against the full list passed in. */
  selectedEntities: T[];
  /** Toggle a single id in/out of the selection. */
  toggleSelect: (id: string) => void;
  /** Replace the whole selection (Select All against filtered ids, or load a saved set). */
  replaceSelection: (ids: string[]) => void;
  /** Clear the selection. */
  deselectAll: () => void;
}

/**
 * Owns entity selection. `selectedEntities` derives from the full `entities` list,
 * never a filtered view, so hidden picks stay selected across filtering and
 * live/cached mode switches. Do not re-scope this to a filtered list.
 *
 * @param entities - The full entity list selected ids are resolved against.
 * @returns `selectedIds`, the resolved `selectedEntities`, and the
 * `toggleSelect` / `replaceSelection` / `deselectAll` mutators.
 */
export function useEntitySelection<T extends { id: string }>(entities: T[]): EntitySelection<T> {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const replaceSelection = useCallback((ids: string[]) => {
    setSelectedIds(new Set(ids));
  }, []);

  const deselectAll = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const selectedEntities = useMemo(
    () => entities.filter((entity) => selectedIds.has(entity.id)),
    [entities, selectedIds],
  );

  return { selectedIds, selectedEntities, toggleSelect, replaceSelection, deselectAll };
}
