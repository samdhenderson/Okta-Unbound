/**
 * @module sidepanel/components/entityActivity/ActivityEventFacts
 * @description An event opened in place: its structured facts (type, outcome, actor and how it
 * was attributed, targets, client, request and session) and the pivots that read every event
 * sharing one of them.
 *
 * @remarks
 * - Pure render over a validated event.
 * - A fact the event did not carry is omitted, never printed as "None" or "No".
 * - Every value is tenant data rendered as escaped text.
 * - Pivots are offered only when the pane wired a handler.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Button, CopyButton, CopyableId, EntityLink } from '../shared';
import type { EntityType } from '../../contexts/NavigationContext';
import type { ActivityItem } from '../../activity/activityItems';
import type { ActivityPivot } from '../../activity/activityScope';
import { entityLabel } from '../../activity/digest/eventFacts';
import {
  ACTOR_CLASS_LABELS,
  attributionEvidenceText,
  outcomeText,
  READ_COST,
} from './activityCopy';

/** The target `type` values the panel has a page for. */
const TARGET_ENTITY: Record<string, EntityType> = {
  User: 'user',
  UserGroup: 'group',
  AppInstance: 'app',
};

/** Props for {@link ActivityEventFacts}. */
export interface ActivityEventFactsProps {
  item: ActivityItem;
  /** Open a pivot; omitted where the pane offers none. */
  onPivot?: (pivot: ActivityPivot) => void;
  /** The pivot this pane already is, so it is not offered again. */
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
}

/** One label-over-value cell. */
const Fact: React.FC<{ label: string; wide?: boolean; children: React.ReactNode }> = ({
  label,
  wide = false,
  children,
}) => (
  <div className={wide ? 'col-span-2 min-w-0' : 'min-w-0'}>
    <dt className="text-xs text-neutral-600">{label}</dt>
    <dd className="text-xs break-words text-neutral-900">{children}</dd>
  </div>
);

/** Join the parts a place has: `Ashburn, Virginia, United States`. */
function place(item: ActivityItem): string | null {
  const geo = item.event.client?.geographicalContext;
  const parts = [geo?.city, geo?.state, geo?.country].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

/** The event's facts and pivots. */
const ActivityEventFacts: React.FC<ActivityEventFactsProps> = ({ item, onPivot, currentPivot }) => {
  const { event, attribution } = item;
  const client = event.client;
  const ip = client?.ipAddress;
  const where = place(item);
  const agent = [client?.userAgent?.browser, client?.userAgent?.os]
    .filter((part) => part && part !== 'UNKNOWN')
    .join(' on ');
  const actorLabel = attribution.actor.name ?? attribution.actor.id ?? 'the actor';
  const offered = (by: ActivityPivot['by'], id: string | null | undefined): id is string =>
    Boolean(onPivot && id && !(currentPivot?.by === by && currentPivot.id === id));

  return (
    <div className="space-y-(--sp-inline) border-t border-neutral-200 bg-canvas px-(--sp-row-x) py-(--sp-row-y)">
      <dl className="grid grid-cols-2 gap-x-(--sp-rung) gap-y-2">
        <Fact label="Event">
          <span className="font-mono text-xs">{item.eventType}</span>
        </Fact>
        <Fact label="Outcome">
          {event.outcome?.result ? outcomeText(event.outcome.result) : 'Not reported'}
          {item.outcomeReason && ` · ${item.outcomeReason}`}
        </Fact>
        <Fact label="Actor">{attribution.actor.name ?? 'Not named'}</Fact>
        {attribution.actor.id && (
          <Fact label="Actor id">
            <CopyableId value={attribution.actor.id} label="actor id" />
          </Fact>
        )}
        <Fact label="Attributed as" wide>
          <span className="font-medium">{ACTOR_CLASS_LABELS[attribution.actorClass]}</span>
          <span className="block text-neutral-600">{attributionEvidenceText(attribution)}</span>
        </Fact>
        {(event.target?.length ?? 0) > 0 && (
          <Fact label="Targets" wide>
            <ul className="flex flex-wrap gap-x-(--sp-inline) gap-y-1">
              {event.target?.map((target, index) => {
                const type = target.type ? TARGET_ENTITY[target.type] : undefined;
                const name = entityLabel(target) ?? undefined;
                return (
                  <li key={`${target.id ?? 'none'}-${index}`} className="min-w-0">
                    {type ? (
                      <EntityLink type={type} id={target.id ?? undefined} name={name} />
                    ) : (
                      <span>
                        {name ?? 'Unnamed'}{' '}
                        <span className="font-mono text-neutral-500">{target.type}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Fact>
        )}
        {(ip || where) && <Fact label="Client">{[ip, where].filter(Boolean).join(' · ')}</Fact>}
        {agent && <Fact label="Browser">{agent}</Fact>}
        {item.transactionId && (
          <Fact label="Request">
            <CopyableId value={item.transactionId} label="request id" />
          </Fact>
        )}
        {item.sessionId && (
          <Fact label="Session">
            <CopyableId value={item.sessionId} label="session id" />
          </Fact>
        )}
      </dl>

      <div className="flex flex-wrap gap-(--sp-inline)">
        {offered('actor', attribution.actor.id) && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              onPivot?.({
                by: 'actor',
                id: attribution.actor.id as string,
                label: actorLabel,
                actorType: attribution.actor.type,
              })
            }
          >
            {`Everything by ${actorLabel}`}
          </Button>
        )}
        {offered('transaction', item.transactionId) && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              onPivot?.({
                by: 'transaction',
                id: item.transactionId as string,
                label: 'this request',
              })
            }
          >
            Everything in this request
          </Button>
        )}
        {offered('session', item.sessionId) && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              onPivot?.({ by: 'session', id: item.sessionId as string, label: 'this session' })
            }
          >
            Everything in this session
          </Button>
        )}
        <CopyButton
          variant="ghost"
          size="sm"
          label="Copy event JSON"
          getText={() => JSON.stringify(event, null, 2)}
        />
      </div>
      {onPivot && (
        <p className="text-xs text-neutral-600">{`Each opens a new view. ${READ_COST}`}</p>
      )}
    </div>
  );
};

export default ActivityEventFacts;
