/**
 * @module sidepanel/components/home/ask/RunningLine
 * @description What a run is reading, and how far it has got.
 *
 * A count is shown against a total only when the total was known before the
 * walk; otherwise it is a count of what has been read so far, never a guess at
 * what remains. Cancelling lives in the activity bar, which owns every
 * operation's Cancel.
 */
import React from 'react';
import { progressText } from '../../../ask/copy';
import type { AskProgress } from '../../../ask/reducer';

/** Props for {@link RunningLine}. */
export interface RunningLineProps {
  /** The latest progress, or `null` before the first read reports. */
  progress: AskProgress | null;
}

/**
 * Render the line.
 *
 * @param props - See {@link RunningLineProps}.
 */
const RunningLine: React.FC<RunningLineProps> = ({ progress }) => (
  <p role="status" className="text-sm text-neutral-700 tabular-nums">
    {progressText(progress)}
  </p>
);

export default RunningLine;
