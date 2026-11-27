/**
 * @module sidepanel/components/activity/RunDockList
 * @description The activity bar's line per write that is out of its dialog —
 * running in the background, or settled and waiting to be read.
 *
 * Running: the verb's name, its progress line, and **Open**. Settled: the name,
 * how it ended (from the outcome's status **code**, never its sentence), and
 * **Open** plus a dismiss control. A settled run stays here until it is opened
 * or dismissed — an outcome that fades on a timer is a lost outcome.
 *
 * At the 360px floor the name truncates first; the controls never wrap away.
 */
import React from 'react';
import { Button, IconButton } from '../shared';
import Icon from '../shared/Icon';
import type { DockedRun } from '../selection/run/runDock';
import type { VerbStatus } from '../../selection/verbs/types';

/** How a settled run ended, in a word or two. Keyed on the status code. */
const SETTLED: Record<VerbStatus, string> = {
  done: 'done',
  'partly-done': 'partly done',
  failed: 'none done',
  refused: 'refused',
  'nothing-to-do': 'nothing to do',
};

/** Props for {@link RunDockList}. */
export interface RunDockListProps {
  /** The runs out of their dialogs, oldest first. Renders nothing when empty. */
  runs: readonly DockedRun[];
  /** Bring one back: its own dialog, or the bar's outcome view. */
  onOpen: (id: string) => void;
  /** Drop a settled run without opening it. */
  onDismiss: (id: string) => void;
}

/** What follows the name: progress while running, the ending once settled. */
function stateLine(run: DockedRun): string {
  if (run.state === 'running') return run.progress || 'running';
  if (run.threw) return 'stopped with an error';
  if (!run.outcome) return 'finished';
  const missed = run.outcome.misses?.length ?? 0;
  const ending = SETTLED[run.outcome.status];
  return missed > 0 ? `${ending}, ${missed.toLocaleString()} not done` : ending;
}

/**
 * One line per docked run.
 *
 * @param props - See {@link RunDockListProps}.
 */
const RunDockList: React.FC<RunDockListProps> = ({ runs, onOpen, onDismiss }) => {
  if (runs.length === 0) return null;
  return (
    <ul
      aria-label="Runs out of their dialogs"
      className="divide-y divide-neutral-200 border-b border-neutral-200"
    >
      {runs.map((run) => (
        <li
          key={run.id}
          data-testid="docked-run"
          className="flex items-center gap-(--sp-inline) px-(--sp-gutter) py-1 text-xs"
        >
          <Icon
            type={run.state === 'running' ? 'refresh' : run.threw ? 'alert' : 'check'}
            size="xs"
            className="shrink-0 text-neutral-600"
          />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-bold text-neutral-900">{run.label}</span>
            <span className="text-neutral-600"> · {stateLine(run)}</span>
          </span>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => onOpen(run.id)}
            ariaLabel={`Open ${run.label}`}
          >
            Open
          </Button>
          {run.state === 'settled' && (
            <IconButton
              label={`Dismiss ${run.label}`}
              variant="subtle"
              size="sm"
              onClick={() => onDismiss(run.id)}
            >
              <Icon type="close" size="xs" />
            </IconButton>
          )}
        </li>
      ))}
    </ul>
  );
};

export default RunDockList;
