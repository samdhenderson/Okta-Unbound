/**
 * @module sidepanel/components/entityActivity/ActivityDayList
 * @description An Activity list: one block per local day, newest first, each holding its
 * events and stories as rows.
 *
 * @remarks
 * - Owns which rows are open, by entry id, so revealing more rows or reading an older page
 *   never closes one.
 * - Inside a pane with a picture (`sidepanel/components/entityActivity/ActivityFocus`), a
 *   row holding the picture's selection is current. A row under the pointer or focus rings
 *   its stop, and opening a row selects it on the picture.
 * - The list never scrolls by itself.
 *
 * @see docs/activity.md
 */
import React, { useCallback, useState } from 'react';
import { Eyebrow } from '../shared';
import { formatDateShort } from '../../../shared/utils/dateFormat';
import { entryHead, type ActivityDay } from '../../activity/activityItems';
import type { ActivityViewpoint } from '../../activity/activitySentences';
import type { ActivityPivot } from '../../activity/activityScope';
import ActivityEntryRow from './ActivityEntryRow';
import { STICKY_SCROLL_MARGIN, useActivityFocus } from './ActivityFocus';

/** Props for {@link ActivityDayList}. */
export interface ActivityDayListProps {
  days: ActivityDay[];
  viewpoint: ActivityViewpoint;
  hideActor?: boolean;
  onPivot?: (pivot: ActivityPivot) => void;
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
  onHover?: (published: string | null) => void;
}

/** The days, newest first. */
const ActivityDayList: React.FC<ActivityDayListProps> = ({ days, ...rowProps }) => {
  const focus = useActivityFocus();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = useCallback(
    (id: string) =>
      setOpen((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );

  return (
    <div className="space-y-(--sp-rung)" data-testid="activity-days">
      {days.map((day) => (
        <section key={day.key} aria-labelledby={`activity-day-${day.key}`}>
          <Eyebrow as="h3" id={`activity-day-${day.key}`} className="mb-1.5">
            {formatDateShort(day.published)}
          </Eyebrow>
          <ul className="space-y-2">
            {day.entries.map((entry) => {
              const id = entry.type === 'story' ? entry.id : entryHead(entry).id;
              const ids = entry.type === 'story' ? entry.items.map((item) => item.id) : [id];
              const drawn = focus !== null && ids.some((itemId) => focus.drawnIds.has(itemId));
              return (
                <ActivityEntryRow
                  key={id}
                  entry={entry}
                  isExpanded={open.has(id)}
                  onToggle={toggle}
                  {...rowProps}
                  current={focus !== null && ids.some((itemId) => focus.selectedIds.has(itemId))}
                  onPoint={drawn ? focus.point : undefined}
                  onSelect={drawn ? focus.requestSelect : undefined}
                  onShowOnPicture={
                    drawn
                      ? () => {
                          focus.requestSelect(ids);
                          focus.showOnPicture();
                        }
                      : undefined
                  }
                  className={STICKY_SCROLL_MARGIN}
                />
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
};

export default ActivityDayList;
