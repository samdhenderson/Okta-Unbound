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
import ResetTimeline from './activity/ResetTimeline';
import { CollapseChevron, ProgressTrack, StatusDot } from './activity/barParts';
import { usePublishedHeight } from '../hooks/usePublishedHeight';
import type { ActivityView } from '../hooks/useActivityBar';

/** Props for {@link ActivityBarView}. */
export interface ActivityBarViewProps {
  /** Merged, display-ready activity state. */
  view: ActivityView;
  /** Invoked when the user confirms cancellation of the current work. */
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
}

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
}) => {
  const barRef = useRef<HTMLDivElement>(null);
  usePublishedHeight(barRef, '--activity-h');

  // Once the ledger shows more than one operation, each with its own ✕, a bare
  // "Cancel" no longer says which. It becomes "Cancel all" — the button's
  // behaviour has always been to drain the whole queue.
  const cancelsEverything = view.operations.length > 1;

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
      <Button
        variant="danger"
        size="xs"
        disabled={!view.canCancel || view.isCancelling}
        onClick={onCancel}
        title={
          cancelsEverything
            ? 'Cancel every running operation and clear the queue'
            : 'Cancel the current operation and clear the queue'
        }
      >
        {view.isCancelling ? 'Cancelling…' : cancelsEverything ? 'Cancel all' : 'Cancel'}
      </Button>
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

        {/* Action area — always present so the right edge never shifts */}
        <div
          data-testid="activity-actions"
          className={`flex items-center gap-1.5 ${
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
