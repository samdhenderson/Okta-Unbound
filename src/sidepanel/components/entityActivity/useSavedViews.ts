/**
 * @module sidepanel/components/entityActivity/useSavedViews
 * @description One org's saved Activity views and the last filters used on a surface, through
 * `savedViewStore`. Reads, subscribes and writes only while the pane is active.
 *
 * @remarks
 * - Views are filed per org: another org's views never reach this one, and without an origin
 *   the hook is inert.
 * - What reaches the store is `toStoredFilters`' output: enums, entity ids and the range.
 *   Search text, IPs, countries and the window are never stored.
 * - A refusal comes back as the store's code; the caller words it.
 *
 * @see docs/activity.md
 * @see docs/adr/0036-activity-saved-views-store-enums-and-ids.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EMPTY_ORIGIN_VIEWS,
  savedViewStore,
  toStoredFilters,
  type FilterInput,
  type LastUsed,
  type OriginViews,
  type SaveRefusal,
  type SavedView,
  type ViewSurface,
} from '../../activity/savedViewStore';
import type { ActivityRangePreset } from '../../activity/activityWindow';

/** Options for {@link useSavedViews}. */
export interface UseSavedViewsOptions {
  origin: string | null | undefined;
  surface: ViewSurface;
  /** The pane is on screen. Hidden, nothing is read, subscribed to or written. Defaults to `true`. */
  isActive?: boolean;
}

/** What {@link useSavedViews} exposes. */
export interface UseSavedViewsResult {
  /** This org's views for this surface, newest first. */
  saved: readonly SavedView[];
  /** The last filters used on this surface, if any and not expired. */
  lastUsed: LastUsed | null;
  /** The first read has settled (or there is no org to read). */
  ready: boolean;
  /** Keep the filters and range as a view. Resolves `null` when saved, else the store's code. */
  save: (filters: FilterInput, preset: ActivityRangePreset) => Promise<SaveRefusal | null>;
  remove: (id: string) => void;
  /** Remember the filters and range last used. Enums only. */
  setLastUsed: (filters: FilterInput, preset: ActivityRangePreset) => void;
}

interface Held {
  origin: string;
  views: OriginViews;
}

/** Hold one org's saved views for one surface. */
export function useSavedViews({
  origin,
  surface,
  isActive = true,
}: UseSavedViewsOptions): UseSavedViewsResult {
  const [held, setHeld] = useState<Held | null>(null);
  // A read that belongs to another org is not this org's: derive, so nothing lingers.
  const views = held && held.origin === origin ? held.views : EMPTY_ORIGIN_VIEWS;
  const ready = !origin || held?.origin === origin;
  const live = isActive && !!origin;
  const originRef = useRef(origin);
  useEffect(() => {
    originRef.current = origin;
  }, [origin]);

  useEffect(() => {
    if (!live || !origin) return;
    let cancelled = false;
    void savedViewStore.read(origin).then((read) => {
      if (!cancelled) setHeld({ origin, views: read });
    });
    const off = savedViewStore.subscribe((file) =>
      setHeld({ origin, views: savedViewStore.select(file, origin) }),
    );
    return () => {
      cancelled = true;
      off();
    };
  }, [live, origin]);

  const save = useCallback(
    async (filters: FilterInput, preset: ActivityRangePreset): Promise<SaveRefusal | null> => {
      if (!live || !origin) return 'no-origin';
      const view: SavedView = {
        id: crypto.randomUUID(),
        surface,
        preset,
        filters: toStoredFilters(filters),
        createdAt: Date.now(),
      };
      const outcome = await savedViewStore.save(origin, view);
      if (originRef.current === origin) setHeld({ origin, views: outcome.views });
      return outcome.refused;
    },
    [live, origin, surface],
  );

  const remove = useCallback(
    (id: string) => {
      if (!live || !origin) return;
      void savedViewStore.remove(origin, id).then((next) => {
        if (originRef.current === origin) setHeld({ origin, views: next });
      });
    },
    [live, origin],
  );

  const setLastUsed = useCallback(
    (filters: FilterInput, preset: ActivityRangePreset) => {
      if (!live || !origin) return;
      const { lens, kinds, outcome, actorClasses } = toStoredFilters(filters);
      const entry: LastUsed = {
        preset,
        filters: {
          lens,
          ...(kinds && { kinds }),
          ...(outcome && { outcome }),
          ...(actorClasses && { actorClasses }),
        },
        at: Date.now(),
      };
      void savedViewStore.setLastUsed(origin, surface, entry).then((next) => {
        if (originRef.current === origin) setHeld({ origin, views: next });
      });
    },
    [live, origin, surface],
  );

  const saved = useMemo(() => views.saved.filter((v) => v.surface === surface), [views, surface]);
  return { saved, lastUsed: views.lastUsed[surface] ?? null, ready, save, remove, setLastUsed };
}
