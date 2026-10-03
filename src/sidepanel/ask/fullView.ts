/**
 * @module sidepanel/ask/fullView
 * @description Where an answer's "Full view" goes: the rung that shows the
 * same question in depth.
 *
 * Pure. An answer whose deeper view this build cannot reach maps to `null`,
 * and the card omits the control rather than shipping it disabled.
 */
import type { NavigationIntent } from '../contexts/NavigationContext';
import { dimensionTitle } from '../components/members/memberAnalytics';
import type { AskAnswer } from './answers';
import { isAttrPredicate, type SlotValue } from './slots';

/**
 * The deeper view for an answer.
 *
 * @param answer - The settled answer.
 * @param tapped - A value the reader tapped inside it, which narrows the view.
 * @returns The navigation intent, or `null` when there is none.
 */
export function fullViewOf(answer: AskAnswer, tapped?: SlotValue): NavigationIntent | null {
  switch (answer.verb) {
    case 'compare':
      // The comparison opens with both users already chosen — the reader's pair.
      return { type: 'user', id: answer.a.id, compareWith: answer.b.id };
    case 'access':
      // The user's Apps pane lists every assignment with how each was granted.
      return { type: 'user', id: answer.user.id, pane: 'apps' };
    case 'compose':
      // A tapped value opens the roster narrowed to it; otherwise the same ranking, in full.
      return tapped && isAttrPredicate(tapped)
        ? {
            type: 'group',
            id: answer.group.id,
            pane: 'members',
            memberFilter: {
              dimension: tapped.attr,
              value: tapped.value,
              label: `${dimensionTitle(tapped.attr)}: ${tapped.value}`,
            },
          }
        : { type: 'group', id: answer.group.id, pane: 'insights' };
    default:
      return null;
  }
}
