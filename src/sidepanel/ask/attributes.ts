/**
 * @module sidepanel/ask/attributes
 * @description The profile attributes Find and Build may ask about: the org's
 * own string attributes, by its schema.
 *
 * One list serves both the picker that offers attributes and the engine that
 * re-checks a remembered one, so a question replayed from history can never
 * search an attribute the picker would not have offered. Only `string`
 * attributes qualify — the one type an `eq` against a quoted value compares
 * exactly — and never a field the panel withholds as sensitive.
 */
import type { OktaUserProfileSchema } from '../../shared/schemas/okta';
import { isExcludedProfileField } from '../../shared/utils/profileFields';
import { ATTRIBUTE_KEY } from './slots';

/** An attribute a predicate may name. */
export interface SearchableAttribute {
  /** The attribute's key, as a profile and a rule expression name it. */
  key: string;
  /** The schema's title, or the key when it has none. */
  label: string;
}

/** The schema's attributes, as a picker can know them while the schema is read. */
export type AttributeList =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; attributes: SearchableAttribute[] };

/**
 * Every string attribute the org's schema defines, base then custom, by label.
 *
 * @param schema - The org's user-profile schema.
 * @returns The attributes a predicate may name; empty when the schema defines none.
 */
export function searchableAttributes(schema: OktaUserProfileSchema): SearchableAttribute[] {
  const blocks = [schema.definitions?.base?.properties, schema.definitions?.custom?.properties];
  const seen = new Set<string>();
  const attributes: SearchableAttribute[] = [];
  for (const properties of blocks) {
    for (const [key, property] of Object.entries(properties ?? {})) {
      if (seen.has(key) || property.type !== 'string') continue;
      if (!ATTRIBUTE_KEY.test(key) || isExcludedProfileField(key)) continue;
      seen.add(key);
      attributes.push({ key, label: property.title?.trim() || key });
    }
  }
  return attributes.sort((a, b) => a.label.localeCompare(b.label));
}
