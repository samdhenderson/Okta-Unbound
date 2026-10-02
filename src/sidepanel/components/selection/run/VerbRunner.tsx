/**
 * @module sidepanel/components/selection/run/VerbRunner
 * @description The one surface every basket verb runs through: measure,
 * confirm, run, report.
 *
 * A `Modal` rather than a pushed rung, because a run is a decision with a
 * consequence and the reader should come back to exactly the pane they left
 * (`docs/ux-guidelines.md`). The shared `Modal` carries `role="dialog"`,
 * `aria-modal`, the focus trap, focus restore and Escape-to-close, so none of
 * that is re-implemented here.
 *
 * ## The confirm quotes measurements, never projections
 *
 * For a `write` verb the body is the preflight's own `lines` — per-group facts
 * something actually counted — and its structured `sections`, above the exact
 * cost of the run those facts authorise. A verb with no preflight (a report, a converter) states the cost it
 * derived from the basket and nothing else, because that is all it knows.
 *
 * ## A verb that needs an answer asks for it as data
 *
 * `prepareFields` returns {@link VerbField}s and this renders them with the
 * shared controls — never a hand-rolled input, and never a form built into a
 * verb. The confirm is withheld until every required field is answered, so a
 * verb never has to re-validate its own inputs.
 *
 * ## Tone and reversal are the verb's to declare
 *
 * A `write` confirms in `danger` and says it cannot be undone from here, which
 * is true of the bulk membership writes. A write the results *can* reverse
 * declares `confirmTone: 'primary'` and its own `reversal` sentence, so the
 * confirm never dresses a reversible change as an irreversible one — and the
 * results offer that reversal as a declared follow-up, never a control with
 * nothing behind it.
 *
 * ## Closing mid-run does not cancel the run
 *
 * Escape during `measuring` or `running` closes the dialog; the operation keeps
 * going and stays visible in the `ActivityBar`, which is the panel's one
 * cancel control. The body says so rather than letting the reader infer that
 * dismissing a dialog undoes what it started.
 */
import React from 'react';
import { Button, LoadingSpinner, Modal } from '../../shared';
import ComposeField from './ComposeField';
import PreflightSections from './PreflightSections';
import RunSteps from './RunSteps';
import { costSentence } from '../../../selection/verbs/costSentence';
import { downloadCSV, generateCSV, sanitizeFilename } from '../../../../shared/utils/csvUtils';
import type { VerbRun } from './useVerbRun';
import type { VerbDetail } from '../../../selection/verbs/types';
import type { SelectionBasket } from '../../../selection/selectionStore';

/** Props for {@link VerbRunner}. */
export interface VerbRunnerProps {
  /** The machine driving the run. See {@link module:sidepanel/components/selection/run/useVerbRun}. */
  run: VerbRun;
  /**
   * The live basket, so a verb with no preflight can state the cost it derived
   * from the selection. A verb *with* a preflight quotes what that measured
   * instead, and this is unused.
   */
  basket: SelectionBasket;
}

/** Turn a run's detail table into a CSV and hand it to the browser. */
function download(detail: VerbDetail): void {
  const csv = generateCSV(
    [...detail.headers],
    detail.rows.map((row) => [...row]),
  );
  downloadCSV(csv, `${sanitizeFilename(detail.filenameStem)}.csv`);
}

/**
 * The run surface for whichever verb is in flight. Renders nothing while idle.
 *
 * @param props - See {@link VerbRunnerProps}.
 */
const VerbRunner: React.FC<VerbRunnerProps> = ({ run, basket }) => {
  const { verb, stage, preflight, progress, steps, outcome, error, confirm, close } = run;
  const { fields, values, setValue, isComposed, isRefreshing, submitFields } = run;
  if (!verb || stage === 'idle') return null;

  const isWorking = stage === 'preparing' || stage === 'measuring' || stage === 'running';
  const refusal = preflight?.refusal;
  const detail: VerbDetail | undefined = outcome?.detail;
  const cost = preflight?.cost ?? verb.cost(basket);
  const confirmTone = verb.confirmTone ?? (verb.path === 'write' ? 'danger' : 'primary');
  // Never "you can undo this" by default: the bulk membership writes are
  // declared un-undoable in `hooks/useUndoAction`, with reasons. A verb that
  // can be reversed says so itself.
  const reversal =
    verb.reversal ??
    (verb.path === 'write'
      ? 'This cannot be undone from here. Putting the members back is a new run with its own cost and confirmation.'
      : undefined);
  const followUps = (!error && outcome?.followUps) || [];
  const followUpLeads = followUps.some((followUp) => followUp.tone === 'primary');

  const title =
    stage === 'results'
      ? error
        ? 'The run stopped'
        : 'What happened'
      : stage === 'preparing'
        ? 'Loading the options'
        : stage === 'measuring'
          ? 'Measuring first'
          : stage === 'running'
            ? 'Running'
            : verb.title;

  return (
    // A spread needs room to be read; a two-control form does not. The size
    // follows what the verb asked to render rather than being fixed here.
    <Modal
      isOpen
      onClose={close}
      title={title}
      size={fields.some((field) => field.optionLayout === 'list') ? 'md' : 'sm'}
    >
      {stage === 'preparing' && (
        <div className="flex items-start gap-(--sp-field)">
          <LoadingSpinner size="sm" className="mt-0.5 shrink-0" />
          <p className="text-sm text-neutral-700">
            Reading what this org allows and what the selected users hold now, so every attribute
            offered is one you can write and one you can see the spread of.
          </p>
        </div>
      )}

      {stage === 'compose' && (
        <div className="space-y-(--sp-field)">
          {fields.map((field) => (
            <ComposeField
              key={field.id}
              field={field}
              value={values[field.id] ?? ''}
              onChange={(next) => setValue(field.id, next)}
            />
          ))}

          {/* One answer can decide what the next question is, and while that is
              being worked out the form below it is not yet the real form. It is
              said, rather than left to a control that silently changes under the
              reader. */}
          {isRefreshing && (
            <div className="flex items-center gap-(--sp-inline)">
              <LoadingSpinner size="sm" className="shrink-0" />
              <p className="text-xs text-neutral-600">Reading what that attribute accepts…</p>
            </div>
          )}
        </div>
      )}

      {stage === 'measuring' && (
        <div className="flex items-start gap-(--sp-field)">
          <LoadingSpinner size="sm" className="mt-0.5 shrink-0" />
          <div className="space-y-(--sp-inline)">
            <p className="text-sm text-neutral-700">
              Counting what this would change, so the confirmation can state it. Nothing has been
              changed yet.
            </p>
            {progress && <p className="text-xs text-neutral-600">{progress}</p>}
          </div>
        </div>
      )}

      {stage === 'confirm' && (
        <div className="space-y-(--sp-inline)">
          {preflight && preflight.lines.length > 0 && (
            <ul className="space-y-(--sp-inline) text-sm text-neutral-700">
              {preflight.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}

          {preflight?.sections && <PreflightSections sections={preflight.sections} />}

          {preflight && preflight.items === 0 && !refusal && (
            <p className="text-sm text-neutral-700">
              Nothing in this selection needs it. Running it would change nothing.
            </p>
          )}

          {/* A run refused before anything was measured has no cost to quote:
              it is not a run that would be expensive, it is one that is not
              happening. A refusal that *did* measure — the write and capture
              caps — still states what it priced. */}
          {!(refusal && preflight?.items === 0 && cost.requests === 0 && cost.writes === 0) && (
            <p className="text-sm text-neutral-700">{costSentence(cost)}</p>
          )}

          {reversal && !refusal && (
            <p
              className={`text-xs ${confirmTone === 'danger' ? 'text-danger-text' : 'text-neutral-600'}`}
            >
              {reversal}
            </p>
          )}

          {refusal && <p className="text-sm text-danger-text">{refusal.message}</p>}
        </div>
      )}

      {stage === 'running' && steps.length > 0 && (
        <div className="space-y-(--sp-field)">
          <RunSteps steps={steps} />
          {progress && <p className="text-xs text-neutral-600">{progress}</p>}
          <p className="text-xs text-neutral-600">
            Closing this does not stop the run. It stays visible in the activity bar, which is where
            it can be cancelled.
          </p>
        </div>
      )}

      {stage === 'running' && steps.length === 0 && (
        <div className="flex items-start gap-(--sp-field)">
          <LoadingSpinner size="sm" className="mt-0.5 shrink-0" />
          <div className="space-y-(--sp-inline)">
            <p className="text-sm text-neutral-700">
              Closing this does not stop the run. It stays visible in the activity bar, which is
              where it can be cancelled.
            </p>
            {progress && <p className="text-xs text-neutral-600">{progress}</p>}
          </div>
        </div>
      )}

      {stage === 'results' && (
        <div className="space-y-(--sp-inline)">
          <p className="text-sm text-neutral-700">{error ?? outcome?.summary}</p>
          {!error && outcome?.lines && outcome.lines.length > 0 && (
            <ul className="list-disc space-y-(--sp-inline) pl-(--sp-field) text-sm text-neutral-700">
              {outcome.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          {detail && (
            <p className="text-xs text-neutral-600">
              {detail.rows.length.toLocaleString()} rows are available as a CSV.
            </p>
          )}
        </div>
      )}

      <div className="mt-(--sp-rung) flex flex-wrap justify-end gap-(--sp-field)">
        {stage === 'compose' && (
          <>
            <Button variant="secondary" size="sm" onClick={close}>
              Cancel
            </Button>
            {/* Withheld rather than disabled: until the answers are there, there
                is no run to offer (`docs/claims.md`). */}
            {isComposed && (
              <Button variant="primary" size="sm" onClick={submitFields}>
                Continue
              </Button>
            )}
          </>
        )}

        {stage === 'confirm' && (
          <>
            <Button variant="secondary" size="sm" onClick={close}>
              Cancel
            </Button>
            {/* A verb that cannot proceed offers no control to proceed with — it
                is omitted, never shipped disabled (`docs/claims.md`). */}
            {!refusal && (preflight?.items ?? 1) > 0 && (
              <Button variant={confirmTone} size="sm" onClick={confirm}>
                {verb.label}
              </Button>
            )}
          </>
        )}

        {isWorking && (
          <Button variant="secondary" size="sm" onClick={close}>
            Close
          </Button>
        )}

        {stage === 'results' && (
          <>
            {detail && (
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                onClick={() => download(detail)}
              >
                Download CSV
              </Button>
            )}
            {followUps.map((followUp) => (
              <Button
                key={followUp.id}
                variant={followUp.tone}
                size="sm"
                icon={followUp.icon}
                onClick={followUp.run}
              >
                {followUp.label}
              </Button>
            ))}
            {/* One primary per strip: a follow-up the results are asking for
                outranks Close. */}
            <Button variant={followUpLeads ? 'secondary' : 'primary'} size="sm" onClick={close}>
              Close
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
};

export default VerbRunner;
