/**
 * @module sidepanel/export/exportBlock
 * @description Why Preview and Download are off — one typed reason, never a string.
 *
 * The Export tab used to fold five causes into one `canExport` boolean, so a
 * disabled button could not say why. {@link exportBlockOf} returns the single
 * reason that applies first, as a code the footer maps to copy; no gate reads the
 * copy, so the words can be rewritten without moving a gate.
 */
import type { ConditionIssue } from './filter/compile';

/**
 * The one reason Preview and Download are off.
 *
 * - `no-tab` — no Okta tab is connected.
 * - `no-context` — a search-to-select export has no group or app chosen.
 * - `filter-incomplete` — a builder row cannot compile; `label` and `issue` name it.
 * - `filter-rejected` — Okta answered the filter with a 400.
 * - `filter-checking` — the filter has changed and Okta has not answered it yet.
 * - `no-columns` — every column is off.
 * - `snapshot-reading` — a report's snapshot collections have not been read yet.
 * - `snapshot-unavailable` — a report's collections cannot support an answer: there is
 *   no export (the tab omits the footer and states the missing read instead).
 */
export type ExportBlock =
  | { code: 'no-tab' }
  | { code: 'no-context' }
  | { code: 'filter-incomplete'; label: string; issue: ConditionIssue }
  | { code: 'filter-rejected' }
  | { code: 'filter-checking' }
  | { code: 'no-columns' }
  | { code: 'snapshot-reading' }
  | { code: 'snapshot-unavailable' };

/** Everything {@link exportBlockOf} decides from. */
export interface ExportBlockInput {
  /** Whether an Okta tab is connected. */
  hasConnectedTab: boolean;
  /** Whether the export's scope is chosen (always true outside search-to-select). */
  contextReady: boolean;
  /** The first builder row that cannot compile, if any. */
  firstIssue: { label: string; issue: ConditionIssue } | null;
  /** Whether Okta rejected the current filter. */
  filterRejected: boolean;
  /** Whether a filter probe is pending for the current filter. */
  filterChecking: boolean;
  /** How many columns are on. */
  enabledColumnCount: number;
  /**
   * For a snapshot report: `ready` when its answer is publishable, `reading` while
   * its collections load, `unavailable` when they cannot support an answer.
   * `ready` for every other export.
   */
  snapshot: 'ready' | 'reading' | 'unavailable';
}

/**
 * The first reason Preview and Download are off, or `null` when they are on.
 *
 * The order is the order an admin fixes things in: connect, scope, finish the
 * filter, fix what Okta rejected, wait for Okta, then columns, then the snapshot.
 *
 * @param input - See {@link ExportBlockInput}.
 */
export function exportBlockOf(input: ExportBlockInput): ExportBlock | null {
  if (!input.hasConnectedTab) return { code: 'no-tab' };
  if (!input.contextReady) return { code: 'no-context' };
  if (input.firstIssue) return { code: 'filter-incomplete', ...input.firstIssue };
  if (input.filterRejected) return { code: 'filter-rejected' };
  if (input.filterChecking) return { code: 'filter-checking' };
  if (input.enabledColumnCount === 0) return { code: 'no-columns' };
  if (input.snapshot === 'reading') return { code: 'snapshot-reading' };
  if (input.snapshot === 'unavailable') return { code: 'snapshot-unavailable' };
  return null;
}
