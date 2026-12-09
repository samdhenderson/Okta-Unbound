/**
 * @module sidepanel/components/entityActivity/ReadMorePress
 * @description The one press that reads past where an Activity read stopped: *Read 3 more
 * pages*, with its cost (`≤ 3 requests`) beside it.
 *
 * @remarks
 * - The status line, the list's foot, the histogram, the picture's readout in the unread part
 *   and About's withheld lists all offer this same press. One verb reads older events everywhere.
 * - The cost is the token; what it buys is its `title`. After a failed read the press says so.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Button } from '../shared';
import type { OlderEvents } from './ActivityFocus';
import { READ_COST, READ_COST_TITLE, READ_MORE_LABEL } from './activityCopy';

/** Props for {@link ReadMorePress}. */
export interface ReadMorePressProps {
  /** The pane's read: whether older events remain, a walk is running, the last one failed. */
  older: OlderEvents;
  /** `link` reads as part of a line of text. Defaults to `secondary`. */
  variant?: 'secondary' | 'link';
}

/** The press; nothing when no older events remain. */
const ReadMorePress: React.FC<ReadMorePressProps> = ({ older, variant = 'secondary' }) => {
  if (!older.available) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-(--sp-inline)">
      <Button
        variant={variant}
        size="sm"
        onClick={older.onReadMore}
        loading={older.reading}
        disabled={older.reading}
      >
        {READ_MORE_LABEL}
      </Button>
      <span className="text-xs text-neutral-600" title={READ_COST_TITLE}>
        {older.failed ? `Last read failed. ${READ_COST}` : READ_COST}
      </span>
    </span>
  );
};

export default ReadMorePress;
