/**
 * @module sidepanel/components/entityActivity/ActivityListFooter
 * @description The foot of an Activity list: *Show N more* while events read are still
 * undrawn. Once every event read is drawn, and no walk is reading, it offers *Read 3 more
 * pages* (its cost stated), and says when the last read was stopped from the activity bar.
 *
 * @remarks
 * - How far back the read reaches is the status line's. A read that ended at its cap says
 *   nothing more here.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Button } from '../shared';
import type { OlderEvents } from './ActivityFocus';
import type { ActivityReadStop } from './useEntityActivity';
import ReadMorePress from './ReadMorePress';

const CANCELLED = 'The read was stopped from the activity bar.';

/** Props for {@link ActivityListFooter}. */
export interface ActivityListFooterProps {
  /** Events the next *Show N more* draws; 0 when every event read is drawn. */
  reveal: number;
  onReveal: () => void;
  /** The read past where the last one stopped. */
  older: OlderEvents;
  /** Why the last read stopped short of the window's start; `null` when it did not. */
  stopped: ActivityReadStop | null;
}

/** The footer. */
const ActivityListFooter: React.FC<ActivityListFooterProps> = ({
  reveal,
  onReveal,
  older,
  stopped,
}) => {
  if (reveal > 0)
    return (
      <Button variant="secondary" size="sm" onClick={onReveal}>
        {`Show ${reveal} more`}
      </Button>
    );
  if (!older.available || older.reading) return null;
  return (
    <div className="space-y-1">
      {stopped === 'cancelled' && <p className="text-xs text-neutral-600">{CANCELLED}</p>}
      <ReadMorePress older={older} />
    </div>
  );
};

export default ActivityListFooter;
