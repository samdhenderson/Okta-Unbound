/**
 * @module sidepanel/hooks/useSlotSearch
 * @description The type-ahead behind a Home task chooser (`KindChooser`): one
 * debounced search of one entity kind.
 *
 * @remarks
 * - Reuses the jump bar's threshold and debounce, so typing in a chooser spends what typing
 *   in the jump bar does.
 * - A search that resolves after the query moved on is dropped rather than shown under the
 *   newer query.
 */
import { useEffect, useState } from 'react';
import { useDebouncedValue } from './useDebouncedValue';
import { JUMP_SEARCH_DEBOUNCE_MS, JUMP_SEARCH_MIN_CHARS, type JumpResult } from './useJumpResolver';

/** Where a slot search has got to. */
export type SlotSearch =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'done'; query: string; results: JumpResult[] }
  | { status: 'failed'; query: string };

/**
 * Search one kind as the reader types.
 *
 * @param searcher - The kind's name search, or `undefined` when this build has none.
 * @param query - The text typed so far.
 * @param enabled - Whether the picker is on screen.
 */
export function useSlotSearch(
  searcher: ((query: string) => Promise<JumpResult[]>) | undefined,
  query: string,
  enabled: boolean,
): SlotSearch {
  const settled = useDebouncedValue(query.trim(), JUMP_SEARCH_DEBOUNCE_MS);
  // The last settled outcome, tagged with the query it answers.
  const [outcome, setOutcome] = useState<Extract<SlotSearch, { query: string }> | null>(null);

  const typed = query.trim();
  const live = enabled && searcher !== undefined && settled.length >= JUMP_SEARCH_MIN_CHARS;

  useEffect(() => {
    if (!live || !searcher) return;
    let cancelled = false;
    searcher(settled).then(
      (results) => {
        if (!cancelled) setOutcome({ status: 'done', query: settled, results });
      },
      () => {
        if (!cancelled) setOutcome({ status: 'failed', query: settled });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [live, searcher, settled]);

  // Below the threshold, or mid-debounce on a new query, nothing stale is shown.
  if (!live || typed.length < JUMP_SEARCH_MIN_CHARS) return { status: 'idle' };
  // Mid-debounce, or settled but not yet answered: the outcome on hand is an older query's.
  if (typed !== settled || outcome?.query !== settled) return { status: 'searching' };
  return outcome;
}
