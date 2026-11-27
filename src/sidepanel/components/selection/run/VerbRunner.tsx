/**
 * @module sidepanel/components/selection/run/VerbRunner
 * @description The one surface every write runs through: measure, confirm,
 * run, outcome.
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
 * cost of the run those facts authorise. A verb with no preflight (a report, a
 * converter) states the cost it derived from the basket and nothing else.
 *
 * ## A failed measurement blocks the write
 *
 * When the preflight (or the inputs before it) cannot be read, the confirm is
 * withheld, the error is stated, and **Retry** asks for the read again. The
 * write is never one click away from an unmeasured confirm.
 *
 * ## Tone and reversal follow from the type
 *
 * A `write` verb declares what its write does and which History entry it
 * records (`write`). The confirm control's tone and the one reversibility
 * sentence follow from that pair (`selection/verbs/writeConfirm`), from the same
 * table History reads. No verb chooses its own colour or writes its own "cannot
 * be undone".
 *
 * ## Running: minimise, never discard
 *
 * The running dialog offers **Run in background**, and Escape, the overlay and
 * × do the same: the run goes on, and the activity bar carries it with **Open**.
 * **Stop run** asks the bar's one stop question, and is withheld when no bar is
 * mounted to ask it. The outcome waits in the bar until it is opened or
 * dismissed.
 */
import React from 'react';
import { Button, LoadingSpinner, Modal } from '../../shared';
import ComposeField from './ComposeField';
import PreflightSections from './PreflightSections';
import RunSteps from './RunSteps';
import { RunOutcomeActions, RunOutcomeBody } from './RunOutcome';
import { requestStop, useCanRequestStop } from './runDock';
import { costSentence } from '../../../selection/verbs/costSentence';
import { verbConfirmTone, verbReversal } from '../../../selection/verbs/writeConfirm';
import type { VerbRun } from './useVerbRun';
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

/** The dialog title for each stage. */
function titleOf(run: VerbRun): string {
  const { stage, error, failedAt, verb } = run;
  if (stage === 'results') {
    if (failedAt === 'measuring' || failedAt === 'preparing') return 'Could not measure';
    return error ? 'The run stopped' : 'What happened';
  }
  if (stage === 'preparing') return 'Loading the options';
  if (stage === 'measuring') return 'Measuring first';
  if (stage === 'running') {
    return verb ? `${run.preflight?.confirm?.label ?? verb.label}: running` : 'Running';
  }
  return run.preflight?.confirm?.title ?? verb?.title ?? '';
}

/**
 * The run surface for whichever verb is in flight. Renders nothing while idle,
 * and a closed dialog while minimised.
 *
 * @param props - See {@link VerbRunnerProps}.
 */
const VerbRunner: React.FC<VerbRunnerProps> = ({ run, basket }) => {
  const canStop = useCanRequestStop();
  const { verb, stage, preflight, progress, steps, outcome, error, failedAt } = run;
  const { confirm, close, retry, minimise, start } = run;
  const { fields, values, setValue, isComposed, isRefreshing, submitFields } = run;
  if (!verb || stage === 'idle') return null;

  const isReading = stage === 'preparing' || stage === 'measuring';
  const readFailed = stage === 'results' && (failedAt === 'preparing' || failedAt === 'measuring');
  const refusal = preflight?.refusal;
  const cost = preflight?.cost ?? verb.cost(basket);
  const confirmTone = verbConfirmTone(verb);
  // Withheld rather than guessed for a write that declares nothing.
  const reversal = verbReversal(verb);

  return (
    // A spread needs room to be read; a two-control form does not. The size
    // follows what the verb asked to render rather than being fixed here.
    <Modal
      isOpen={!run.minimised}
      onClose={close}
      title={titleOf(run)}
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
              being worked out the form below it is not yet the real form. */}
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
              happening. */}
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

      {stage === 'running' && (
        <div className="space-y-(--sp-field)">
          {steps.length > 0 ? (
            <RunSteps steps={steps} />
          ) : (
            <div className="flex items-start gap-(--sp-field)">
              <LoadingSpinner size="sm" className="mt-0.5 shrink-0" />
              <p className="text-sm text-neutral-700">{progress || 'Sending to Okta…'}</p>
            </div>
          )}
          {steps.length > 0 && progress && <p className="text-xs text-neutral-600">{progress}</p>}
          <p className="text-xs text-neutral-600">
            Run in background keeps it going. The outcome waits in the activity bar until you open
            it.
          </p>
        </div>
      )}

      {readFailed && (
        <div className="space-y-(--sp-inline)">
          <p className="text-sm text-danger-text">{error}</p>
          <p className="text-sm text-neutral-700">
            Nothing has been changed. The write is withheld until what it would change can be
            measured.
          </p>
        </div>
      )}

      {stage === 'results' && !readFailed && <RunOutcomeBody outcome={outcome} error={error} />}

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
                {preflight?.confirm?.label ?? verb.label}
              </Button>
            )}
          </>
        )}

        {/* Nothing has been sent while reading: closing simply stops waiting. */}
        {isReading && (
          <Button variant="secondary" size="sm" onClick={close}>
            Cancel
          </Button>
        )}

        {stage === 'running' && (
          <>
            {canStop && (
              <Button variant="secondary" size="sm" onClick={requestStop}>
                Stop run
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={minimise}>
              Run in background
            </Button>
          </>
        )}

        {readFailed && (
          <>
            <Button variant="secondary" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" icon="refresh" onClick={retry}>
              Retry
            </Button>
          </>
        )}

        {stage === 'results' && !readFailed && (
          <RunOutcomeActions outcome={outcome} error={error} onStart={start} onClose={close} />
        )}
      </div>
    </Modal>
  );
};

export default VerbRunner;
