/**
 * @module sidepanel/components/shared/entityKind
 * @description The glyph and the noun for each {@link EntityType} — one decision, two readers.
 *
 * `EntityLink` was the only reader of these maps until a second component
 * (`SelectionSummaryButton`, the selection-basket chip in the panel top) needed
 * the same glyph and the same noun for the same five kinds. Two private copies
 * would let "which icon means group" drift into two different answers the
 * moment one file changed without the other — so the decision moves here, and
 * both components import it rather than each holding its own map.
 */
import type { IconType } from './Icon';
import type { EntityType } from '../../contexts/NavigationContext';
import type { NounForms } from '../../../shared/utils/plural';

/** The glyph that identifies each entity kind, from the shared `Icon` registry. */
export const typeIcon: Record<EntityType, IconType> = {
  rule: 'bolt',
  group: 'users',
  user: 'user',
  app: 'app',
  policy: 'shield',
};

/** How each entity kind is named in an accessible label or a tooltip. */
export const typeNoun: Record<EntityType, string> = {
  rule: 'rule',
  group: 'group',
  user: 'user',
  app: 'app',
  policy: 'policy',
};

/** Every kind's noun with its first letter capitalised, for the start of a sentence. */
export const capitalisedNoun = (type: EntityType): string =>
  typeNoun[type].charAt(0).toUpperCase() + typeNoun[type].slice(1);

/**
 * Each kind's singular and plural noun, for {@link module:shared/utils/plural.pluralize}
 * and {@link module:shared/utils/plural.pluralNoun}.
 *
 * A second map rather than deriving the plural from {@link typeNoun} with a bare
 * `+ 's'`: `policy`/`policies` is irregular, and `SelectionSummaryButton` did the
 * naive append until a basket holding two or more policies announced "2 policys"
 * to a screen reader. `typeNoun` itself is unchanged — `EntityLink` states the
 * bare singular and has no plural to get wrong.
 */
export const typeNounForms: Record<EntityType, NounForms> = {
  rule: { one: 'rule', other: 'rules' },
  group: { one: 'group', other: 'groups' },
  user: { one: 'user', other: 'users' },
  app: { one: 'app', other: 'apps' },
  policy: { one: 'policy', other: 'policies' },
};
