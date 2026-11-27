/**
 * @module sidepanel/components/activity/StopRunModal
 * @description The panel's one stop question: *Stop this run?*, answered with
 * two verbs — **Keep running** and **Stop run** — never OK/Cancel on a question
 * that itself says "cancel".
 *
 * It says what stays written before the reader decides: what Okta has already
 * answered stays as Okta left it, and only what has not been sent is dropped.
 * The counts are the activity bar's own; a count the bar does not hold is left
 * out rather than shown as `0` (`docs/claims.md`).
 */
import React from 'react';
import { Button, Modal } from '../shared';
import { pluralize } from '../../../shared/utils/plural';

/** Props for {@link StopRunModal}. */
export interface StopRunModalProps {
  /** Whether the question is on screen. */
  isOpen: boolean;
  /** Whether more than one operation is running — the stop then takes them all. */
  many: boolean;
  /** Items the current operation has had answered. Absent when the bar holds no count. */
  answered?: number;
  /** Items the current operation set out to send. Absent when the bar holds no count. */
  total?: number;
  /** Requests waiting in the scheduler's queue, which a stop clears. */
  queued: number;
  /** Leave everything running. */
  onKeep: () => void;
  /** Stop: drop what has not been sent. */
  onStop: () => void;
}

/**
 * The stop question.
 *
 * @param props - See {@link StopRunModalProps}.
 */
const StopRunModal: React.FC<StopRunModalProps> = ({
  isOpen,
  many,
  answered,
  total,
  queued,
  onKeep,
  onStop,
}) => {
  const counted = answered !== undefined && total !== undefined && total > 0;
  return (
    <Modal
      isOpen={isOpen}
      onClose={onKeep}
      title={many ? 'Stop every run?' : 'Stop this run?'}
      size="sm"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onKeep}>
            Keep running
          </Button>
          <Button variant="danger" size="sm" onClick={onStop}>
            {many ? 'Stop all' : 'Stop run'}
          </Button>
        </>
      }
    >
      <div className="space-y-(--sp-inline) text-sm text-neutral-700">
        {counted ? (
          <p>
            Okta has answered{' '}
            <strong className="text-neutral-900">
              {answered.toLocaleString()} of {total.toLocaleString()}
            </strong>
            . What it has already changed stays changed; what has not been sent yet is never sent.
          </p>
        ) : (
          <p>
            What Okta has already changed stays changed; what has not been sent yet is never sent.
          </p>
        )}
        {queued > 0 && <p>This also clears {pluralize(queued, 'queued request')}.</p>}
      </div>
    </Modal>
  );
};

export default StopRunModal;
