/**
 * @module sidepanel/components/AuditLogViewer
 * @description The History tab: what the extension has done, and — for a profile
 * write — the way back.
 *
 * The viewer owns what it reads from `chrome.storage`, which view is showing
 * (**Actions** or **Requests** — the request log is its own view, never mixed into
 * the actions), the search + filter over the actions, which row is open, and which
 * destructive action is awaiting confirmation. Actions are grouped into runs
 * (`history/historyRuns`): a run of one entry is an {@link AuditLogRow}, a run of
 * several is an {@link AuditLogRunRow} with its entries inside. An undo
 * confirmation is {@link AuditLogUndoModal}; the undo itself is `useUndoAction`.
 *
 * The history keeps the 50 most recent **runs** (`shared/undoManager`), and says
 * so above the list.
 *
 * Security: every string in this history — user names, emails, group and rule names,
 * attribute names and values — is tenant PII, rendered through React's escaping.
 * This component logs nothing.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { UndoAction } from '../../shared/undoTypes';
import { clearUndoHistory, getUndoHistory } from '../../shared/undoManager';
import type { RequestLogEntry } from '../../shared/requestLogTypes';
import { clearRequestLog, getRequestLog } from '../../shared/requestLog';
import { useUndoAction } from '../hooks/useUndoAction';
import { useUndoConfirm, type SettledUndoOutcome } from '../hooks/useUndoConfirm';
import AuditLogRow from './AuditLogRow';
import AuditLogUndoModal from './AuditLogUndoModal';
import RequestLogRow from './RequestLogRow';
import AuditLogRunRow from './history/AuditLogRunRow';
import KeptOutcomeModal from './history/KeptOutcomeModal';
import HistoryFilterRow from './history/HistoryFilterRow';
import { filterRuns, groupRuns, type HistoryFilter } from './history/historyRuns';
import {
  AlertMessage,
  Button,
  EmptyState,
  FilterPill,
  Modal,
  type AlertMessageData,
} from './shared';

/** Which of the two logs the tab is showing. */
type HistoryView = 'actions' | 'requests';

/** `1 action`, `2 actions`. */
const plural = (count: number, noun: string, plural = `${noun}s`) =>
  `${count} ${count === 1 ? noun : plural}`;

/** Props for {@link AuditLogViewer}. */
export interface AuditLogViewerProps {
  /**
   * Tab hosting the live Okta session an undo's restoring write is scoped to.
   * Without one the undo has nowhere to send its request.
   */
  targetTabId?: number | null;
  /**
   * Whether the History tab is the visible one. A hidden viewer registers no
   * `chrome.storage` listener; becoming active re-reads the history to pick up
   * anything it missed. Defaults to `true` so a story can render it standalone.
   */
  isActive?: boolean;
}

/**
 * The sentence a settled undo leaves above the list.
 *
 * The unit comes from the outcome, not from this sentence: a single-user undo
 * restores attributes on one person, a bulk undo restores one attribute on many
 * people, and "Restored 12 attributes" over twelve people is simply wrong
 * (`docs/claims.md`).
 */
function noticeOf(outcome: SettledUndoOutcome): AlertMessageData {
  if (outcome.kind !== 'undone') {
    return {
      type: 'info',
      text:
        outcome.kind === 'already-undone'
          ? 'This action has already been undone. Nothing was written.'
          : outcome.reason,
    };
  }
  const noun = `${outcome.unit}${outcome.restored === 1 ? '' : 's'}`;
  // A rule-target undo that saved the groups but did not end with the rule
  // running as it was found says so: the groups are back, the rule is not.
  const ruleNote =
    outcome.ruleStatus === 'paused'
      ? ' Activating the rule again was rejected, so it is inactive and adds no one until it is activated.'
      : outcome.ruleStatus === 'unknown'
        ? ' Activating the rule again was not confirmed. Reload the rule to check whether it is active.'
        : '';
  return {
    type: outcome.ruleStatus === undefined ? 'success' : 'warning',
    text:
      outcome.skipped > 0
        ? `Restored ${outcome.restored} ${noun}; ${outcome.skipped} had no captured previous value and were left unchanged.${ruleNote}`
        : `Restored ${outcome.restored} ${noun}.${ruleNote}`,
  };
}

/**
 * The recorded action history: an expandable list, a confirm-gated Clear
 * History, and an Undo for the entries that have one.
 *
 * @param props - See {@link AuditLogViewerProps}.
 */
const AuditLogViewer: React.FC<AuditLogViewerProps> = ({ targetTabId, isActive = true }) => {
  const [actions, setActions] = useState<UndoAction[]>([]);
  const [requestEntries, setRequestEntries] = useState<RequestLogEntry[]>([]);
  const [view, setView] = useState<HistoryView>('actions');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isClearOpen, setIsClearOpen] = useState(false);

  const { undo, undoingActionId, undoability } = useUndoAction({ targetTabId });
  // The run whose kept outcome is open, by its entries (newest first).
  const [outcomeRun, setOutcomeRun] = useState<readonly UndoAction[] | null>(null);

  const refresh = useCallback(async () => {
    const [history, requestLog] = await Promise.all([getUndoHistory(), getRequestLog()]);
    setActions(history.actions);
    setRequestEntries(requestLog.entries);
  }, []);

  const {
    open: openUndo,
    modal: undoModal,
    notice,
    dismissNotice,
  } = useUndoConfirm({
    undo,
    undoingActionId,
    toNotice: noticeOf,
    onSettled: () => void refresh(),
  });

  // One effect for both the read and the subscription: a tab that is not listening
  // must re-read when it becomes active. Both storage keys are watched whichever view
  // is showing, so switching views shows current data with no extra fetch.
  useEffect(() => {
    if (!isActive) return;
    refresh();
    const handler = (changes: { [key: string]: chrome.storage.StorageChange }) => {
      if (changes.undoHistory || changes.apiRequestLog) refresh();
    };
    chrome.storage.onChanged.addListener(handler);
    return () => chrome.storage.onChanged.removeListener(handler);
  }, [isActive, refresh]);

  const runs = useMemo(() => groupRuns(actions), [actions]);
  const shownRuns = useMemo(
    () => filterRuns(runs, query, filter, undoability),
    [runs, query, filter, undoability],
  );
  const requests = useMemo(
    () => [...requestEntries].sort((a, b) => b.timestamp - a.timestamp),
    [requestEntries],
  );
  const toggle = useCallback(
    (id: string) => setExpandedId((open) => (open === id ? null : id)),
    [],
  );
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const toggleEntry = useCallback(
    (id: string) => setExpandedEntryId((open) => (open === id ? null : id)),
    [],
  );

  const confirmClear = useCallback(async () => {
    await Promise.all([clearUndoHistory(), clearRequestLog()]);
    setActions([]);
    setRequestEntries([]);
    setExpandedId(null);
    dismissNotice();
    setIsClearOpen(false);
  }, [dismissNotice]);

  const historyCountLabel =
    view === 'requests'
      ? `${plural(requestEntries.length, 'request batch', 'request batches')} logged`
      : runs.length === actions.length
        ? `${plural(actions.length, 'action')} logged`
        : `${plural(actions.length, 'action')} logged in ${plural(runs.length, 'run')}`;
  const isEmpty = view === 'requests' ? requests.length === 0 : actions.length === 0;

  return (
    <div className="space-y-(--sp-rung)">
      {notice && <AlertMessage message={notice} onDismiss={dismissNotice} />}

      <div className="flex items-center gap-(--sp-inline)" role="group" aria-label="History view">
        <FilterPill active={view === 'actions'} onClick={() => setView('actions')}>
          Actions
        </FilterPill>
        <FilterPill active={view === 'requests'} onClick={() => setView('requests')}>
          Requests
        </FilterPill>
      </div>

      {view === 'actions' && (
        <>
          <HistoryFilterRow
            query={query}
            onQueryChange={setQuery}
            filter={filter}
            onFilterChange={setFilter}
          />
          <p className="text-xs text-neutral-600">
            Holds the 50 most recent runs in this browser. The oldest run drops first.
          </p>
        </>
      )}

      {isEmpty ? (
        <EmptyState
          icon="list"
          title={view === 'requests' ? 'No requests logged' : 'No audit history'}
          description={
            view === 'requests'
              ? 'Every Okta API request the panel makes is logged here, grouped by why it was made'
              : 'Actions you perform (user removals, profile edits, rule changes) will be logged here'
          }
        />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 rounded-md border border-neutral-200 bg-neutral-50 p-(--sp-card)">
            <span className="text-sm font-medium text-neutral-700">{historyCountLabel}</span>
            <Button
              variant="secondary"
              size="sm"

              onClick={() => setIsClearOpen(true)}
            >
              Clear History
            </Button>
          </div>

          <div className="space-y-(--sp-rung)">
            {view === 'requests' ? (
              requests.map((entry) => (
                <RequestLogRow
                  key={entry.id}
                  entry={entry}
                  isExpanded={expandedId === entry.id}
                  onToggle={toggle}
                />
              ))
            ) : shownRuns.length === 0 ? (
              <p className="text-sm text-neutral-600">No entry matches the search and filter.</p>
            ) : (
              shownRuns.map((run) =>
                run.actions.length === 1 ? (
                  <AuditLogRow
                    key={run.key}
                    action={run.actions[0]}
                    isExpanded={expandedId === run.actions[0].id}
                    onToggle={toggle}
                    onUndo={openUndo}
                    undoability={undoability}
                    onOpenOutcome={() => setOutcomeRun(run.actions)}
                  />
                ) : (
                  <AuditLogRunRow
                    key={run.key}
                    run={run}
                    isExpanded={expandedId === run.key}
                    onToggle={toggle}
                    expandedEntryId={expandedEntryId}
                    onToggleEntry={toggleEntry}
                    onUndo={openUndo}
                    undoability={undoability}
                    onOpenOutcome={() => setOutcomeRun(run.actions)}
                  />
                ),
              )
            )}
          </div>
        </>
      )}

      <AuditLogUndoModal {...undoModal} />
      <KeptOutcomeModal actions={outcomeRun} onClose={() => setOutcomeRun(null)} />

      <Modal
        isOpen={isClearOpen}
        onClose={() => setIsClearOpen(false)}
        title="Clear history?"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsClearOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirmClear}>
              Clear history
            </Button>
          </>
        }
      >
        <p className="text-sm text-pretty text-neutral-700">
          All {actions.length} recorded action{actions.length === 1 ? '' : 's'}
          {requestEntries.length > 0 &&
            ` and ${requestEntries.length} logged request batch${requestEntries.length === 1 ? '' : 'es'}`}{' '}
          will be deleted from this browser. Nothing in Okta changes, but any undo they still
          offered goes with them.
        </p>
      </Modal>
    </div>
  );
};

export default AuditLogViewer;
