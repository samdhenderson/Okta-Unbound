/**
 * @module sidepanel/components/shared/entityKind
 * @description The glyph and the noun for each `EntityType`, for the five entity kinds.
 *
 * @remarks
 * - The glyph and noun decisions live here. `EntityLink` and `SelectionSummaryButton`
 *   both import them. Two private copies would drift apart.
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
 * Each kind's singular and plural noun, for `pluralize` and `pluralNoun` in
 * `shared/utils/plural`.
 *
 * @remarks
 * - Plurals come from this map, not from `typeNoun` with an added `s`. `policy` becomes
 *   `policies`, which an added `s` gets wrong.
 */
export const typeNounForms: Record<EntityType, NounForms> = {
  rule: { one: 'rule', other: 'rules' },
  group: { one: 'group', other: 'groups' },
  user: { one: 'user', other: 'users' },
  app: { one: 'app', other: 'apps' },
  policy: { one: 'policy', other: 'policies' },
};
