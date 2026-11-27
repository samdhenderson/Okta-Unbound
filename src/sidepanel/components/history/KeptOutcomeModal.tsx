/**
 * @module sidepanel/components/history/KeptOutcomeModal
 * @description A finished run's outcome, reopened from its History row.
 *
 * History keeps the outcome as ids and typed reason codes only
 * (`UndoAction.outcome`). Names come from what the run's own entries already
 * hold — each entry's group name, and the people Okta confirmed — and an id with
 * no name there is shown as the id, in mono, never dressed up as a name. The
 * misses render through the same {@link OutcomeMisses} the run dialog uses, so a
 * reason reads the same in both places.
 *
 * No retry is offered here: a retry runs in the dialog that started the run,
 * where its own preflight and confirm are; History is the record.
 */
import React from 'react';
import { Button, Modal } from '../shared';
import OutcomeMisses from '../selection/run/OutcomeMisses';
import type { UndoAction } from '../../../shared/undoTypes';
import type { VerbMiss } from '../../selection/verbs/types';

/** Props for {@link KeptOutcomeModal}. */
export interface KeptOutcomeModalProps {
  /** The run's entries, newest first — the newest carries the outcome. `null` closes. */
  actions: readonly UndoAction[] | null;
  /** Close it. */
  onClose: () => void;
}

/** How a kept run ended, in words, keyed on its status code. */
const ENDING: Record<'done' | 'partly-done' | 'failed', string> = {
  done: 'Every item was done.',
  'partly-done': 'Some items were not done.',
  failed: 'None of the items were done.',
};

/** The names the run's own entries hold, by id: groups and the people Okta confirmed. */
function namesOf(actions: readonly UndoAction[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const action of actions) {
    const metadata = action.metadata as {
      groupId?: string;
      groupName?: string;
      users?: { userId: string; userName: string }[];
    };
    if (metadata.groupId && metadata.groupName) names.set(metadata.groupId, metadata.groupName);
    for (const user of metadata.users ?? []) names.set(user.userId, user.userName);
  }
  return names;
}

/**
 * The kept outcome of one History run.
 *
 * @param props - See {@link KeptOutcomeModalProps}.
 */
const KeptOutcomeModal: React.FC<KeptOutcomeModalProps> = ({ actions, onClose }) => {
  const outcome = actions?.[0]?.outcome;
  const names = actions ? namesOf(actions) : new Map<string, string>();
  const misses: VerbMiss[] = (outcome?.misses ?? []).map((miss) => ({
    subject: { id: miss.subject, label: names.get(miss.subject) },
    ...(miss.target ? { target: { id: miss.target, label: names.get(miss.target) } } : {}),
    reason: miss.reason,
  }));

  return (
    <Modal
      isOpen={outcome !== undefined}
      onClose={onClose}
      title="What the run did"
      size="sm"
      footer={
        <Button variant="primary" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      {outcome && (
        <div className="space-y-(--sp-field)">
          <p className="text-sm text-neutral-700">
            {outcome.done.toLocaleString()} of {outcome.total.toLocaleString()} done.{' '}
            {ENDING[outcome.status]}
          </p>
          <OutcomeMisses misses={misses} withCsv={false} />
          {outcome.notKept > 0 && (
            <p className="text-xs text-neutral-600">
              {outcome.notKept.toLocaleString()} more were not kept: History keeps the first{' '}
              {outcome.misses.length.toLocaleString()} of a run.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
};

export default KeptOutcomeModal;
