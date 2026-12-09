/**
 * @module sidepanel/components/history/AuditLogRunRow
 * @description One run of the History list: a verb pressed once that wrote several entries (a
 * membership change across six groups), shown as one row with its entries inside.
 *
 * @remarks
 * - The row names the run by its newest entry and how many more it holds.
 * - It states its reversibility on the row. When every entry inside shares one reason it has no
 *   undo, the row states that reason. Otherwise each entry inside states its own, beside its own
 *   **Undo**.
 * - Opening the row lists the entries as {@link AuditLogRow}s, so undoing one group's change
 *   from a six-group run is one press on the run, then one on the group.
 * - Entry descriptions hold tenant names, rendered through React's escaping. This component
 *   logs nothing.
 */
import React, { useId } from 'react';
import { Badge, Button, IconButton, ListRow } from '../shared';
import Icon from '../shared/Icon';
import AuditLogRow from '../AuditLogRow';
import { formatActionTime } from '../../../shared/undoManager';
import type { UndoAction } from '../../../shared/undoTypes';
import type { UseUndoActionReturn } from '../../hooks/useUndoAction';
import { NOT_UNDOABLE_TEXT, type NotUndoableCode } from '../../../shared/reversibility';
import type { HistoryRun } from './historyRuns';

/** Props for {@link AuditLogRunRow}. */
export interface AuditLogRunRowProps {
  /** The run: two or more entries sharing a `runId`, newest first. */
  run: HistoryRun;
  /** Whether the run's disclosure is open. */
  isExpanded: boolean;
  /** Toggles the run's disclosure, by run key. */
  onToggle: (runKey: string) => void;
  /** Which entry inside is open, if any. */
  expandedEntryId: string | null;
  /** Toggles one entry's disclosure, by action id. */
  onToggleEntry: (actionId: string) => void;
  /** Opens the undo confirmation for one entry. */
  onUndo?: (action: UndoAction) => void;
  /** The pure eligibility test from `useUndoAction`. */
  undoability: UseUndoActionReturn['undoability'];
  /** Reopens the run's kept outcome, when its newest entry carries one. */
  onOpenOutcome?: (run: HistoryRun) => void;
}

/** The one reason every entry shares for having no undo, or `null` when they differ. */
function sharedNotUndoableCode(
  actions: readonly UndoAction[],
  undoability: UseUndoActionReturn['undoability'],
): NotUndoableCode | null {
  let shared: NotUndoableCode | null = null;
  for (const action of actions) {
    const verdict = undoability(action);
    if (verdict.undoable) return null;
    if (shared !== null && shared !== verdict.code) return null;
    shared = verdict.code;
  }
  return shared;
}

/** Render one multi-entry run with its entries inside. */
const AuditLogRunRow: React.FC<AuditLogRunRowProps> = ({
  run,
  isExpanded,
  onToggle,
  expandedEntryId,
  onToggleEntry,
  onUndo,
  undoability,
  onOpenOutcome,
}) => {
  const disclosureId = useId();
  const newest = run.actions[0];
  const more = run.actions.length - 1;
  const title = `${newest.description}, and ${more} more`;
  const sharedCode = sharedNotUndoableCode(run.actions, undoability);
  const failed = run.actions.filter((action) => action.status === 'failed').length;

  return (
    <ListRow
      density="row"
      dataAttributes={{ 'data-run-key': run.key }}
      body={
        <div
          id={disclosureId}
          className="disclose"
          data-open={isExpanded}
          inert={!isExpanded || undefined}
        >
          <div>
            <div className="space-y-(--sp-inline) border-t border-neutral-200 px-(--sp-row-x) pb-(--sp-row-y) pt-2">
              {run.actions.map((action) => (
                <AuditLogRow
                  key={action.id}
                  action={action}
                  isExpanded={expandedEntryId === action.id}
                  onToggle={onToggleEntry}
                  onUndo={onUndo}
                  undoability={undoability}
                />
              ))}
            </div>
          </div>
        </div>
      }
    >
      <div className="flex items-center gap-(--sp-inline)">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 break-words text-sm font-semibold text-neutral-900">{title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-(--sp-inline)">
            <Badge>{`One run · ${run.actions.length} entries`}</Badge>
            {failed > 0 && <Badge variant="danger">{`${failed} failed`}</Badge>}
            <span className="text-xs text-neutral-600">{formatActionTime(newest.timestamp)}</span>
          </div>
          {sharedCode !== null && (
            <p className="mt-1 text-xs text-neutral-600">
              Not undoable · {NOT_UNDOABLE_TEXT[sharedCode].short}
            </p>
          )}
        </div>

        {newest.outcome && onOpenOutcome && (
          <Button
            variant="secondary"
            size="sm"
            className="shrink-0"
            ariaLabel={`Open the outcome of ${newest.description}`}
            onClick={() => onOpenOutcome(run)}
          >
            Outcome
          </Button>
        )}

        <IconButton
          label={`${isExpanded ? 'Hide' : 'Show'} the ${run.actions.length} entries in ${newest.description}`}
          variant="ghost"
          size="sm"
          expanded={isExpanded}
          controls={disclosureId}
          className="shrink-0"
          onClick={() => onToggle(run.key)}
        >
          <Icon
            type="chevron-right"
            size="sm"
            className={`transition-transform duration-(--dur-quick) ${isExpanded ? 'rotate-90' : ''}`}
          />
        </IconButton>
      </div>
    </ListRow>
  );
};

export default AuditLogRunRow;
