/**
 * @module sidepanel/components/entityActivity/ActivityRowMeta
 * @description Line two of an Activity row: who did it (the actor's class shown by glyph and
 * word, never paint alone), where from, and the raw event type when no template states it.
 *
 * @remarks
 * - A fact the log lacked reads `Not logged`. Names are tenant data, rendered as escaped text.
 * - The source drops below 400px of row width (a container query), the actor never does.
 *
 * @see docs/activity.md
 */
import React from 'react';
import Icon from '../shared/Icon';
import type { ActorAttribution } from '../../activity/actorAttribution';
import { ACTOR_CLASS_LABELS } from './activityCopy';
import { ACTOR_CLASS_ICON, useActorText } from './activityActor';
import type { RowSource } from './activityRow';

/** Props for {@link ActivityRowActor}. */
export interface ActivityRowActorProps {
  attribution: ActorAttribution;
}

/** The actor, with its class glyph and, for a person, the class in words for a screen reader. */
export const ActivityRowActor: React.FC<ActivityRowActorProps> = ({ attribution }) => {
  const text = useActorText(attribution);
  const { actorClass } = attribution;
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <Icon type={ACTOR_CLASS_ICON[actorClass]} size="xs" className="shrink-0 text-neutral-600" />
      {actorClass === 'person' && (
        <span className="sr-only">{`${ACTOR_CLASS_LABELS.person}: `}</span>
      )}
      {text ? (
        <span className="min-w-0 truncate">{text}</span>
      ) : (
        <span className="italic">Not logged</span>
      )}
    </span>
  );
};

/** Props for {@link ActivityRowMeta}. */
export interface ActivityRowMetaProps {
  attribution: ActorAttribution;
  /** The page is about the actor: leave it out. */
  hideActor: boolean;
  source: RowSource | null;
  /** The raw event type, printed once, wrapping. */
  rawType: string | null;
}

/** The second line of a two-line row. */
const ActivityRowMeta: React.FC<ActivityRowMetaProps> = ({
  attribution,
  hideActor,
  source,
  rawType,
}) => {
  const bits: { key: string; node: React.ReactNode; narrowHidden?: boolean }[] = [];
  if (!hideActor) {
    bits.push({ key: 'actor', node: <ActivityRowActor attribution={attribution} /> });
  }
  if (source) {
    bits.push({
      key: 'source',
      narrowHidden: true,
      node: <span className={source.absent ? 'italic' : ''}>{source.text}</span>,
    });
  }
  if (rawType) {
    bits.push({
      key: 'type',
      node: <span className="min-w-0 font-mono break-all text-neutral-700">{rawType}</span>,
    });
  }
  if (bits.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-1 text-xs text-neutral-600">
      {bits.map((bit, index) => (
        <React.Fragment key={bit.key}>
          {index > 0 && (
            <span aria-hidden="true" className={bit.narrowHidden ? '@max-[400px]:hidden' : ''}>
              ·
            </span>
          )}
          <span className={`inline-flex min-w-0 ${bit.narrowHidden ? '@max-[400px]:hidden' : ''}`}>
            {bit.node}
          </span>
        </React.Fragment>
      ))}
    </div>
  );
};

export default ActivityRowMeta;
