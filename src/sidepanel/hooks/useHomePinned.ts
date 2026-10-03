/**
 * @module sidepanel/hooks/useHomePinned
 * @description Everything Home's Pinned card does: which pins the kind filter
 * shows, which one is selected, its facts, its questions, and Unpin with Undo.
 *
 * **Selection survives an unpin.** Unpinning the selected pin selects its
 * neighbour — the next pin, or the previous one at the end of the rail — so
 * the reader's place holds rather than jumping back to the first pin.
 *
 * **A pin's questions prefill only the pin.** They are the concierge's cards
 * for that entity (`ask/concierge`): the pin fills its own slot, and every
 * counterpart stays for the reader to choose, or is picked from a narrower
 * list the pin defines ("find users who share Joe's…").
 */
import { useMemo, useState } from 'react';
import { conciergeCards } from '../ask/concierge';
import type { AskPrefill } from '../ask/then';
import type { EntityFactsApi } from '../entityFacts/entityFacts';
import type { WorkingSetKind, WorkingSetRef } from '../../shared/storage/workingSetStore';
import { useEntityFacts, type EntityFactsRead } from './useEntityFacts';
import { useUnpinUndo, type UnpinTarget, type UnpinUndo } from './useUnpinUndo';

/** A kind filter: one kind, or every pin. */
export type PinFilter = WorkingSetKind | 'all';

/** What {@link useHomePinned} returns. */
export interface HomePinned {
  /** How many pins there are, whatever the filter shows. */
  total: number;
  /** The kinds present among the pins, in first-pinned order. */
  kinds: WorkingSetKind[];
  /** The filter in force; `all` when the chosen kind has no pins left. */
  filter: PinFilter;
  /** Choose a filter. */
  setFilter: (filter: PinFilter) => void;
  /** The pins the filter shows, in pinned order. */
  shown: WorkingSetRef[];
  /** The selected pin, or `null` with none shown. */
  selected: WorkingSetRef | null;
  /** Select a pin. */
  select: (pin: WorkingSetRef) => void;
  /** The selected pin's facts. */
  detail: EntityFactsRead;
  /** Whether a pin can be read now — Home on screen with a connected Okta tab. */
  readable: boolean;
  /** The questions the selected pin can start. */
  asks: AskPrefill[];
  /** Unpin, with Undo. */
  unpin: UnpinUndo;
}

/** Options for {@link useHomePinned}. */
export interface UseHomePinnedOptions {
  /** The scheduler-routed transport. */
  api: EntityFactsApi;
  /** The connected org. */
  oktaOrigin: string | null | undefined;
  /** The org's working set. */
  workingSet: UnpinTarget;
  /** Whether Home is on screen with a connected Okta tab. */
  enabled: boolean;
}

const keyOf = (pin: Pick<WorkingSetRef, 'kind' | 'id'>) => `${pin.kind}:${pin.id}`;

/**
 * Drive the Pinned card.
 *
 * @param options - See {@link UseHomePinnedOptions}.
 */
export function useHomePinned({
  api,
  oktaOrigin,
  workingSet,
  enabled,
}: UseHomePinnedOptions): HomePinned {
  const { pinned } = workingSet;
  const [chosenFilter, setFilter] = useState<PinFilter>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const kinds = useMemo(() => [...new Set(pinned.map((pin) => pin.kind))], [pinned]);
  const filter: PinFilter =
    chosenFilter !== 'all' && !kinds.includes(chosenFilter) ? 'all' : chosenFilter;
  const shown = useMemo(
    () => (filter === 'all' ? pinned : pinned.filter((pin) => pin.kind === filter)),
    [pinned, filter],
  );

  const selected = shown.find((pin) => keyOf(pin) === selectedKey) ?? shown[0] ?? null;

  const detail = useEntityFacts(api, oktaOrigin, selected, enabled);
  const undoable = useUnpinUndo(workingSet);
  const unpin = useMemo(
    (): UnpinUndo => ({
      ...undoable,
      unpin: (ref) => {
        if (selected && keyOf(selected) === keyOf(ref)) {
          const at = shown.indexOf(selected);
          const neighbour = shown[at + 1] ?? shown[at - 1];
          setSelectedKey(neighbour ? keyOf(neighbour) : null);
        }
        undoable.unpin(ref);
      },
    }),
    [undoable, selected, shown],
  );

  const asks = useMemo(() => {
    if (!selected || selected.kind === 'rule') return [];
    const { kind, id, name } = selected;
    return conciergeCards({ kind, id, name }).flatMap((card) =>
      card.kind === 'ask' ? [card.ask] : [],
    );
  }, [selected]);

  return {
    total: pinned.length,
    kinds,
    filter,
    setFilter: (next) => {
      setFilter(next);
      setSelectedKey(null);
    },
    shown,
    selected,
    select: (pin) => setSelectedKey(keyOf(pin)),
    detail,
    readable: enabled,
    asks,
    unpin,
  };
}
