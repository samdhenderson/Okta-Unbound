/**
 * @module sidepanel/hooks/useWorkingSetEntry
 * @description Write side of the working set: the declarative recorder a detail rung mounts to
 * say "this is what is open".
 *
 * @remarks
 * - The rung records, not the navigation machinery. `NavigationContext` fires only on
 *   cross-tab jumps, and `useViewStack` is generic over an opaque `TEntry` and has no side
 *   effects by contract. The rung is the one surface that knows all four facts at once: kind,
 *   id, name, and which pane is open.
 */
import { useEffect } from 'react';
import { workingSetStore, type WorkingSetKind } from '../../shared/storage/workingSetStore';

/** Options for {@link useWorkingSetEntry}. */
export interface UseWorkingSetEntryOptions {
  /** Okta org origin. `null` records nothing. */
  origin: string | null | undefined;
  /** Which detail rung this is. */
  kind: WorkingSetKind;
  /** Okta id of the open entity, or `null`/`undefined` on a rung with none. */
  id: string | null | undefined;
  /** Display name, as the header shows it. */
  name: string | null | undefined;
  /**
   * Which pane is open, when the rung has panes. Changing it rewrites the
   * entry, so a returning reader lands where they left off. Omit on a rung
   * without panes rather than inventing a location.
   */
  pane?: string;
  /**
   * Whether to record. Pass the tab's `isActive`: tabs stay mounted, so a hidden
   * rung would otherwise keep re-asserting itself as "most recent".
   */
  enabled?: boolean;
}

/**
 * Record the entity this rung has open, and keep its pane up to date.
 *
 * @example
 * ```ts
 * useWorkingSetEntry({
 *   origin: oktaOrigin,
 *   kind: 'group',
 *   id: group?.id,
 *   name: group?.name,
 *   pane: activePane,
 *   enabled: isActive,
 * });
 * ```
 */
export function useWorkingSetEntry({
  origin,
  kind,
  id,
  name,
  pane,
  enabled = true,
}: UseWorkingSetEntryOptions): void {
  useEffect(() => {
    if (!enabled || !origin || !id) return;
    // A nameless entity has not loaded yet; recording it would put a raw id on
    // Home for the second before the name arrives.
    if (!name) return;
    void workingSetStore.touch(origin, { kind, id, name, lastPane: pane });
  }, [origin, kind, id, name, pane, enabled]);
}
