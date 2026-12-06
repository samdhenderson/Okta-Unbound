/**
 * @module sidepanel/selection/useCollections
 * @description Read side of one org's saved collections, and the three writes a
 * reader can make: save, rename, forget.
 *
 * @remarks
 * - Arranged like {@link module:sidepanel/hooks/useWorkingSet}: one read on mount, one
 *   `chrome.storage.onChanged` subscription so a write from any surface repaints, and
 *   optimistic application of this panel's own writes, because the storage broadcast does
 *   not fire in the page that wrote it.
 * - Unlike the basket's {@link module:sidepanel/selection/useSelection}, this hook takes an
 *   `origin` rather than reading a module-level one. Collections are filed per org on disk,
 *   and a hook that guessed the org would be the exact leak the store's scoping exists to
 *   prevent.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  collectionStore,
  type Collection,
  type CollectionRow,
  type SaveOutcome,
} from './collectionStore';

/** What {@link useCollections} exposes. */
export interface UseCollectionsResult {
  /** The org's saved collections, newest first. */
  collections: Collection[];
  /**
   * `true` until the first read settles.
   *
   * A cold panel holds its copy rather than rendering "no collections": an
   * absence that has not been established yet is not an answer
   * (`docs/claims.md`).
   */
  isReading: boolean;
  /** Save the given rows under a name. Refuses whole rather than truncating. */
  save: (name: string, rows: CollectionRow[]) => Promise<SaveOutcome>;
  /** Rename one collection. Refuses a blank, over-long or colliding name. */
  rename: (id: string, name: string) => Promise<SaveOutcome>;
  /** Forget one collection. */
  remove: (id: string) => void;
}

/**
 * Subscribe to one org's saved collections.
 *
 * @param origin - Okta org origin. `null` reads nothing rather than another
 * org's collections, and every write refuses with `no-origin`.
 * @returns See {@link UseCollectionsResult}.
 *
 * @example
 * ```tsx
 * const { collections, save } = useCollections(oktaOrigin);
 * const outcome = await save('Marketing rename', rows);
 * if (outcome.refused) setError(refusalMessage(outcome.refused));
 * ```
 */
export function useCollections(origin: string | null | undefined): UseCollectionsResult {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [isReading, setIsReading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsReading(true);
    // Blank the previous org's collections immediately rather than after the
    // read settles: a cohort name from the org you just left must not linger
    // under the new one's identity, even for a frame.
    setCollections([]);
    void collectionStore
      .read(origin)
      .then((stored) => {
        if (!cancelled) setCollections(stored);
      })
      .finally(() => {
        if (!cancelled) setIsReading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [origin]);

  useEffect(() => {
    if (!origin) return;
    return collectionStore.subscribe((file) =>
      setCollections(collectionStore.select(file, origin)),
    );
  }, [origin]);

  const save = useCallback(
    async (name: string, rows: CollectionRow[]) => {
      const outcome = await collectionStore.save(origin, name, rows);
      // Applied optimistically as well as persisted — see the module doc. On a
      // refusal `outcome.collections` is the unchanged list, so this is still
      // the right thing to set.
      if (outcome.refused === null) setCollections(outcome.collections);
      return outcome;
    },
    [origin],
  );

  const rename = useCallback(
    async (id: string, name: string) => {
      const outcome = await collectionStore.rename(origin, id, name);
      if (outcome.refused === null) setCollections(outcome.collections);
      return outcome;
    },
    [origin],
  );

  const remove = useCallback(
    (id: string) => {
      void collectionStore.remove(origin, id).then(setCollections);
    },
    [origin],
  );

  return { collections, isReading, save, rename, remove };
}
