/**
 * @module sidepanel/components/activity/OperationRow
 * @description One declared operation in the expanded activity bar: what it is,
 * how much of its request budget it has spent, which buckets it is drawing from,
 * and a control that stops it without stopping anything else.
 *
 * The progress bar above tracks a single foreground loop; the scheduler's ledger
 * has no such limit, so this row is how a second or third concurrent plan
 * becomes visible at all.
 */
import React from 'react';
import type { PlanSummary } from '@/shared/scheduler/plan';
import { IconButton } from '../shared';
import Icon from '../shared/Icon';
import PipelineMeter from './PipelineMeter';

/** Props for {@link OperationRow}. */
export interface OperationRowProps {
  /** The plan as published by the scheduler. */
  operation: PlanSummary;
  /** Stops this operation alone. Omit to render the row without a cancel control. */
  onCancel?: (planId: string) => void;
}

/** Short bucket label: `/api/v1/users` reads as `users`. */
function bucketLabel(bucket: string): string {
  return bucket.replace(/^\/api\/v1\//, '');
}

/**
 * The distinct buckets an operation draws from, in declaration order — which is
 * what explains why it is slow, against the bucket rows below.
 */
export function operationBuckets(operation: PlanSummary): string[] {
  const seen = new Set<string>();
  for (const leg of operation.legs) seen.add(leg.bucket);
  return [...seen];
}

/**
 * How the budget reads: `12 / 50`, or just the spent count when nothing has been
 * estimated. The declared total is stated plainly, with no qualifier.
 */
export function budgetLabel(operation: PlanSummary): string {
  if (operation.estimated === null) return `${operation.spent}`;
  return `${operation.spent} / ${operation.estimated}`;
}

/**
 * How a paced operation reads: `40/min` while it has headroom, `holding at
 * 40/min` while a leg sits at its cap. `null` for an unpaced operation. Several
 * paced legs report the tightest cap, since that is the one the row waits on.
 */
export function paceLabel(operation: PlanSummary): string | null {
  const caps = operation.legs.flatMap((leg) =>
    leg.maxPerMinute === null ? [] : [leg.maxPerMinute],
  );
  if (caps.length === 0) return null;
  const pace = `${Math.min(...caps)}/min`;
  return operation.pacedUntil === null ? pace : `holding at ${pace}`;
}

/**
 * Render one operation's row.
 *
 * @param props - See {@link OperationRowProps}.
 */
const OperationRow: React.FC<OperationRowProps> = ({ operation, onCancel }) => {
  const buckets = operationBuckets(operation);
  const remaining = operation.remaining ?? 0;
  const pace = paceLabel(operation);

  return (
    <div
      data-testid={`activity-operation-${operation.id}`}
      className="flex flex-col gap-1 px-(--sp-gutter) py-1.5"
    >
      <div className="flex items-baseline gap-2 text-xs">
        <span className="truncate font-medium text-neutral-900">{operation.name}</span>
        {buckets.length > 0 && (
          <span className="truncate text-neutral-500">{buckets.map(bucketLabel).join(', ')}</span>
        )}
        {pace !== null && (
          <span
            data-testid={`activity-operation-pace-${operation.id}`}
            className="ml-auto shrink-0 tabular-nums text-neutral-500"
          >
            {pace}
          </span>
        )}
        <span
          data-testid={`activity-operation-budget-${operation.id}`}
          className={`${pace === null ? 'ml-auto ' : ''}shrink-0 tabular-nums text-neutral-600`}
        >
          {budgetLabel(operation)}
        </span>
        {onCancel && (
          <IconButton
            label={`Stop ${operation.name}`}
            variant="subtle"
            size="sm"
            onClick={() => onCancel(operation.id)}
          >
            <Icon type="close" size="sm" />
          </IconButton>
        )}
      </div>
      <PipelineMeter
        counts={{ spent: operation.spent, active: 0, queued: 0, planned: remaining }}
        label={`${operation.name}: ${operation.spent} requests spent, ${remaining} to come`}
      />
    </div>
  );
};

export default OperationRow;
