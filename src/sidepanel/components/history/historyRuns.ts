/**
 * @module sidepanel/components/history/historyRuns
 * @description The History tab's pure view model: entries grouped into runs, and the search and
 * filter that narrow them.
 *
 * @remarks
 * - A run is one verb pressed once. Entries sharing a `runId` are one run. An entry without
 *   one (every entry written before runs existed, and every single write) is a run of its own
 *   (`runKeyOf` in `shared/undoManager`).
 * - The filters read the entry's status and its undoability verdict, never a row's copy.
 *
 * @see docs/claims.md
 */

import type { UndoAction } from '../../../shared/undoTypes';
import { runKeyOf } from '../../../shared/undoManager';
import type { UseUndoActionReturn } from '../../hooks/useUndoAction';

/** One row of the History list: a run and the entries it wrote, newest first. */
export interface HistoryRun {
  /** The run's key: its `runId`, or its one entry's id. */
  readonly key: string;
  /** The run's entries, newest first. Never empty. */
  readonly actions: readonly UndoAction[];
}

/** Which entries the filter row keeps. */
export type HistoryFilter = 'all' | 'undoable' | 'failed';

/**
 * Group a newest-first history into runs, each placed where its newest entry was.
 *
 * @param actions - Entries, newest first.
 * @returns Runs, newest first.
 */
export function groupRuns(actions: readonly UndoAction[]): HistoryRun[] {
  const byKey = new Map<string, UndoAction[]>();
  for (const action of actions) {
    const key = runKeyOf(action);
    const run = byKey.get(key);
    if (run) run.push(action);
    else byKey.set(key, [action]);
  }
  return [...byKey.entries()].map(([key, runActions]) => ({ key, actions: runActions }));
}

/**
 * Every name and id an entry stores, lower-cased: what the search field matches.
 * Reads the stored strings only — description, and each string in the metadata,
 * one level into arrays and objects (group, rule and user names and ids, emails).
 */
function searchableText(action: UndoAction): string {
  const parts: string[] = [action.description];
  const visit = (value: unknown, depth: number): void => {
    if (typeof value === 'string') parts.push(value);
    else if (depth > 0 && Array.isArray(value)) value.forEach((item) => visit(item, depth - 1));
    else if (depth > 0 && typeof value === 'object' && value !== null) {
      Object.values(value).forEach((item) => visit(item, depth - 1));
    }
  };
  visit(action.metadata, 3);
  return parts.join('\n').toLowerCase();
}

/** Does one entry pass the filter axis? Status and verdict only. */
function passesFilter(
  action: UndoAction,
  filter: HistoryFilter,
  undoability: UseUndoActionReturn['undoability'],
): boolean {
  if (filter === 'undoable') return undoability(action).undoable;
  if (filter === 'failed') return action.status === 'failed';
  return true;
}

/**
 * Narrow runs to the entries matching the search text and the filter. A run keeps
 * only its matching entries, and a run left with none is dropped.
 *
 * @param runs - From {@link groupRuns}.
 * @param query - The search field's text; blank matches everything.
 * @param filter - The filter axis.
 * @param undoability - `useUndoAction`'s verdict, for the `undoable` axis.
 */
export function filterRuns(
  runs: readonly HistoryRun[],
  query: string,
  filter: HistoryFilter,
  undoability: UseUndoActionReturn['undoability'],
): HistoryRun[] {
  const needle = query.trim().toLowerCase();
  if (needle === '' && filter === 'all') return [...runs];
  return runs.flatMap((run) => {
    const kept = run.actions.filter(
      (action) =>
        passesFilter(action, filter, undoability) &&
        (needle === '' || searchableText(action).includes(needle)),
    );
    return kept.length === 0 ? [] : [{ key: run.key, actions: kept }];
  });
}
