/**
 * @module sidepanel/components/entityActivity/AttributionChip
 * @description Who or what performed an event: a chip naming the class of actor (Person,
 * Workflows, Group rule…) and, beside it, the actor the System Log names.
 *
 * @remarks
 * - The class comes from the typed evidence in `sidepanel/activity/actorAttribution`. The
 *   chip's tooltip states that evidence in plain words, so every attribution can be checked.
 * - Names are tenant data, rendered as escaped React text.
 *
 * @see docs/activity.md
 */
import React from 'react';
import Icon, { type IconType } from '../shared/Icon';
import { EntityLink } from '../shared';
import type { ActorAttribution, ActorClass } from '../../activity/actorAttribution';
import { ACTOR_CLASS_LABELS, attributionEvidenceText } from './activityCopy';
import { useRuleNames } from './ruleNames';

const CLASS_ICON: Record<ActorClass, IconType> = {
  'this-extension': 'okta-ring',
  workflows: 'bolt',
  'api-token': 'key',
  'group-rule': 'shield',
  'okta-system': 'okta-ring',
  self: 'user',
  person: 'user',
  unclassified: 'user',
};

/** Chip paint per actor group: people, automation, Okta. Tokens only. */
const CLASS_PAINT: Record<ActorClass, string> = {
  person: 'bg-primary-light text-primary-text',
  self: 'bg-primary-light text-primary-text',
  workflows: 'bg-accent/10 text-accent-dark',
  'api-token': 'bg-accent/10 text-accent-dark',
  'this-extension': 'bg-warning-light text-warning-text',
  'group-rule': 'bg-neutral-100 text-neutral-700',
  'okta-system': 'bg-white text-neutral-700 ring-1 ring-inset ring-neutral-200',
  unclassified: 'bg-neutral-50 text-neutral-700',
};

/** Props for {@link AttributionChip}. */
export interface AttributionChipProps {
  attribution: ActorAttribution;
  /** Leave the actor's name out, on a page that is about that actor. */
  hideActor?: boolean;
}

/** The chip and the actor beside it. */
const AttributionChip: React.FC<AttributionChipProps> = ({ attribution, hideActor = false }) => {
  const { actorClass, actor, evidence } = attribution;
  const unclassified = actorClass === 'unclassified';
  const ruleNames = useRuleNames();
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-neutral-600">
      {!unclassified && (
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${CLASS_PAINT[actorClass]}`}
          title={attributionEvidenceText(attribution)}
        >
          <Icon type={CLASS_ICON[actorClass]} size="xs" />
          {ACTOR_CLASS_LABELS[actorClass]}
        </span>
      )}
      {evidence.code === 'triggered-by-group-rule' && (
        <EntityLink type="rule" id={evidence.ruleId} name={ruleNames.get(evidence.ruleId)} />
      )}
      {evidence.code === 'api-token-id' && (
        <span className="font-mono text-xs text-neutral-500">{evidence.tokenId}</span>
      )}
      {!hideActor && actorClass !== 'self' && actorClass !== 'group-rule' && actor.name && (
        <span className="min-w-0 truncate">
          {actorClass === 'workflows' || actorClass === 'api-token'
            ? `via ${actor.name}`
            : actor.name}
        </span>
      )}
      {unclassified && (
        <span
          className="font-mono text-xs text-neutral-500"
          title={attributionEvidenceText(attribution)}
        >
          {actor.type ?? 'no actor type'}
        </span>
      )}
    </span>
  );
};

export default AttributionChip;
