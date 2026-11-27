/**
 * @module sidepanel/components/apps/profiles/ScanProgress
 * @description A running assignment scan: the four steps as `RunSteps` lines,
 * a progress bar over the step on screen, and the measured time since it
 * started.
 *
 * Cancel is not here: it lives in the activity bar, which is the panel's one
 * cancel control and shows the scan holding at its pace. The bar is
 * `.motion-exempt` — a progress fill frozen under reduced motion would state a
 * stale fraction.
 */
import React, { useEffect, useState } from 'react';
import { DetailSection } from '../../shared';
import RunSteps from '../../selection/run/RunSteps';
import type { StepLine, StepStatus } from '../../../selection/verbs/types';
import type { AssignmentScanProgress } from '@/shared/appProfiles/assignmentScan';
import { SCAN_STEPS, stepLabel } from './profilesText';

/** How often the elapsed clock re-reads the time. */
const ELAPSED_TICK = 1000;

/** Props for {@link ScanProgress}. */
export interface ScanProgressProps {
  /** Where the scan stands; `null` before its first report. */
  progress: AssignmentScanProgress | null;
  /** Epoch millis the scan started. */
  startedAt: number;
  /** The rung is on screen; the elapsed clock ticks only then. */
  active?: boolean;
}

/** `m:ss` since `startedAt`. */
function elapsedText(startedAt: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The four step lines, as they stand. */
function stepLines(progress: AssignmentScanProgress | null): StepLine[] {
  // The preflight read the schema and mappings before the offer was shown.
  const current = progress ? SCAN_STEPS.indexOf(progress.step) : 1;
  return SCAN_STEPS.map((step, index) => {
    const status: StepStatus = index < current ? 'done' : index === current ? 'active' : 'waiting';
    return { id: step, label: stepLabel(step, progress), status };
  });
}

/**
 * The running scan.
 *
 * @param props - See {@link ScanProgressProps}.
 */
const ScanProgress: React.FC<ScanProgressProps> = ({ progress, startedAt, active = true }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), ELAPSED_TICK);
    return () => window.clearInterval(timer);
  }, [active]);

  const fraction =
    progress && progress.total !== null && progress.total > 0
      ? Math.min(1, progress.done / progress.total)
      : null;

  return (
    <DetailSection title="Scanning assignments">
      <div className="space-y-(--sp-field)" aria-busy="true">
        <RunSteps steps={stepLines(progress)} />
        {fraction !== null && (
          <div
            role="progressbar"
            aria-label="Progress of the current step"
            aria-valuenow={Math.round(fraction * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-1 w-full overflow-hidden rounded-full bg-neutral-100"
          >
            <div
              className="motion-exempt h-full bg-primary transition-[width] duration-(--dur-tell) ease-standard"
              style={{ width: `${fraction * 100}%` }}
            />
          </div>
        )}
        <p className="text-xs text-neutral-600">
          Elapsed <span className="tabular-nums">{elapsedText(startedAt, now)}</span>. Stop it from
          the activity bar below.
        </p>
      </div>
    </DetailSection>
  );
};

export default ScanProgress;
