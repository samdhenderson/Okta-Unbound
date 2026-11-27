/**
 * @module sidepanel/components/groups/detail/GroupRemoveTicked
 * @description *Remove from this group*, behind the selection bar's **More**:
 * the control with its consequence stated beside it, in the danger text tone.
 *
 * The press opens the shared write flow and writes nothing itself, so the
 * button is `secondary` — red is spent on the confirm inside the dialog, which
 * derives its tone from the write (`docs/action-bars.md`, *A press that opens a
 * confirm is never red*). What is danger-toned here is the consequence sentence,
 * and it is not hand-written: it is the recorded write's own reversibility line
 * (`shared/reversibility`), the same sentence the confirm states.
 */
import React from 'react';
import { Button, Eyebrow } from '../../shared';
import { reversibilityLine } from '../../../../shared/reversibility';

/** Props for {@link GroupRemoveTicked}. */
export interface GroupRemoveTickedProps {
  /** Opens the write flow over the ticked members. */
  onRemove: () => void;
}

/** The removal block of the group page's selection bar tier. */
const GroupRemoveTicked: React.FC<GroupRemoveTickedProps> = ({ onRemove }) => (
  <div className="space-y-(--sp-field)">
    <div className="flex items-center justify-between gap-2">
      <Eyebrow>Membership</Eyebrow>
      <span className="text-xs text-neutral-600">Asks to confirm</span>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
      <span className="min-w-0 flex-1 text-xs text-danger-text">
        {reversibilityLine('BULK_REMOVE_USERS_FROM_GROUP')}
      </span>
      <Button
        variant="secondary"
        size="sm"
        icon="trash"
        onClick={onRemove}
        title="Measure, then confirm removing the ticked members from this group"
      >
        Remove from this group
      </Button>
    </div>
  </div>
);

export default GroupRemoveTicked;
