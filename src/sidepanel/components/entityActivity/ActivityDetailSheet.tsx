/**
 * @module sidepanel/components/entityActivity/ActivityDetailSheet
 * @description One event's facts in a docked bottom sheet: what happened and when, the
 * outcome, the actor, the targets, the source, Okta's verdicts, and (collapsed) the ids,
 * pivots and raw type.
 *
 * @remarks
 * - A labelled region, not a dialog: no trap, no `aria-modal`, so the list behind it stays
 *   usable and the caller can step it with the arrow keys.
 * - Escape inside the sheet calls `onClose`; the caller returns focus to the row.
 * - The value menu is the caller's: the sheet reports which value and where it was pressed.
 *
 * @see docs/activity.md
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Badge, IconButton } from '../shared';
import Icon from '../shared/Icon';
import type { ActivityItem } from '../../activity/activityItems';
import type { ActivityPivot } from '../../activity/activityScope';
import { formatInstant } from '../../../shared/utils/dateFormat';
import ActivitySentence from './ActivitySentence';
import { deriveDetail } from './activityDetail';
import { ActivitySheetRecord } from './ActivitySheetRecord';
import { ActivitySheetSections } from './ActivitySheetSections';
import type { ValueMenuHandler } from './ActivitySheetParts';

/** Props for {@link ActivityDetailSheet}. */
export interface ActivityDetailSheetProps {
  /** The open event; `null` renders nothing. */
  item: ActivityItem | null;
  /** The validated org origin; an Okta link is drawn only when it and the id are valid. */
  oktaOrigin: string | null;
  /** Close the sheet (the close button, Escape). The caller returns focus to the row. */
  onClose: () => void;
  /** Step to the previous (`-1`, up the list) or next (`1`) event. */
  onStep: (dir: 1 | -1) => void;
  /** Whether there is an event before this one. Defaults to `true`. */
  canStepPrevious?: boolean;
  /** Whether there is an event after this one. Defaults to `true`. */
  canStepNext?: boolean;
  /** Open the row value menu for a pressed actor, target or IP value. */
  onValueMenu?: ValueMenuHandler;
  /** Open a pivot; omitted where the pane offers none. */
  onPivot?: (pivot: ActivityPivot) => void;
  /** The pivot this pane already is, so it is not offered again. */
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
  /** Links the pane adds under the header (*Show on picture*); omitted when it has none. */
  actions?: React.ReactNode;
  /** Placement classes; the default docks to the bottom of the scroller. */
  className?: string;
}

const DOCK = 'sticky bottom-0 z-30 h-[55vh] min-h-70';

/** The sheet. */
const ActivityDetailSheet: React.FC<ActivityDetailSheetProps> = ({
  item,
  oktaOrigin,
  onClose,
  onStep,
  canStepPrevious = true,
  canStepNext = true,
  onValueMenu,
  onPivot,
  currentPivot,
  actions,
  className = DOCK,
}) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  const itemId = item?.id;
  const detail = useMemo(
    () =>
      item ? deriveDetail(item, oktaOrigin, { offerPivots: Boolean(onPivot), currentPivot }) : null,
    [item, oktaOrigin, onPivot, currentPivot],
  );

  // A new event starts at its top, not where the last one was scrolled to.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [itemId]);

  if (!item || !detail) return null;

  return (
    <section
      role="region"
      aria-label="Event"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
        }
      }}
      className={`flex flex-col border-t-2 border-neutral-900 bg-white ${className}`}
    >
      <header className="flex items-start gap-2 border-b border-neutral-200 py-2 pr-3 pl-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-neutral-900">
            {detail.badge && (
              <Badge variant={detail.badge.tone} className="mr-1.5 align-middle">
                {detail.badge.word}
              </Badge>
            )}
            <ActivitySentence sentence={detail.sentence} />
          </p>
          {detail.when && (
            <time dateTime={detail.when.iso} className="text-xs text-neutral-600">
              {formatInstant(detail.when.at)}
            </time>
          )}
        </div>
        <IconButton
          label="Previous event"
          variant="subtle"
          disabled={!canStepPrevious}
          onClick={() => onStep(-1)}
        >
          <Icon type="chevron-down" size="sm" className="rotate-180" />
        </IconButton>
        <IconButton
          label="Next event"
          variant="subtle"
          disabled={!canStepNext}
          onClick={() => onStep(1)}
        >
          <Icon type="chevron-down" size="sm" />
        </IconButton>
        <IconButton label="Close" variant="subtle" onClick={onClose}>
          <Icon type="close" size="sm" />
        </IconButton>
      </header>
      {actions && <div className="border-b border-neutral-200 px-4 py-1">{actions}</div>}
      <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <ActivitySheetSections detail={detail} oktaOrigin={oktaOrigin} onValueMenu={onValueMenu} />
        <ActivitySheetRecord detail={detail} item={item} onPivot={onPivot} />
      </div>
    </section>
  );
};

export default ActivityDetailSheet;
