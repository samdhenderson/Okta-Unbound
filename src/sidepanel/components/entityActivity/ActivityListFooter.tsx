/**
 * @module sidepanel/components/entityActivity/ActivityListFooter
 * @description The foot of an Activity list: *Show N more* while events read are still
 * undrawn. Once every event read is drawn, and no walk is reading, it offers *Read 3 more
 * pages* (its cost is the button's title).
 *
 * @remarks
 * - How far back the read reaches, and whether it was stopped, is the status line's.
 * - A live region is always mounted here, so what *Show N more* revealed is announced even
 *   after the button is gone; the pane moves focus to the first row revealed.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Button } from '../shared';
import type { OlderEvents } from './ActivityFocus';
import ReadMorePress from './ReadMorePress';

/** Props for {@link ActivityListFooter}. */
export interface ActivityListFooterProps {
  /** Events the next *Show N more* draws; 0 when every event read is drawn. */
  reveal: number;
  onReveal: () => void;
  /** The read past where the last one stopped. */
  older: OlderEvents;
  /** What the last *Show N more* revealed, for the screen-reader status. */
  announcement?: string;
}

/** The footer. */
const ActivityListFooter: React.FC<ActivityListFooterProps> = ({
  reveal,
  onReveal,
  older,
  announcement = '',
}) => {
  let body: React.ReactNode = null;
  if (reveal > 0) {
    body = (
      <Button variant="secondary" size="sm" onClick={onReveal}>
        {`Show ${reveal} more`}
      </Button>
    );
  } else if (older.available && !older.reading) {
    body = <ReadMorePress older={older} />;
  }
  return (
    <>
      {body}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </>
  );
};

export default ActivityListFooter;
