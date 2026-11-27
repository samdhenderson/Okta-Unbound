/**
 * @module sidepanel/components/selection/run/RunOutcome
 * @description What a settled run did, and what the reader can do next — the
 * one rendering of an outcome, whether its own dialog shows it or the activity
 * bar does after that dialog moved on.
 *
 * The summary states the counts; {@link OutcomeMisses} lists every item that was
 * not changed, grouped by its typed reason; the CSV holds one row per item. The
 * only retry is **Retry N not sent**, and only for items the reader's own stop
 * left unsent — never a write Okta may have applied, never one it will refuse
 * the same way again.
 */
import React from 'react';
import { Button } from '../../shared';
import OutcomeMisses from './OutcomeMisses';
import { downloadCSV, generateCSV, sanitizeFilename } from '../../../../shared/utils/csvUtils';
import { retryableMisses } from '../../../selection/verbs/misses';
import type { BasketVerb, VerbDetail, VerbOutcome } from '../../../selection/verbs/types';

/** Turn a run's detail table into a CSV and hand it to the browser. */
function download(detail: VerbDetail): void {
  const csv = generateCSV(
    [...detail.headers],
    detail.rows.map((row) => [...row]),
  );
  downloadCSV(csv, `${sanitizeFilename(detail.filenameStem)}.csv`);
}

/** Props for {@link RunOutcomeBody}. */
export interface RunOutcomeBodyProps {
  /** What the run reported. `null` when it threw. */
  outcome: VerbOutcome | null;
  /** A thrown client error, stated in place of the summary. */
  error: string | null;
}

/**
 * The outcome's body: summary, further lines, the grouped misses, and the CSV's
 * row count.
 *
 * @param props - See {@link RunOutcomeBodyProps}.
 */
export const RunOutcomeBody: React.FC<RunOutcomeBodyProps> = ({ outcome, error }) => {
  const detail = error ? undefined : outcome?.detail;
  return (
    <div className="space-y-(--sp-field)">
      <p className="text-sm text-neutral-700">{error ?? outcome?.summary}</p>
      {!error && outcome?.lines && outcome.lines.length > 0 && (
        <ul className="list-disc space-y-(--sp-inline) pl-(--sp-field) text-sm text-neutral-700">
          {outcome.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {!error && outcome?.misses && <OutcomeMisses misses={outcome.misses} />}
      {detail && (
        <p className="text-xs text-neutral-600">
          {detail.rows.length.toLocaleString()} {detail.rows.length === 1 ? 'row is' : 'rows are'}{' '}
          available as a CSV.
        </p>
      )}
    </div>
  );
};

/** Props for {@link RunOutcomeActions}. */
export interface RunOutcomeActionsProps {
  /** What the run reported. `null` when it threw. */
  outcome: VerbOutcome | null;
  /** A thrown client error. A run that threw offers no follow-up. */
  error: string | null;
  /**
   * Start a verb in the run's own dialog. Absent when that dialog has moved on —
   * the follow-ups and the retry are then withheld, because there is nowhere for
   * them to run.
   */
  onStart?: (verb: BasketVerb) => void;
  /** Close the outcome. */
  onClose: () => void;
}

/**
 * The outcome's control strip: the CSV, the declared follow-ups, **Retry N not
 * sent**, and Close — with one primary.
 *
 * @param props - See {@link RunOutcomeActionsProps}.
 */
export const RunOutcomeActions: React.FC<RunOutcomeActionsProps> = ({
  outcome,
  error,
  onStart,
  onClose,
}) => {
  const detail = error ? undefined : outcome?.detail;
  const followUps = (!error && onStart && outcome?.followUps) || [];
  const retryVerb = !error && onStart ? outcome?.retryNotSent : undefined;
  const notSent = retryVerb && outcome?.misses ? retryableMisses(outcome.misses).length : 0;
  const offersRetry = retryVerb !== undefined && notSent > 0;
  const leads = offersRetry || followUps.some((followUp) => followUp.tone === 'primary');

  return (
    <>
      {detail && (
        <Button variant="secondary" size="sm" icon="download" onClick={() => download(detail)}>
          Download CSV
        </Button>
      )}
      {followUps.map((followUp) => (
        <Button
          key={followUp.id}
          variant={offersRetry ? 'secondary' : followUp.tone}
          size="sm"
          icon={followUp.icon}
          onClick={followUp.run}
        >
          {followUp.label}
        </Button>
      ))}
      {offersRetry && retryVerb && onStart && (
        <Button variant="primary" size="sm" icon="refresh" onClick={() => onStart(retryVerb)}>
          {`Retry ${notSent.toLocaleString()} not sent`}
        </Button>
      )}
      {/* One primary per strip: a step the results are asking for outranks Close. */}
      <Button variant={leads ? 'secondary' : 'primary'} size="sm" onClick={onClose}>
        Close
      </Button>
    </>
  );
};
