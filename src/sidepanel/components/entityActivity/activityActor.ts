/**
 * @module sidepanel/components/entityActivity/activityActor
 * @description How an Activity row names its actor: a glyph per class and one phrase (`Marcus Lee`,
 * `Okta`, `Rule Dept → Finance`, `Workflows via Ana`). The class is always said in a glyph and words.
 *
 * @see docs/activity.md
 */
import type { IconType } from '../shared/Icon';
import type { ActorAttribution, ActorClass } from '../../activity/actorAttribution';
import { ACTOR_CLASS_LABELS } from './activityCopy';
import { useRuleNames } from './ruleNames';

/** The glyph per actor class. */
export const ACTOR_CLASS_ICON: Record<ActorClass, IconType> = {
  'this-extension': 'okta-ring',
  workflows: 'bolt',
  'api-token': 'key',
  'group-rule': 'shield',
  'okta-system': 'okta-ring',
  self: 'user',
  person: 'user',
  unclassified: 'user',
};

/** The actor as one phrase: `Marcus Lee`, `Okta`, `Rule Dept → Finance`, `Workflows via Ana`. */
export function useActorText(attribution: ActorAttribution): string | null {
  const ruleNames = useRuleNames();
  const { actorClass, actor, evidence } = attribution;
  switch (actorClass) {
    case 'person':
      return actor.name ?? null;
    case 'unclassified':
      return actor.name ?? actor.type ?? null;
    case 'group-rule':
      return evidence.code === 'triggered-by-group-rule'
        ? `Rule ${ruleNames.get(evidence.ruleId) ?? evidence.ruleId}`
        : ACTOR_CLASS_LABELS[actorClass];
    case 'workflows':
    case 'api-token':
      return actor.name
        ? `${ACTOR_CLASS_LABELS[actorClass]} via ${actor.name}`
        : ACTOR_CLASS_LABELS[actorClass];
    default:
      return ACTOR_CLASS_LABELS[actorClass];
  }
}
