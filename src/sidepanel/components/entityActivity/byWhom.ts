/**
 * @module sidepanel/components/entityActivity/byWhom
 * @description Who made a change, in words: a rule by name, a person by name,
 * themself, or the class of actor Okta logged.
 */
import type { ActorAttribution } from '../../activity/actorAttribution';
import { ACTOR_CLASS_LABELS } from './activityCopy';

/**
 * Who made a change, in words.
 *
 * @param attribution - The change's attribution.
 * @param ruleNames - Group-rule names by id.
 */
export function byWhom(
  attribution: ActorAttribution,
  ruleNames: ReadonlyMap<string, string>,
): string {
  const { actorClass, actor, evidence } = attribution;
  if (evidence.code === 'triggered-by-group-rule') {
    const name = ruleNames.get(evidence.ruleId);
    return name ? `by rule “${name}”` : 'by a group rule';
  }
  if (actorClass === 'self') return 'by themself';
  if ((actorClass === 'person' || actorClass === 'unclassified') && actor.name) {
    return `by ${actor.name}`;
  }
  return `by ${ACTOR_CLASS_LABELS[actorClass]}`;
}
