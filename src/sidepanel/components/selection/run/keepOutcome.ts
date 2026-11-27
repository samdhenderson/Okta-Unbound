/**
 * @module sidepanel/components/selection/run/keepOutcome
 * @description The seam between the run dock and History: a finished run's
 * outcome, reduced to ids and typed reason codes, kept with the History run its
 * entries were recorded under.
 *
 * What is kept is deliberately less than what the dialog showed. The dialog
 * names people and groups from the run's own reads; History keeps only their
 * ids and the reason code, bounded to `MAX_KEPT_MISSES`, so nothing reaches
 * plaintext storage that a History entry did not already hold — no name, no
 * email, no Okta text, no body. The History row renders names from the entries
 * it already stores, and ids where it has none.
 *
 * Nothing is kept for a run that recorded no History entry: with no row to
 * reopen it from, a kept outcome would be unreachable storage.
 */
import { attachRunOutcome } from '../../../../shared/undoManager';
import { MAX_KEPT_MISSES, type KeptOutcome } from '../../../../shared/undoTypes';
import { createLogger } from '../../../../shared/utils/logger';
import type { VerbOutcome } from '../../../selection/verbs/types';

const log = createLogger('VerbRun');

/**
 * The outcome as History keeps it, or `null` when there is nothing to keep — no
 * History run, no tally, or a status that is not the end of a run that tried.
 *
 * @param outcome - What the run reported.
 */
export function keptOutcomeOf(outcome: VerbOutcome): KeptOutcome | null {
  if (!outcome.runId || !outcome.tally) return null;
  const { status } = outcome;
  if (status !== 'done' && status !== 'partly-done' && status !== 'failed') return null;
  const misses = outcome.misses ?? [];
  return {
    status,
    total: outcome.tally.total,
    done: outcome.tally.done,
    misses: misses.slice(0, MAX_KEPT_MISSES).map((miss) => ({
      subject: miss.subject.id,
      ...(miss.target ? { target: miss.target.id } : {}),
      reason: miss.reason,
    })),
    notKept: Math.max(misses.length - MAX_KEPT_MISSES, 0),
  };
}

/**
 * Keep a settled run's outcome with its History run. Never throws: a run that
 * finished is finished whether or not History took the record.
 *
 * @param outcome - What the run reported.
 */
export async function keepOutcome(outcome: VerbOutcome): Promise<void> {
  const kept = keptOutcomeOf(outcome);
  if (!kept || !outcome.runId) return;
  try {
    await attachRunOutcome(outcome.runId, kept);
  } catch {
    // A chrome.storage write; codes only. The outcome is still in the dialog.
    log.error('Keeping a run outcome in History failed');
  }
}
