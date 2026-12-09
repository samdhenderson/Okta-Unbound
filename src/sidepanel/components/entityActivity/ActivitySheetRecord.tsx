/**
 * @module sidepanel/components/entityActivity/ActivitySheetRecord
 * @description The detail sheet's two collapsed sections: the request and session ids with
 * their pivots, and the raw event type with the only copy of the event.
 *
 * @remarks
 * - Both start closed and keep no state across events beyond the reader's last choice.
 * - "Copy event JSON" is the only way an event leaves the panel.
 *
 * @see docs/activity.md
 */
import React, { useId, useState } from 'react';
import { CopyButton, CopyableId, DisclosureRow, TextLink } from '../shared';
import type { ActivityItem } from '../../activity/activityItems';
import type { ActivityPivot } from '../../activity/activityScope';
import { ACTIVITY_READ_PAGES } from '../../hooks/useOktaApi/activityOperations';
import type { ActivityDetail } from './activityDetail';
import { SheetFact, SheetFacts } from './ActivitySheetParts';

/** What a pivot costs, stated once beside them. */
const PIVOT_COST = `≤ ${ACTIVITY_READ_PAGES} requests`;

/** A disclosure: a row and, when open, its region. */
const Disclosure: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  return (
    <div className="border-t border-neutral-200 pt-1">
      <DisclosureRow open={open} onToggle={() => setOpen((v) => !v)} controls={regionId} size="sm">
        <span className="font-semibold text-neutral-600">{title}</span>
      </DisclosureRow>
      {open && (
        <div id={regionId} className="space-y-1 py-1">
          {children}
        </div>
      )}
    </div>
  );
};

/** Props for {@link ActivitySheetRecord}. */
export interface ActivitySheetRecordProps {
  detail: ActivityDetail;
  item: ActivityItem;
  onPivot?: (pivot: ActivityPivot) => void;
}

/** Request and session, then raw. */
export const ActivitySheetRecord: React.FC<ActivitySheetRecordProps> = ({
  detail,
  item,
  onPivot,
}) => {
  const { request, raw } = detail;
  const hasRequest = Boolean(request.transactionId || request.sessionId || request.pivots.length);
  return (
    <div className="space-y-1 pt-(--sp-inline)">
      {hasRequest && (
        <Disclosure title="Request and session">
          <SheetFacts>
            {request.transactionId && (
              <SheetFact label="Request">
                <CopyableId value={request.transactionId} label="Copy request id" />
              </SheetFact>
            )}
            {request.sessionId && (
              <SheetFact label="Session">
                <CopyableId value={request.sessionId} label="Copy session id" />
              </SheetFact>
            )}
          </SheetFacts>
          {request.pivots.length > 0 && (
            <ul className="space-y-1">
              {request.pivots.map(({ pivot, text }) => (
                <li key={pivot.by}>
                  <TextLink size="sm" onClick={() => onPivot?.(pivot)}>
                    {text}
                  </TextLink>
                </li>
              ))}
              <li className="text-xs text-neutral-600">{PIVOT_COST}</li>
            </ul>
          )}
        </Disclosure>
      )}
      <Disclosure title="Raw">
        <SheetFacts>
          <SheetFact label="Event type">
            <span className="font-mono text-xs break-all">{raw.eventType}</span>
          </SheetFact>
          {raw.severity && <SheetFact label="Severity">{raw.severity}</SheetFact>}
          {raw.changed.length > 0 && (
            <SheetFact label="Changed">{`${raw.changed.join(', ')} (values not logged)`}</SheetFact>
          )}
        </SheetFacts>
        <CopyButton
          variant="secondary"
          size="sm"
          label="Copy event JSON"
          getText={() => JSON.stringify(item.event, null, 2)}
        />
      </Disclosure>
    </div>
  );
};
