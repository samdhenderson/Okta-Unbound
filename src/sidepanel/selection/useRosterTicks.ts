/**
 * @module sidepanel/selection/useRosterTicks
 * @description The scoped-run seam for a group page: which of this group's
 * members the reader has ticked, how many people are ticked elsewhere, and a
 * way to untick only the ones here.
 *
 * @remarks
 * - A group-page action changes only the rows ticked in **this** group's list. People
 *   ticked on other pages are stated ("3 more on other pages, not included") and never
 *   acted on.
 * - Running the action neither consumes nor alters the reader's wider selection. The run
 *   gets a basket built as a value (`cohortBasket.groupMembersBasket`), never a write to
 *   the store.
 * - The only write here is {@link RosterTicks.untickHere}, the selection bar's **×**. It
 *   releases exactly the rows ticked in this roster.
 */
import { useCallback, useMemo } from 'react';
import type { OktaUser } from '../../shared/types';
import { rosterTicks, type RosterTicks as Split } from './cohortBasket';
import { useSelection } from './useSelection';

/** What {@link useRosterTicks} hands a group page. */
export interface RosterTicks extends Split {
  /** Untick the rows ticked in this roster; ticks elsewhere stay. */
  untickHere: () => void;
}

const NONE: readonly OktaUser[] = [];

/**
 * Split the reader's ticks against one group's roster.
 *
 * @param roster - The group's full loaded roster, or `null` before it has loaded. Until
 *   then nothing is ticked here, and every tick counts as elsewhere.
 * @returns The ticked members, the count elsewhere, and the scoped untick.
 */
export function useRosterTicks(roster: readonly OktaUser[] | null): RosterTicks {
  const { basket, removeMany } = useSelection();
  const split = useMemo(() => rosterTicks(basket, roster ?? NONE), [basket, roster]);
  const { here } = split;
  const untickHere = useCallback(
    () =>
      removeMany(
        'user',
        here.map((user) => user.id),
      ),
    [here, removeMany],
  );
  return { ...split, untickHere };
}
