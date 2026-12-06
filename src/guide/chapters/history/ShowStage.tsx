/**
 * @module guide/chapters/history/ShowStage
 * @description The History chapter's show stage: the entries, the undo confirmation and the counted run.
 * @see docs/guide.md
 */
import React from 'react';
import Assemble from '../../show/Assemble';
import AuditLogUndoModal from '../../../sidepanel/components/AuditLogUndoModal';
import ActivityBarView from '../../../sidepanel/components/ActivityBarView';
import { Button } from '../../../sidepanel/components/shared';
import { useCountUp } from '../../../sidepanel/hooks/useCountUp';
import { entries, profileWrite } from './entries';
import HistoryRow from './HistoryRow';
import { RUN_SEEN_AT, RUN_TOTAL, runAt } from './run';

const noop = () => {};

/**
 * The band the panel puts above the list: how many entries are held, and the
 * one control that empties them. Same box as `AuditLogViewer` builds, down to
 * the neutral fill, so the stage shows the top of the tab rather than a
 * cropped list.
 */
const CountBand: React.FC = () => (
  <div className="flex items-center justify-between gap-3 rounded-md border border-neutral-200 bg-neutral-50 p-(--sp-card)">
    <span className="text-sm font-medium text-neutral-700">{entries.length} actions logged</span>
    <Button variant="secondary" size="sm" onClick={noop}>
      Clear History
    </Button>
  </div>
);

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/** The change rows inside the confirmation, so they land one at a time. */
const CONFIRM_PIECES = '[role="dialog"] li';

/**
 * The activity bar at the foot of the stage, counting the run home. It is
 * mounted with the run a third through and the count switched off, so the
 * first frame is already 42 of 120; the next beat turns the count on with the
 * whole run as the target, and every figure the bar shows follows the one
 * number through `runAt`. The box carries `contain-paint`, so the bar's
 * `position: fixed` lands at the foot of the box, which sits at the foot of
 * the frame.
 */
const CountedRun: React.FC<{ home: boolean }> = ({ home }) => {
  const done = useCountUp(home ? RUN_TOTAL : RUN_SEEN_AT, { enabled: home }).value;
  return (
    <div className="contain-paint absolute inset-x-0 bottom-0 h-48 animate-rise-in [animation-fill-mode:backwards]">
      <ActivityBarView view={runAt(done)} onCancel={noop} onCancelOperation={noop} />
    </div>
  );
};

/**
 * The stage for every beat. The three entries land on beat 0; beat 1 opens
 * the profile write on its previous values; beat 2 raises Undo's confirmation
 * over it; beat 3 closes both and the bar arrives at the foot with the run a
 * third through; beat 4 counts it to the last item, which is the still.
 */
const ShowStage: React.FC<{ beat: number }> = ({ beat }) => {
  const opened = beat === 1 || beat === 2;
  return (
    // `--sp-rung` between rows, the gap the panel's own list uses.
    <div className="flex flex-col gap-(--sp-rung)">
      <CountBand />
      <Assemble className="flex flex-col gap-(--sp-rung)">
        {entries.map((action) => (
          <HistoryRow
            key={action.id}
            action={action}
            isExpanded={opened && action.id === profileWrite.id}
            onToggle={noop}
            onUndo={noop}
          />
        ))}
      </Assemble>
      {/* Mounted throughout, so the confirmation gets its exit when beat 3
          closes it rather than vanishing with its wrapper. */}
      <Assemble selector={CONFIRM_PIECES}>
        <AuditLogUndoModal
          action={beat === 2 ? profileWrite : null}
          onClose={noop}
          onConfirm={noop}
          isUndoing={false}
        />
      </Assemble>
      {beat >= 3 ? <CountedRun home={beat >= 4} /> : null}
    </div>
  );
};

export default ShowStage;
