/**
 * @module sidepanel/hooks/useWorkingSet
 * @description Read side of the Home tab's working set: what is pinned, what was
 * recently open, and the two writes a reader can make.
 *
 * Two surfaces read it. Home lists the pins; it offers no pin toggle. The
 * panel top's Menu is the one place to pin: its Pin action on an open user,
 * group, app or rule page needs `isPinned` and `togglePin` but not the rows.
 * Both come from here so there is one subscription per surface rather than one
 * per row.
 *
 * Each surface keeps its own `chrome.storage.onChanged` subscription. It costs no
 * Okta traffic, and it is what lets Home reflect a pin made from the Menu while
 * Home was hidden.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  workingSetStore,
  EMPTY_WORKING_SET,
  type WorkingSet,
  type WorkingSetKind,
  type WorkingSetRef,
} from '../../shared/storage/workingSetStore';

/** What {@link useWorkingSet} exposes. */
export interface UseWorkingSetResult {
  /** Entities the reader chose to keep. */
  pinned: WorkingSetRef[];
  /** Entities recently opened, most recent first. */
  recent: WorkingSetRef[];
  /** `true` until the first read settles, so a cold panel can hold its copy. */
  isReading: boolean;
  /** Whether one entity is currently pinned. */
  isPinned: (kind: WorkingSetKind, id: string) => boolean;
  /** Pin an entity, or release it if it is already pinned. */
  togglePin: (ref: Omit<WorkingSetRef, 'lastSeenAt'>) => void;
  /** Drop an entity from both lists. */
  forget: (kind: WorkingSetKind, id: string) => void;
  /** Put a released pin back at the position it held. */
  restorePin: (ref: WorkingSetRef, index: number) => void;
}

/**
 * Subscribe to one org's working set.
 *
 * @param origin - Okta org origin. `null` reads nothing rather than another
 * org's rows, and both writes become no-ops.
 * @returns See {@link UseWorkingSetResult}.
 *
 * @example
 * ```tsx
 * const workingSet = useWorkingSet(oktaOrigin);
 * const pinned = workingSet.isPinned('group', group.id);
 * workingSet.togglePin({ kind: 'group', id: group.id, name: group.name });
 * ```
 */
export function useWorkingSet(origin: string | null | undefined): UseWorkingSetResult {
  const [set, setSet] = useState<WorkingSet>(EMPTY_WORKING_SET);
  const [isReading, setIsReading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsReading(true);
    // Blank the previous org's rows before the read, so a name from the org you
    // just left cannot linger under the new one's identity.
    setSet(EMPTY_WORKING_SET);
    void workingSetStore
      .read(origin)
      .then((stored) => {
        if (!cancelled) setSet(stored);
      })
      .finally(() => {
        if (!cancelled) setIsReading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [origin]);

  // Repaint when any surface writes — including a drill-in recorded on another
  // tab while Home was hidden.
  useEffect(() => {
    if (!origin) return;
    return workingSetStore.subscribe((file) => setSet(workingSetStore.select(file, origin)));
  }, [origin]);

  const isPinned = useCallback(
    (kind: WorkingSetKind, id: string) =>
      set.pinned.some((entry) => entry.kind === kind && entry.id === id),
    [set.pinned],
  );

  const togglePin = useCallback(
    (ref: Omit<WorkingSetRef, 'lastSeenAt'>) => {
      // Applied optimistically as well as persisted: the storage broadcast does
      // not fire in the page that wrote it, so waiting for it would leave the
      // button unpressed until the next unrelated change.
      void workingSetStore.togglePin(origin, ref).then(setSet);
    },
    [origin],
  );

  const forget = useCallback(
    (kind: WorkingSetKind, id: string) => {
      void workingSetStore.forget(origin, { kind, id }).then(setSet);
    },
    [origin],
  );

  const restorePin = useCallback(
    (ref: WorkingSetRef, index: number) => {
      void workingSetStore.restorePin(origin, ref, index).then(setSet);
    },
    [origin],
  );

  return {
    pinned: set.pinned,
    recent: set.recent,
    isReading,
    isPinned,
    togglePin,
    forget,
    restorePin,
  };
}
