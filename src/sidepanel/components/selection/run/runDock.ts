/**
 * @module sidepanel/components/selection/run/runDock
 * @description Where a confirmed write lives once its dialog is out of the way: the
 * panel-wide list of runs the activity bar offers to **Open**.
 *
 * @remarks
 * - The reader may send a run to the background, start another write from the same
 *   surface, or leave the rung, and none of those may lose what the run did. So every
 *   confirmed run registers a {@link DockedRun} here when it starts, keeps its progress
 *   line current, and records its outcome when it settles, whether or not anything is
 *   showing it.
 * - A run is dropped only once its outcome has been seen: closed from its own dialog, or
 *   dismissed from the bar. One that settles in the background stays until then.
 * - The bar owns the stop question (`ActivityBar`'s *Stop this run?* modal). A run dialog
 *   offers **Stop run** by asking the bar to put that question, through {@link requestStop},
 *   so there is one stop path and one wording. With no bar mounted (a story, a component
 *   test) there is no handler, and the dialog withholds the control rather than shipping
 *   one that does nothing.
 * - It is a module store because the bar is a sibling of every tab and the runs start deep
 *   inside them. A provider inside `App`'s tree could not be read by the bar's own
 *   container, and `docs/state-management.md` holds the panel to four contexts.
 * - Nothing here is persisted: the outcome is in memory, and ids and counts only ever leave
 *   it through the verb's own History entry.
 *
 * @see docs/state-management.md
 */
import { useSyncExternalStore } from 'react';
import type { VerbOutcome } from '../../../selection/verbs/types';

/** One confirmed run, as the bar sees it. */
export interface DockedRun {
  /** Stable key for this run. */
  id: string;
  /** The verb's short label, such as *Remove from groups*. */
  label: string;
  /** Whether Okta is still being asked, or the run has an outcome. */
  state: 'running' | 'settled';
  /** The latest progress line while running. Identifiers and counts only. */
  progress: string;
  /** What the run reported, once settled. `null` while running or when it threw. */
  outcome: VerbOutcome | null;
  /**
   * Whether the run threw rather than reporting an outcome. A flag, not the
   * thrown text: a client error can quote an Okta body, and nothing here may
   * carry one to the screen.
   */
  threw: boolean;
  /** Whether the dialog that started it is on screen showing it right now. */
  visible: boolean;
  /**
   * Bring the run's own dialog back. Absent once that dialog has moved on to
   * another verb or unmounted. The bar then shows the outcome itself.
   */
  reopen?: () => void;
  /** Called when the run is dismissed from the bar, so its dialog can reset too. */
  onDismiss?: () => void;
}

let runs: readonly DockedRun[] = [];
let stopHandler: (() => void) | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Every docked run, oldest first. Stable between changes, as `useSyncExternalStore` needs. */
export function dockedRuns(): readonly DockedRun[] {
  return runs;
}

/** Register a run that has just been confirmed. */
export function dockRun(run: DockedRun): void {
  runs = [...runs.filter((existing) => existing.id !== run.id), run];
  emit();
}

/**
 * Patch one run. A no-op for an id that is no longer docked, so a late settle
 * of a dismissed run cannot resurrect it.
 */
export function updateDockedRun(id: string, patch: Partial<Omit<DockedRun, 'id'>>): void {
  if (!runs.some((run) => run.id === id)) return;
  runs = runs.map((run) => (run.id === id ? { ...run, ...patch } : run));
  emit();
}

/** Drop one run: its outcome has been seen. */
export function undockRun(id: string): void {
  if (!runs.some((run) => run.id === id)) return;
  runs = runs.filter((run) => run.id !== id);
  emit();
}

/** Dismiss a settled run from the bar: drop it and let its dialog reset. */
export function dismissDockedRun(id: string): void {
  const run = runs.find((entry) => entry.id === id);
  undockRun(id);
  run?.onDismiss?.();
}

/**
 * Install the bar's stop question. One handler at a time; `null` uninstalls.
 *
 * @param handler - Opens the bar's *Stop this run?* modal.
 */
export function setStopHandler(handler: (() => void) | null): void {
  stopHandler = handler;
  emit();
}

/** Ask the bar to put its stop question. A no-op with no bar mounted. */
export function requestStop(): void {
  stopHandler?.();
}

/** Whether a stop question can be put at all: `false` with no bar mounted. */
function canStopSnapshot(): boolean {
  return stopHandler !== null;
}

/** The docked runs, live. */
export function useDockedRuns(): readonly DockedRun[] {
  return useSyncExternalStore(subscribe, dockedRuns, dockedRuns);
}

/** Whether a run dialog may offer **Stop run**: only when the bar can ask the question. */
export function useCanRequestStop(): boolean {
  return useSyncExternalStore(subscribe, canStopSnapshot, canStopSnapshot);
}

/** Empty the store. For tests and stories only. */
export function resetRunDock(): void {
  runs = [];
  stopHandler = null;
  emit();
}
