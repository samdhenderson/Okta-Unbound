/**
 * @module sidepanel/components/selection/run/RunSteps
 * @description A run's step list in the `running` stage: one text line per
 * step, with a glyph for where it stands.
 *
 * Deliberately not a stepper. A run of three writes is three sentences —
 * *Paused …*, *Saving 3 target groups…*, *Resume — starts after the save* — and
 * a stepper's track and numbered dots would add chrome without adding a fact.
 *
 * Each line also **says** its status to a screen reader. The glyph is paint,
 * and a done step and a waiting one must not sound the same.
 */
import React from 'react';
import { LoadingSpinner } from '../../shared';
import Icon from '../../shared/Icon';
import type { StepLine, StepStatus } from '../../../selection/verbs/types';

/** Props for {@link RunSteps}. */
export interface RunStepsProps {
  /** The steps as the verb last reported them, in run order. */
  steps: readonly StepLine[];
}

/**
 * The spoken status per step. "Not confirmed" for `unknown`: it is a fact about
 * what Okta said, not a guess about what Okta did.
 */
const spokenStatus: Record<StepStatus, string> = {
  waiting: 'Waiting',
  active: 'In progress',
  done: 'Done',
  unknown: 'Not confirmed',
  rejected: 'Rejected',
};

/** The label's colour per step: a step that has not started reads as quieter. */
const labelClasses: Record<StepStatus, string> = {
  waiting: 'text-neutral-600',
  active: 'text-neutral-900',
  done: 'text-neutral-900',
  unknown: 'text-warning-text',
  rejected: 'text-danger-text',
};

/** Props for {@link StepGlyph}. */
interface StepGlyphProps {
  /** Which glyph to draw. */
  status: StepStatus;
}

/**
 * The decorative glyph for one status. Every branch is hidden from assistive
 * tech — the status is spoken by the line's own text instead.
 *
 * @param props - See {@link StepGlyphProps}.
 */
const StepGlyph: React.FC<StepGlyphProps> = ({ status }) => {
  switch (status) {
    case 'active':
      return (
        <span aria-hidden="true" className="flex shrink-0">
          <LoadingSpinner size="sm" />
        </span>
      );
    case 'done':
      return <Icon type="check" size="sm" className="shrink-0 text-success-text" />;
    case 'unknown':
      return <Icon type="alert" size="sm" className="shrink-0 text-warning-text" />;
    case 'rejected':
      return <Icon type="close" size="sm" className="shrink-0 text-danger-text" />;
    case 'waiting':
      return (
        <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-neutral-400" />
        </span>
      );
  }
};

/**
 * The step list for a run that reports one. Renders nothing for an empty list,
 * so a verb that reports no steps keeps the plain progress readout.
 *
 * @param props - See {@link RunStepsProps}.
 */
const RunSteps: React.FC<RunStepsProps> = ({ steps }) => {
  if (steps.length === 0) return null;

  return (
    <ol className="space-y-(--sp-inline)">
      {steps.map((step) => (
        <li
          key={step.id}
          className={`flex items-start gap-(--sp-field) text-sm ${step.status === 'active' ? 'animate-rise-in' : ''}`}
        >
          <span className="mt-0.5 flex">
            <StepGlyph status={step.status} />
          </span>
          <span className={labelClasses[step.status]}>
            <span className="sr-only">{spokenStatus[step.status]}: </span>
            {step.label}
          </span>
        </li>
      ))}
    </ol>
  );
};

export default RunSteps;
