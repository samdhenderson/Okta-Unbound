/**
 * @module sidepanel/components/home/ask/verbIcons
 * @description Each Ask verb's glyph — shared by the verb strip and the
 * concierge's cards, so a question looks the same wherever it is offered.
 */
import type { IconType } from '../../shared/Icon';
import type { VerbId } from '../../../ask/grammar';

/** Each verb's glyph. */
export const VERB_ICON: Readonly<Record<VerbId, IconType>> = {
  compare: 'users',
  access: 'key',
  compose: 'chart',
  build: 'plus',
  find: 'search',
};
