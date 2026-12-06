/**
 * @module sidepanel/components/entityActivity/ReadMorePress
 * @description The one press that reads past where an Activity read stopped: *Read 3 more
 * pages*, with its cost stated beside it.
 *
 * @remarks
 * - The list's foot, the picture's readout in the unread part, and About's withheld lists
 *   all offer this same press. One verb reads older events everywhere.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Button } from '../shared';
import type { OlderEvents } from './ActivityFocus';
import { READ_MORE_COST, READ_MORE_LABEL } from './activityCopy';

/** Props for {@link ReadMorePress}. */
export interface ReadMorePressProps {
  /** The pane's read: whether older events remain, a walk is running, the last one failed. */
  older: OlderEvents;
}

/** The press; nothing when no older events remain. */
const ReadMorePress: React.FC<ReadMorePressProps> = ({ older }) => {
  if (!older.available) return null;
  return (
    <div className="flex flex-wrap items-center gap-(--sp-inline)">
      <Button
        variant="secondary"
        size="sm"
        onClick={older.onReadMore}
        loading={older.reading}
        disabled={older.reading}
      >
        {READ_MORE_LABEL}
      </Button>
      <span className="text-xs text-neutral-600">
        {older.failed ? `The last read failed on a page. ${READ_MORE_COST}` : READ_MORE_COST}
      </span>
    </div>
  );
};

export default ReadMorePress;
