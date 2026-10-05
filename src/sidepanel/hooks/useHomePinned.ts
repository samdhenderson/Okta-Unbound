/**
 * @module sidepanel/hooks/useHomePinned
 * @description Everything Home's Pinned list does: which pins there are, and
 * Unpin with Undo.
 *
 * A pin is a way back to an entity, not a report on it: the list names each pin
 * and opens it, and the entity's own page says the rest. So nothing here reads
 * Okta — Home on screen spends nothing on its pins.
 */
import type { WorkingSetRef } from '../../shared/storage/workingSetStore';
import { useUnpinUndo, type UnpinTarget, type UnpinUndo } from './useUnpinUndo';

/** What {@link useHomePinned} returns. */
export interface HomePinned {
  /** How many pins there are. */
  total: number;
  /** The pins, in pinned order. */
  pins: WorkingSetRef[];
  /** Unpin, with Undo. */
  unpin: UnpinUndo;
}

/** Options for {@link useHomePinned}. */
export interface UseHomePinnedOptions {
  /** The org's working set. */
  workingSet: UnpinTarget;
}

/**
 * Drive the Pinned list.
 *
 * @param options - See {@link UseHomePinnedOptions}.
 */
export function useHomePinned({ workingSet }: UseHomePinnedOptions): HomePinned {
  const unpin = useUnpinUndo(workingSet);
  return { total: workingSet.pinned.length, pins: workingSet.pinned, unpin };
}
