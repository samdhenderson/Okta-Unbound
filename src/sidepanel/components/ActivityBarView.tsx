/**
 * @module sidepanel/components/ActivityBarView
 * @description Pure presentation of the unified activity bar.
 *
 * Renders merged scheduler + operation state ({@link ActivityView}) as one fixed
 * bottom bar with a **stable layout**: the identity cluster, the standing slot and
 * the action area are always mounted, so values coming and going swap text in place
 * instead of adding and removing DOM. All state arrives as props; timers and context
 * wiring live in {@link useActivityBar}. Expanded, it is one header row, then the
 * operation ledger, the reset timeline, and the bucket rack.
 *
 * The bar is `position: fixed`, so it measures itself and publishes `--activity-h`
 * on the document root — the app scroll root consumes it as bottom padding, which
 * keeps the reserve from drifting as the bar's height changes. Document root rather
 * than a scope, because there is exactly one activity bar in the panel.
 *
 * **Stop** is offered only while there is something to stop — an operation
 * running or a request queued — and asks the container's stop question rather
 * than acting on the press. Idle, there is no Stop at all; the action slot keeps
 * its width, so nothing reflows when one arrives.
 *
 * Above the bar's own line sit the **docked runs** ({@link RunDockList}): writes
 * sent to the background from their dialog, or settled there and waiting to be
 * read, each with **Open**.
 *
 * Motion policy: values animate, layout does not. The only motion is the progress
 * track's `width` and the collapse chevron's `rotate`; the busy dot and progress
 * width carry `.motion-exempt` because they encode live state. The condensed and
 * full layouts are not cross-faded — both trees in the DOM at once would duplicate
 * two controls in the tab order, announce the `role="status"` region twice, and move
 * the bar's top edge.
 */
import React, { useRef } from 'react';
import { Button, IconButton } from './shared';
import BucketList from './activity/BucketList';
import CondensedBar from './activity/CondensedBar';
import OperationList from './activity/OperationList';
import RunDockList from './activity/RunDockList';
import ResetTimeline from './activity/ResetTimeline';
import { CollapseChevron, ProgressTrack, StatusDot } from './activity/barParts';
import { usePublishedHeight } from '../hooks/usePublishedHeight';
import type { ActivityView } from '../hooks/useActivityBar';
import type { DockedRun } from './selection/run/runDock';

/** Props for {@link ActivityBarView}. */
export interface ActivityBarViewProps {
  /** Merged, display-ready activity state. */
  view: ActivityView;
  /** Invoked on **Stop** — the container puts its stop question; nothing stops on the press. */
  onCancel: () => void;
  /**
   * Stops one declared operation, leaving every other one running. Omit to
   * render the operation ledger read-only.
   */
  onCancelOperation?: (planId: string) => void;
  /**
   * Whether the bar is currently condensed to its essentials (status + rate +
   * processed/progress). Defaults to `false`.
   */
  collapsed?: boolean;
  /** Toggles between the condensed and full layouts. */
  onToggleCollapse?: () => void;
  /** Writes out of their dialogs, oldest first. Omitted or empty renders no dock. */
  docked?: readonly DockedRun[];
  /** Bring one docked run back. */
  onOpenRun?: (id: string) => void;
  /** Drop one settled docked run. */
  onDismissRun?: (id: string) => void;
}

const NO_RUNS: readonly DockedRun[] = [];

const BAR_CLASSES = 'fixed bottom-0 left-0 right-0 z-50 border-t border-neutral-200 bg-white';

/**
 * Render the unified activity bar from already-merged {@link ActivityView} state.
 *
 * @param props - See {@link ActivityBarViewProps}.
 */
const ActivityBarView: React.FC<ActivityBarViewProps> = ({
  view,
  onCancel,
  onCancelOperation,
  collapsed = false,
  onToggleCollapse,
  docked = NO_RUNS,
  onOpenRun,
  onDismissRun,
}) => {
  const barRef = useRef<HTMLDivElement>(null);
  usePublishedHeight(barRef, '--activity-h');

  // Once the ledger shows more than one operation, each with its own ✕, a bare
  // "Stop" no longer says which. It becomes "Stop all" — the button's behaviour
  // has always been to drain the whole queue.
  const cancelsEverything = view.operations.length > 1;
  // Only while there is something to stop, or a stop is unwinding.
  const offersStop = view.canCancel || view.isCancelling;

  // Answers "when does this end?" while anything is running, and "what is the rack
  // accounting for?" when nothing is. Empty on a cold panel: "0 buckets" is noise.
  const standing = view.operationActive
    ? (view.eta?.label ?? null)
    : (view.cooldownLabel ?? null) !== null
      ? `resuming in ${view.cooldownLabel}`
      : view.buckets.length > 0
        ? `${view.buckets.length} ${view.buckets.length === 1 ? 'bucket' : 'buckets'}`
        : null;

  const actions = (
    <>
      <IconButton
        label={collapsed ? 'Show all activity stats' : 'Hide extra activity stats'}
        variant="subtle"
        size="sm"
        active={!collapsed}
        onClick={onToggleCollapse}
      >
        <CollapseChevron collapsed={collapsed} />
      </IconButton>
      {/* `xs` (24px) rather than the strip's `sm`: the bar is docked chrome whose
          own height is the cost, and a 36px control set the condensed line's floor
          at 60px. `Button`'s size docblock sanctions this use of the recessed tier. */}
      {/* Secondary: this press asks a question. The red is spent on the
          question's own Stop run. */}
      {offersStop && (
        <Button
          variant="secondary"
          size="xs"
          disabled={view.isCancelling}
          onClick={onCancel}
          title={
            cancelsEverything
              ? 'Stop every running operation and clear the queue'
              : 'Stop the current operation and clear the queue'
          }
        >
          {view.isCancelling ? 'Stopping…' : cancelsEverything ? 'Stop all' : 'Stop'}
        </Button>
      )}
    </>
  );

  if (collapsed) {
    return (
      <div
        ref={barRef}
        role="status"
        aria-live="polite"
        className={BAR_CLASSES}
        style={{ fontFamily: 'var(--font-primary)' }}
      >
        <RunDockList
          runs={docked}
          onOpen={(id) => onOpenRun?.(id)}
          onDismiss={(id) => onDismissRun?.(id)}
        />
        <CondensedBar view={view} actions={actions} />
        <ProgressTrack percentage={view.percentage} />
      </div>
    );
  }

  return (
    <div
      ref={barRef}
      role="status"
      aria-live="polite"
      className={BAR_CLASSES}
      style={{ fontFamily: 'var(--font-primary)' }}
    >
      <RunDockList
        runs={docked}
        onOpen={(id) => onOpenRun?.(id)}
        onDismiss={(id) => onDismissRun?.(id)}
      />
      <div className="flex flex-wrap items-center gap-(--sp-inline) px-(--sp-gutter) py-1.5 text-xs">
        {/* Identity: what is happening, and how far through it we are. */}
        <div className="flex min-w-0 items-baseline gap-2">
          <StatusDot busy={view.busy} colorVar={view.statusColorVar} />
          {view.operationActive && view.operationName ? (
            <span
              data-testid="activity-operation-name"
              className="truncate font-bold text-neutral-900"
            >
              {view.operationName}
            </span>
          ) : (
            <span data-testid="activity-status-label" className="font-bold text-neutral-900">
              {view.statusLabel}
            </span>
          )}
          {view.operationActive && view.total > 0 && (
            <span
              data-testid="activity-progress-counter"
              className="shrink-0 tabular-nums text-neutral-600"
            >
              {view.current} / {view.total}
            </span>
          )}
        </div>

        {/* Standing: when this ends, or — with nothing running — how much of the
            rate-limit surface the rack below is accounting for. One slot, always
            mounted, so a value arriving never reflows the row. */}
        <div
          data-testid="activity-standing"
          className="ms-auto flex shrink-0 items-baseline gap-2 text-neutral-600"
        >
          {view.opFailed > 0 && (
            <span data-testid="activity-failed" className="font-semibold text-danger-text">
              {view.opFailed} failed
            </span>
          )}
          <span className="tabular-nums">{standing}</span>
        </div>

        {/* Action area — always present, at a fixed minimum width, so neither
            the right edge nor the row shifts when Stop comes and goes. */}
        <div
          data-testid="activity-actions"
          className={`flex min-w-20 items-center justify-end gap-1.5 ${
            view.operationActive || view.processed > 0 ? '' : 'ms-auto'
          }`}
        >
          {actions}
        </div>
      </div>

      {/* The ledger: every operation that declared a budget, with its own stop
          control. Absent entirely when nothing has been declared. */}
      <OperationList operations={view.operations} onCancelOperation={onCancelOperation} />

      {/* Only while a gate is armed: when each bucket comes back, on one axis. */}
      <ResetTimeline buckets={view.buckets} now={view.now} />

      {/* The rack: one lane per exercised bucket. A bucket the scheduler has
          never seen settle collapses into the summary line. */}
      <BucketList
        buckets={view.buckets}
        lowThresholdPercent={view.lowThresholdPercent}
        now={view.now}
      />

      <ProgressTrack percentage={view.percentage} />
    </div>
  );
};

export default ActivityBarView;
