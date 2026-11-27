/**
 * @module sidepanel/components/ActivityBar
 * @description Container for the unified activity bar.
 *
 * Wires {@link useActivityBar} (scheduler state + operation progress and the
 * single stop path) to the pure {@link ActivityBarView}, and owns three pieces
 * of state the view does not:
 *
 * - **collapse** — condensed by default at every width; the toggle is
 *   unconditional, so there is no width at which the panel refuses to give the
 *   space back.
 * - **the stop question** — {@link StopRunModal}, a shared `Modal` with **Keep
 *   running** and **Stop run**. Installed as the run dock's stop handler, so a
 *   run dialog's **Stop run** puts the same question rather than a second one.
 * - **the run dock** — writes that are out of their dialogs
 *   ({@link module:sidepanel/components/selection/run/runDock}). **Open** brings
 *   a run's own dialog back; for a run whose dialog moved on, the bar shows the
 *   outcome itself ({@link RunOutcomeModal}).
 */
import React, { useEffect, useState } from 'react';
import ActivityBarView from './ActivityBarView';
import StopRunModal from './activity/StopRunModal';
import RunOutcomeModal from './selection/run/RunOutcomeModal';
import { useActivityBar } from '../hooks/useActivityBar';
import {
  dismissDockedRun,
  setStopHandler,
  undockRun,
  useDockedRuns,
} from './selection/run/runDock';

/**
 * Renders the fixed bottom activity bar, its stop question, and the outcome of a
 * docked run opened from it.
 */
const ActivityBar: React.FC = () => {
  const { view, cancel, cancelOperation } = useActivityBar();
  const [confirmingStop, setConfirmingStop] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const runs = useDockedRuns();

  // The one stop question, for the bar's own Stop and every run dialog's.
  useEffect(() => {
    setStopHandler(() => setConfirmingStop(true));
    return () => setStopHandler(null);
  }, []);

  // Only the runs out of sight: one whose dialog is open speaks for itself.
  const docked = runs.filter((run) => !run.visible);
  const viewing = runs.find((run) => run.id === viewingId) ?? null;

  const open = (id: string) => {
    const run = runs.find((entry) => entry.id === id);
    if (!run) return;
    if (run.reopen) run.reopen();
    else setViewingId(id);
  };

  const closeViewing = () => {
    if (viewingId !== null) undockRun(viewingId);
    setViewingId(null);
  };

  return (
    <>
      <ActivityBarView
        view={view}
        onCancel={() => setConfirmingStop(true)}
        // No question: unlike Stop, this stops exactly the operation its label
        // names, costs nothing but a re-run, and takes nothing else with it.
        onCancelOperation={cancelOperation}
        collapsed={!expanded}
        onToggleCollapse={() => setExpanded((prev) => !prev)}
        docked={docked}
        onOpenRun={open}
        onDismissRun={dismissDockedRun}
      />
      <StopRunModal
        isOpen={confirmingStop}
        many={view.operations.length > 1}
        answered={view.operationActive ? view.current : undefined}
        total={view.operationActive ? view.total : undefined}
        queued={view.queueLength}
        onKeep={() => setConfirmingStop(false)}
        onStop={() => {
          setConfirmingStop(false);
          cancel();
        }}
      />
      <RunOutcomeModal run={viewing} onClose={closeViewing} />
    </>
  );
};

export default ActivityBar;
