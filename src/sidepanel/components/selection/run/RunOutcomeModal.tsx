/**
 * @module sidepanel/components/selection/run/RunOutcomeModal
 * @description A settled run's outcome, opened from the activity bar after the dialog that
 * started it has moved on: another verb started over it, or its rung unmounted.
 *
 * @remarks
 * - Shows the same `RunOutcomeBody` and CSV that the run's own dialog shows.
 * - Follow-ups and **Retry N not sent** are withheld, because the surface they would run in
 *   is gone. The outcome, every miss and the file are still shown.
 *
 * @see docs/selection-verbs.md
 */
import React from 'react';
import { Modal } from '../../shared';
import { RunOutcomeActions, RunOutcomeBody } from './RunOutcome';
import type { DockedRun } from './runDock';
import { RUN_FAILURE_COPY } from './useVerbRun';

/** Props for {@link RunOutcomeModal}. */
export interface RunOutcomeModalProps {
  /** The run to show, or `null` for a closed dialog. */
  run: DockedRun | null;
  /** Close it: the outcome has been read. */
  onClose: () => void;
}

/** The outcome of a run whose own dialog is gone. */
const RunOutcomeModal: React.FC<RunOutcomeModalProps> = ({ run, onClose }) => {
  const runError = run?.threw ? RUN_FAILURE_COPY.running : null;
  return (
    <Modal
      isOpen={run !== null}
      onClose={onClose}
      title={run ? `${run.label}: what happened` : ''}
      size="sm"
    >
      {run && (
        <>
          <RunOutcomeBody outcome={run.outcome} error={runError} />
          <div className="mt-(--sp-rung) flex flex-wrap justify-end gap-(--sp-field)">
            <RunOutcomeActions outcome={run.outcome} error={runError} onClose={onClose} />
          </div>
        </>
      )}
    </Modal>
  );
};

export default RunOutcomeModal;
